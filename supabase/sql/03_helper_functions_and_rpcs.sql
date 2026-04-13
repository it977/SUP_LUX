create or replace function public.sup_has_permission(p_permission_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public."SUP_User_Profiles" up
    join public."SUP_Roles" r
      on r.id = up.role_id
     and r.is_active = true
    left join public."SUP_Role_Permissions" rp
      on rp.role_id = r.id
     and rp.is_allowed = true
    left join public."SUP_Permissions" p
      on p.id = rp.permission_id
     and p.is_active = true
    where up.user_id = auth.uid()
      and up.is_active = true
      and (
        r.code = 'super_admin'
        or p.code = p_permission_code
      )
  );
$$;

create or replace function public.sup_has_any_permission(p_permission_codes text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public."SUP_User_Profiles" up
    join public."SUP_Roles" r
      on r.id = up.role_id
     and r.is_active = true
    left join public."SUP_Role_Permissions" rp
      on rp.role_id = r.id
     and rp.is_allowed = true
    left join public."SUP_Permissions" p
      on p.id = rp.permission_id
     and p.is_active = true
    where up.user_id = auth.uid()
      and up.is_active = true
      and (
        r.code = 'super_admin'
        or p.code = any(coalesce(p_permission_codes, array[]::text[]))
      )
  );
$$;

create or replace function public.sup_handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public."SUP_User_Profiles" (
    user_id,
    email,
    full_name
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email)
  )
  on conflict (user_id) do update
  set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public."SUP_User_Profiles".full_name),
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists trg_sup_handle_new_user_profile on auth.users;
create trigger trg_sup_handle_new_user_profile
after insert on auth.users
for each row
execute function public.sup_handle_new_user_profile();

create or replace function public.sup_bootstrap_current_user_profile(
  p_role_code text default 'super_admin'
)
returns table (
  user_id uuid,
  role_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_role_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.';
  end if;

  select up.role_id
    into v_role_id
  from public."SUP_User_Profiles" up
  where up.user_id = v_user_id;

  if v_role_id is null then
    select r.id
      into v_role_id
    from public."SUP_Roles" r
    where lower(r.code) = lower(coalesce(p_role_code, 'super_admin'))
       or lower(r.role_name) = 'super admin'
    order by case when lower(r.code) = lower(coalesce(p_role_code, 'super_admin')) then 0 else 1 end,
             r.created_at
    limit 1;
  end if;

  if v_role_id is null then
    select r.id
      into v_role_id
    from public."SUP_Roles" r
    where r.is_system = true
    order by r.created_at
    limit 1;
  end if;

  if v_role_id is null then
    select r.id
      into v_role_id
    from public."SUP_Roles" r
    order by r.created_at
    limit 1;
  end if;

  if v_role_id is null then
    raise exception 'No roles are available in SUP_Roles. Create at least one role first.';
  end if;

  insert into public."SUP_User_Profiles" (
    user_id,
    email,
    full_name,
    role_id,
    is_active
  )
  values (
    v_user_id,
    coalesce(auth.jwt() ->> 'email', null),
    coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() ->> 'email'),
    v_role_id,
    true
  )
  on conflict (user_id) do update
  set role_id = excluded.role_id,
      email = coalesce(excluded.email, public."SUP_User_Profiles".email),
      full_name = coalesce(excluded.full_name, public."SUP_User_Profiles".full_name),
      is_active = true,
      updated_at = now();

  return query
  select v_user_id, v_role_id;
end;
$$;

drop function if exists public.sup_log_financial_event(text, numeric, text, uuid, timestamptz, text);

create or replace function public.sup_log_financial_event(
  p_transaction_type text,
  p_amount numeric,
  p_reference_type text,
  p_reference_id uuid,
  p_transaction_date timestamptz default now(),
  p_notes text default null,
  p_reason_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_financial_log_id uuid;
begin
  if p_transaction_type is null or upper(p_transaction_type) not in ('REVENUE', 'EXPENSE', 'LOSS') then
    raise exception 'Invalid transaction type for financial log.';
  end if;

  if p_amount is null or p_amount < 0 then
    raise exception 'Financial log amount must be zero or greater.';
  end if;

  if p_reason_code is not null and upper(p_reason_code) not in ('EXPIRED', 'DAMAGED', 'OTHER') then
    raise exception 'Invalid reason code for financial log.';
  end if;

  insert into public."SUP_Financial_Logs" (
    transaction_type,
    amount,
    reference_type,
    reference_id,
    transaction_date,
    notes,
    reason_code
  )
  values (
    upper(p_transaction_type),
    round(p_amount::numeric, 2),
    p_reference_type,
    p_reference_id,
    coalesce(p_transaction_date, now()),
    nullif(btrim(p_notes), ''),
    case when p_reason_code is null then null else upper(p_reason_code) end
  )
  returning id into v_financial_log_id;

  return v_financial_log_id;
end;
$$;

create or replace function public.sup_sync_invoice_financial_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public."SUP_Financial_Logs"
  where transaction_type = 'REVENUE'
    and reference_type = 'INVOICE'
    and reference_id = new.id;

  if new.status = 'POSTED' and coalesce(new.total_amount, 0) > 0 then
    perform public.sup_log_financial_event(
      p_transaction_type => 'REVENUE',
      p_amount => new.total_amount,
      p_reference_type => 'INVOICE',
      p_reference_id => new.id,
      p_transaction_date => coalesce(new.posted_at, new.created_at, now()),
      p_notes => coalesce(new.notes, format('Revenue recognized from invoice %s', new.invoice_number))
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sup_sync_invoice_financial_log on public."SUP_Invoices";
create trigger trg_sup_sync_invoice_financial_log
after insert or update of status, total_amount, posted_at, notes on public."SUP_Invoices"
for each row
execute function public.sup_sync_invoice_financial_log();

create or replace function public.sup_sync_purchase_order_expense_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_po_total numeric(18,2);
begin
  delete from public."SUP_Financial_Logs"
  where transaction_type = 'EXPENSE'
    and reference_type = 'PURCHASE_ORDER'
    and reference_id = new.id;

  if new.status = 'RECEIVED' then
    select coalesce(sum(round((poi.ordered_qty * poi.unit_cost)::numeric, 2)), 0)
      into v_po_total
    from public."SUP_Purchase_Order_Items" poi
    where poi.purchase_order_id = new.id;

    if v_po_total > 0 then
      perform public.sup_log_financial_event(
        p_transaction_type => 'EXPENSE',
        p_amount => v_po_total,
        p_reference_type => 'PURCHASE_ORDER',
        p_reference_id => new.id,
        p_transaction_date => coalesce(new.posted_at, new.updated_at, new.created_at, now()),
        p_notes => coalesce(new.notes, format('Expense recognized from purchase order PO-%s', new.po_number))
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sup_sync_purchase_order_expense_log on public."SUP_Purchase_Orders";
create trigger trg_sup_sync_purchase_order_expense_log
after insert or update of status, posted_at, notes on public."SUP_Purchase_Orders"
for each row
execute function public.sup_sync_purchase_order_expense_log();

drop function if exists public.sup_write_off_stock(uuid, numeric, text, text);

create or replace function public.sup_apply_write_off_request(
  p_write_off_id uuid,
  p_approver_id uuid,
  p_decision_notes text default null
)
returns table (
  write_off_id uuid,
  ledger_id uuid,
  financial_log_id uuid,
  remaining_quantity numeric,
  action_status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request record;
  v_lot record;
  v_remaining_quantity numeric(18,3);
  v_ledger_id uuid;
  v_financial_log_id uuid;
  v_effective_notes text;
begin
  select *
    into v_request
  from public."SUP_Stock_Write_Offs"
  where id = p_write_off_id
  for update;

  if not found then
    raise exception 'Invalid write-off request.';
  end if;

  if v_request.status <> 'PENDING_APPROVAL' then
    raise exception 'Write-off request is no longer pending approval.';
  end if;

  select lot.*
    into v_lot
  from public."SUP_Item_Lots" lot
  where lot.id = v_request.item_lot_id
  for update;

  if not found then
    raise exception 'The source lot for this write-off no longer exists.';
  end if;

  if v_request.requested_qty > v_lot.quantity_on_hand then
    raise exception 'Insufficient quantity on the selected lot for approval.';
  end if;

  v_remaining_quantity := v_lot.quantity_on_hand - v_request.requested_qty;

  update public."SUP_Item_Lots"
  set quantity_on_hand = v_remaining_quantity,
      status = case
        when v_remaining_quantity <= 0 then 'CLOSED'
        when v_request.reason_code = 'EXPIRED' then 'EXPIRED'
        else status
      end,
      updated_at = now()
  where id = v_lot.id;

  v_effective_notes := coalesce(
    nullif(btrim(p_decision_notes), ''),
    nullif(btrim(v_request.notes), ''),
    format('Stock write-off (%s)', lower(v_request.reason_code))
  );

  insert into public."SUP_Stock_Ledger" (
    item_id,
    location_id,
    item_lot_id,
    movement_type,
    quantity_change,
    unit_cost,
    reference_type,
    reference_id,
    notes,
    created_by
  )
  values (
    v_request.item_id,
    v_request.location_id,
    v_request.item_lot_id,
    'ADJUSTMENT_OUT',
    -v_request.requested_qty,
    v_request.unit_cost,
    'STOCK_WRITE_OFF',
    v_request.id,
    v_effective_notes,
    coalesce(p_approver_id, auth.uid())
  )
  returning id into v_ledger_id;

  v_financial_log_id := public.sup_log_financial_event(
    p_transaction_type => 'LOSS',
    p_amount => v_request.requested_qty * v_request.unit_cost,
    p_reference_type => 'STOCK_WRITE_OFF',
    p_reference_id => v_request.id,
    p_transaction_date => now(),
    p_notes => format('%s | lot %s | %s', initcap(lower(v_request.reason_code)), v_lot.lot_number, v_effective_notes),
    p_reason_code => v_request.reason_code
  );

  update public."SUP_Stock_Write_Offs"
  set status = 'APPROVED',
      approved_by = coalesce(p_approver_id, auth.uid()),
      approved_at = now(),
      decision_notes = nullif(btrim(p_decision_notes), ''),
      stock_ledger_id = v_ledger_id,
      financial_log_id = v_financial_log_id,
      updated_at = now()
  where id = v_request.id;

  return query
  select v_request.id, v_ledger_id, v_financial_log_id, v_remaining_quantity, 'APPROVED'::text;
end;
$$;

create or replace function public.sup_receive_purchase_order_item(
  p_purchase_order_item_id uuid,
  p_lot_number text,
  p_expiration_date date,
  p_quantity numeric,
  p_unit_cost numeric default null,
  p_notes text default null
)
returns table (
  lot_id uuid,
  ledger_id uuid,
  purchase_order_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_po_item record;
  v_lot_id uuid;
  v_ledger_id uuid;
  v_next_received_qty numeric(18,3);
  v_unit_cost numeric(18,4);
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.';
  end if;

  if p_lot_number is null or btrim(p_lot_number) = '' then
    raise exception 'Lot number is required.';
  end if;

  if not public.sup_has_any_permission(array['inventory.receive', 'inventory.manage', 'procurement.manage']) then
    raise exception 'Permission denied: inventory.receive is required.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Received quantity must be greater than zero.';
  end if;

  select poi.*, po.destination_location_id, po.id as po_id, po.status as po_status
    into v_po_item
  from public."SUP_Purchase_Order_Items" poi
  join public."SUP_Purchase_Orders" po
    on po.id = poi.purchase_order_id
  where poi.id = p_purchase_order_item_id;

  if not found then
    raise exception 'Invalid purchase order item.';
  end if;

  if v_po_item.po_status not in ('OPEN', 'PARTIAL') then
    raise exception 'Purchase order must be OPEN or PARTIAL before receiving goods.';
  end if;

  if v_po_item.received_qty + p_quantity > v_po_item.ordered_qty then
    raise exception 'Receive quantity exceeds the ordered quantity.';
  end if;

  v_unit_cost := coalesce(p_unit_cost, v_po_item.unit_cost, 0);

  insert into public."SUP_Item_Lots" (
    item_id,
    location_id,
    lot_number,
    expiration_date,
    quantity_on_hand,
    unit_cost,
    status
  )
  values (
    v_po_item.item_id,
    v_po_item.destination_location_id,
    btrim(p_lot_number),
    p_expiration_date,
    p_quantity,
    v_unit_cost,
    'ACTIVE'
  )
  on conflict (item_id, location_id, lot_number, expiration_date) do update
  set quantity_on_hand = public."SUP_Item_Lots".quantity_on_hand + excluded.quantity_on_hand,
      unit_cost = excluded.unit_cost,
      updated_at = now()
  returning id into v_lot_id;

  insert into public."SUP_Stock_Ledger" (
    item_id,
    location_id,
    item_lot_id,
    movement_type,
    quantity_change,
    unit_cost,
    reference_type,
    reference_id,
    notes,
    created_by
  )
  values (
    v_po_item.item_id,
    v_po_item.destination_location_id,
    v_lot_id,
    'RECEIPT',
    p_quantity,
    v_unit_cost,
    'PURCHASE_ORDER_ITEM',
    p_purchase_order_item_id,
    coalesce(p_notes, 'Goods received against purchase order'),
    v_user_id
  )
  returning id into v_ledger_id;

  v_next_received_qty := v_po_item.received_qty + p_quantity;

  update public."SUP_Purchase_Order_Items"
  set received_qty = v_next_received_qty,
      unit_cost = v_unit_cost,
      updated_at = now()
  where id = p_purchase_order_item_id;

  update public."SUP_Purchase_Orders"
  set status = case
        when exists (
          select 1
          from public."SUP_Purchase_Order_Items" poi
          where poi.purchase_order_id = v_po_item.purchase_order_id
            and poi.received_qty < poi.ordered_qty
        ) then 'PARTIAL'
        else 'RECEIVED'
      end,
      posted_by = coalesce(posted_by, v_user_id),
      posted_at = coalesce(posted_at, now()),
      updated_at = now()
  where id = v_po_item.purchase_order_id;

  return query
  select v_lot_id, v_ledger_id, v_po_item.purchase_order_id;
end;
$$;

create or replace function public.sup_write_off_stock(
  p_item_lot_id uuid,
  p_quantity numeric,
  p_reason_code text default 'DAMAGED',
  p_notes text default null
)
returns table (
  write_off_id uuid,
  lot_id uuid,
  ledger_id uuid,
  financial_log_id uuid,
  remaining_quantity numeric,
  action_status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_lot record;
  v_write_off_id uuid;
  v_reason_code text := upper(coalesce(p_reason_code, 'DAMAGED'));
  v_has_manage_permission boolean := public.sup_has_permission('inventory.manage');
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.';
  end if;

  if not public.sup_has_any_permission(array['inventory.adjust', 'inventory.manage']) then
    raise exception 'Permission denied: inventory.adjust is required.';
  end if;

  if v_reason_code not in ('EXPIRED', 'DAMAGED', 'OTHER') then
    raise exception 'Write-off reason must be EXPIRED, DAMAGED, or OTHER.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Write-off quantity must be greater than zero.';
  end if;

  select lot.*
    into v_lot
  from public."SUP_Item_Lots" lot
  where lot.id = p_item_lot_id
  for update;

  if not found then
    raise exception 'Invalid stock lot.';
  end if;

  if v_lot.quantity_on_hand <= 0 then
    raise exception 'The selected lot has no quantity available for write-off.';
  end if;

  if p_quantity > v_lot.quantity_on_hand then
    raise exception 'Write-off quantity exceeds quantity on hand.';
  end if;

  insert into public."SUP_Stock_Write_Offs" (
    item_lot_id,
    item_id,
    location_id,
    requested_qty,
    unit_cost,
    reason_code,
    status,
    notes,
    requested_by
  )
  values (
    v_lot.id,
    v_lot.item_id,
    v_lot.location_id,
    p_quantity,
    v_lot.unit_cost,
    v_reason_code,
    'PENDING_APPROVAL',
    nullif(btrim(p_notes), ''),
    v_user_id
  )
  returning id into v_write_off_id;

  if v_has_manage_permission then
    return query
    select applied.write_off_id, v_lot.id, applied.ledger_id, applied.financial_log_id, applied.remaining_quantity, applied.action_status
    from public.sup_apply_write_off_request(v_write_off_id, v_user_id, p_notes) applied;
    return;
  end if;

  return query
  select v_write_off_id, v_lot.id, null::uuid, null::uuid, v_lot.quantity_on_hand, 'PENDING_APPROVAL'::text;
end;
$$;

create or replace function public.sup_approve_write_off(
  p_write_off_id uuid,
  p_is_approved boolean default true,
  p_decision_notes text default null
)
returns table (
  write_off_id uuid,
  ledger_id uuid,
  financial_log_id uuid,
  remaining_quantity numeric,
  action_status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_request record;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.';
  end if;

  if not public.sup_has_permission('inventory.manage') then
    raise exception 'Permission denied: inventory.manage is required.';
  end if;

  select *
    into v_request
  from public."SUP_Stock_Write_Offs"
  where id = p_write_off_id
  for update;

  if not found then
    raise exception 'Invalid write-off request.';
  end if;

  if v_request.status <> 'PENDING_APPROVAL' then
    raise exception 'Write-off request is no longer pending approval.';
  end if;

  if coalesce(p_is_approved, true) then
    return query
    select *
    from public.sup_apply_write_off_request(p_write_off_id, v_user_id, p_decision_notes);
    return;
  end if;

  update public."SUP_Stock_Write_Offs"
  set status = 'REJECTED',
      rejected_by = v_user_id,
      rejected_at = now(),
      decision_notes = nullif(btrim(p_decision_notes), ''),
      updated_at = now()
  where id = p_write_off_id;

  return query
  select p_write_off_id, null::uuid, null::uuid, null::numeric, 'REJECTED'::text;
end;
$$;

create or replace function public.sup_receive_stock(
  p_purchase_order_item_id uuid,
  p_lot_number text,
  p_expiration_date date,
  p_quantity numeric,
  p_unit_cost numeric default null,
  p_notes text default null
)
returns table (
  lot_id uuid,
  ledger_id uuid,
  purchase_order_id uuid
)
language sql
security definer
set search_path = public
as $$
  select *
  from public.sup_receive_purchase_order_item(
    p_purchase_order_item_id,
    p_lot_number,
    p_expiration_date,
    p_quantity,
    p_unit_cost,
    p_notes
  );
$$;

create or replace function public.sup_post_stock_transfer(
  p_source_location_id uuid,
  p_destination_location_id uuid,
  p_items jsonb,
  p_notes text default null
)
returns table (
  transfer_id uuid,
  transfer_number bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_transfer_id uuid := gen_random_uuid();
  v_transfer_number bigint;
  v_item jsonb;
  v_source_lot record;
  v_destination_lot_id uuid;
  v_qty numeric(18,3);
begin
  if v_user_id is null then
    raise exception 'Authenticated user required.';
  end if;

  if not public.sup_has_any_permission(array['inventory.manage', 'inventory.issue', 'logistics.manage']) then
    raise exception 'Permission denied: inventory.manage is required.';
  end if;

  if p_source_location_id = p_destination_location_id then
    raise exception 'Source and destination locations must be different.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'p_items must be a non-empty JSON array.';
  end if;

  insert into public."SUP_Stock_Transfers" (
    id,
    source_location_id,
    destination_location_id,
    status,
    notes,
    created_by,
    posted_by,
    posted_at
  )
  values (
    v_transfer_id,
    p_source_location_id,
    p_destination_location_id,
    'POSTED',
    p_notes,
    v_user_id,
    v_user_id,
    now()
  )
  returning public."SUP_Stock_Transfers".transfer_number into v_transfer_number;

  for v_item in
    select value from jsonb_array_elements(p_items)
  loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);

    if v_qty <= 0 then
      raise exception 'Transfer quantity must be greater than zero.';
    end if;

    select lot.*
      into v_source_lot
    from public."SUP_Item_Lots" lot
    where lot.id = (v_item ->> 'source_lot_id')::uuid
      and lot.location_id = p_source_location_id
      and lot.status = 'ACTIVE'
    for update;

    if not found then
      raise exception 'Invalid source lot for transfer.';
    end if;

    if v_source_lot.quantity_on_hand < v_qty then
      raise exception 'Insufficient quantity on lot %.', v_source_lot.lot_number;
    end if;

    update public."SUP_Item_Lots"
    set quantity_on_hand = quantity_on_hand - v_qty,
        status = case when quantity_on_hand - v_qty <= 0 then 'CLOSED' else status end,
        updated_at = now()
    where id = v_source_lot.id;

    insert into public."SUP_Item_Lots" (
      item_id,
      location_id,
      lot_number,
      expiration_date,
      quantity_on_hand,
      unit_cost,
      status
    )
    values (
      v_source_lot.item_id,
      p_destination_location_id,
      v_source_lot.lot_number,
      v_source_lot.expiration_date,
      v_qty,
      v_source_lot.unit_cost,
      'ACTIVE'
    )
    on conflict (item_id, location_id, lot_number, expiration_date) do update
    set quantity_on_hand = public."SUP_Item_Lots".quantity_on_hand + excluded.quantity_on_hand,
        unit_cost = excluded.unit_cost,
        updated_at = now()
    returning id into v_destination_lot_id;

    insert into public."SUP_Stock_Transfer_Items" (
      transfer_id,
      item_id,
      source_lot_id,
      quantity,
      unit_cost
    )
    values (
      v_transfer_id,
      v_source_lot.item_id,
      v_source_lot.id,
      v_qty,
      v_source_lot.unit_cost
    );

    insert into public."SUP_Stock_Ledger" (
      item_id,
      location_id,
      item_lot_id,
      movement_type,
      quantity_change,
      unit_cost,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    values (
      v_source_lot.item_id,
      p_source_location_id,
      v_source_lot.id,
      'TRANSFER_OUT',
      -v_qty,
      v_source_lot.unit_cost,
      'STOCK_TRANSFER',
      v_transfer_id,
      coalesce(p_notes, 'Stock transfer out'),
      v_user_id
    );

    insert into public."SUP_Stock_Ledger" (
      item_id,
      location_id,
      item_lot_id,
      movement_type,
      quantity_change,
      unit_cost,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    values (
      v_source_lot.item_id,
      p_destination_location_id,
      v_destination_lot_id,
      'TRANSFER_IN',
      v_qty,
      v_source_lot.unit_cost,
      'STOCK_TRANSFER',
      v_transfer_id,
      coalesce(p_notes, 'Stock transfer in'),
      v_user_id
    );
  end loop;

  return query
  select v_transfer_id, v_transfer_number;
end;
$$;

create or replace function public.sup_create_invoice_with_fefo(
  p_visit_id text,
  p_location_id uuid,
  p_items jsonb,
  p_notes text default null
)
returns table (
  invoice_id uuid,
  invoice_number bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice_id uuid := gen_random_uuid();
  v_invoice_number bigint;
  v_item jsonb;
  v_invoice_item_id uuid;
  v_item_id uuid;
  v_quantity numeric(18,3);
  v_unit_price numeric(18,2);
  v_discount_amount numeric(18,2);
  v_tax_amount numeric(18,2);
  v_line_total numeric(18,2);
  v_subtotal numeric(18,2) := 0;
  v_discount_total numeric(18,2) := 0;
  v_tax_total numeric(18,2) := 0;
  v_grand_total numeric(18,2) := 0;
  v_item_master record;
  v_lot record;
  v_remaining_qty numeric(18,3);
  v_deduct_qty numeric(18,3);
begin
  if auth.uid() is null then
    raise exception 'Authenticated user required.';
  end if;

  if not public.sup_has_permission('pos.create') then
    raise exception 'Permission denied: pos.create is required.';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'p_items must be a non-empty JSON array.';
  end if;

  perform 1
  from public."SUP_Locations" l
  where l.id = p_location_id
    and l.is_active = true;

  if not found then
    raise exception 'Invalid or inactive location: %', p_location_id;
  end if;

  insert into public."SUP_Invoices" (
    id,
    visit_id,
    location_id,
    status,
    subtotal_amount,
    discount_amount,
    tax_amount,
    total_amount,
    notes,
    created_by,
    posted_by,
    posted_at
  )
  values (
    v_invoice_id,
    p_visit_id,
    p_location_id,
    'POSTED',
    0,
    0,
    0,
    0,
    p_notes,
    auth.uid(),
    auth.uid(),
    now()
  )
  returning public."SUP_Invoices".invoice_number
  into v_invoice_number;

  for v_item in
    select value
    from jsonb_array_elements(p_items)
  loop
    v_item_id := (v_item ->> 'item_id')::uuid;
    v_quantity := coalesce((v_item ->> 'quantity')::numeric, 0);
    v_unit_price := coalesce((v_item ->> 'unit_price')::numeric, 0);
    v_discount_amount := coalesce((v_item ->> 'discount_amount')::numeric, 0);
    v_tax_amount := coalesce((v_item ->> 'tax_amount')::numeric, 0);

    if v_item_id is null then
      raise exception 'Each item must include item_id.';
    end if;

    if v_quantity <= 0 then
      raise exception 'Quantity must be greater than zero for item %.', v_item_id;
    end if;

    if v_unit_price < 0 or v_discount_amount < 0 or v_tax_amount < 0 then
      raise exception 'Negative monetary values are not allowed for item %.', v_item_id;
    end if;

    select
      i.id,
      i.item_code,
      i.item_name,
      i.track_inventory,
      i.requires_lot_tracking,
      i.is_active
    into v_item_master
    from public."SUP_Items" i
    where i.id = v_item_id;

    if not found or v_item_master.is_active is not true then
      raise exception 'Invalid or inactive item: %', v_item_id;
    end if;

    v_line_total := round(((v_quantity * v_unit_price) - v_discount_amount + v_tax_amount)::numeric, 2);

    if v_line_total < 0 then
      raise exception 'Computed line total cannot be negative for item %.', v_item_id;
    end if;

    insert into public."SUP_Invoice_Items" (
      invoice_id,
      item_id,
      item_code_snapshot,
      item_name_snapshot,
      quantity,
      unit_price,
      discount_amount,
      tax_amount,
      line_total
    )
    values (
      v_invoice_id,
      v_item_master.id,
      v_item_master.item_code,
      v_item_master.item_name,
      v_quantity,
      v_unit_price,
      v_discount_amount,
      v_tax_amount,
      v_line_total
    )
    returning id into v_invoice_item_id;

    if v_item_master.track_inventory then
      v_remaining_qty := v_quantity;

      for v_lot in
        select
          il.id,
          il.lot_number,
          il.expiration_date,
          il.quantity_on_hand,
          il.unit_cost
        from public."SUP_Item_Lots" il
        where il.item_id = v_item_master.id
          and il.location_id = p_location_id
          and il.status = 'ACTIVE'
          and il.quantity_on_hand > 0
        order by il.expiration_date asc nulls last, il.received_at asc, il.created_at asc
        for update
      loop
        exit when v_remaining_qty <= 0;

        v_deduct_qty := least(v_remaining_qty, v_lot.quantity_on_hand);

        update public."SUP_Item_Lots"
        set quantity_on_hand = quantity_on_hand - v_deduct_qty
        where id = v_lot.id;

        insert into public."SUP_Stock_Ledger" (
          item_id,
          location_id,
          item_lot_id,
          movement_type,
          quantity_change,
          unit_cost,
          reference_type,
          reference_id,
          invoice_id,
          visit_id,
          notes,
          created_by
        )
        values (
          v_item_master.id,
          p_location_id,
          v_lot.id,
          'SALE',
          -v_deduct_qty,
          v_lot.unit_cost,
          'INVOICE_ITEM',
          v_invoice_item_id,
          v_invoice_id,
          p_visit_id,
          'FEFO stock deduction for POS sale',
          auth.uid()
        );

        v_remaining_qty := v_remaining_qty - v_deduct_qty;
      end loop;

      if v_remaining_qty > 0 then
        raise exception 'Insufficient stock for item % at location %.', v_item_master.item_code, p_location_id;
      end if;
    end if;

    v_subtotal := v_subtotal + round((v_quantity * v_unit_price)::numeric, 2);
    v_discount_total := v_discount_total + v_discount_amount;
    v_tax_total := v_tax_total + v_tax_amount;
    v_grand_total := v_grand_total + v_line_total;
  end loop;

  update public."SUP_Invoices"
  set
    subtotal_amount = round(v_subtotal, 2),
    discount_amount = round(v_discount_total, 2),
    tax_amount = round(v_tax_total, 2),
    total_amount = round(v_grand_total, 2)
  where id = v_invoice_id;

  return query
  select v_invoice_id, v_invoice_number;
end;
$$;

comment on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text)
is 'Creates a posted invoice and deducts stock by FEFO order atomically.';