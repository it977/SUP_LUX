alter table if exists public."SUP_Items"
  add column if not exists image_url text;

alter table if exists public."SUP_Invoices"
  add column if not exists payment_method text,
  add column if not exists payment_status text,
  add column if not exists amount_received numeric(18,2),
  add column if not exists change_amount numeric(18,2);

update public."SUP_Invoices"
set
  payment_method = coalesce(payment_method, 'CASH'),
  payment_status = coalesce(payment_status, 'PAID'),
  amount_received = coalesce(amount_received, total_amount),
  change_amount = coalesce(change_amount, 0)
where payment_method is null
   or payment_status is null
   or amount_received is null
   or change_amount is null;

alter table public."SUP_Invoices"
  alter column payment_method set default 'CASH',
  alter column payment_status set default 'PAID',
  alter column amount_received set default 0,
  alter column change_amount set default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sup_invoices_payment_method_chk'
  ) then
    alter table public."SUP_Invoices"
      add constraint sup_invoices_payment_method_chk check (
        payment_method in ('CASH', 'TRANSFER', 'DEBT')
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'sup_invoices_payment_status_chk'
  ) then
    alter table public."SUP_Invoices"
      add constraint sup_invoices_payment_status_chk check (
        payment_status in ('PAID', 'UNPAID')
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'sup_invoices_payment_amounts_chk'
  ) then
    alter table public."SUP_Invoices"
      add constraint sup_invoices_payment_amounts_chk check (
        amount_received >= 0
        and change_amount >= 0
      );
  end if;
end
$$;

create table if not exists public."SUP_Usage_Presets" (
  id uuid primary key default gen_random_uuid(),
  instruction_text text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public."SUP_Usage_Presets" to authenticated;

alter table public."SUP_Usage_Presets" enable row level security;
alter table public."SUP_Usage_Presets" force row level security;

drop policy if exists sup_usage_presets_select on public."SUP_Usage_Presets";
drop policy if exists sup_usage_presets_mutate on public."SUP_Usage_Presets";

create policy sup_usage_presets_select
on public."SUP_Usage_Presets"
for select
to authenticated
using (is_active = true or public.sup_has_any_permission(array['pos.manage', 'rbac.manage']));

create policy sup_usage_presets_mutate
on public."SUP_Usage_Presets"
for all
to authenticated
using (public.sup_has_any_permission(array['pos.manage', 'rbac.manage']))
with check (public.sup_has_any_permission(array['pos.manage', 'rbac.manage']));

drop function if exists public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text, text, text, numeric, numeric);

create function public.sup_create_invoice_with_fefo(
  p_visit_id text,
  p_location_id uuid,
  p_items jsonb,
  p_notes text default null,
  p_patient_name text default null,
  p_payment_method text default 'CASH',
  p_payment_status text default 'PAID',
  p_amount_received numeric default null,
  p_change_amount numeric default null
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
  v_usage_instructions text;
  v_payment_method text := upper(coalesce(nullif(btrim(p_payment_method), ''), 'CASH'));
  v_payment_status text := upper(coalesce(nullif(btrim(p_payment_status), ''), 'PAID'));
  v_amount_received numeric(18,2) := round(coalesce(p_amount_received, 0)::numeric, 2);
  v_change_amount numeric(18,2) := round(coalesce(p_change_amount, 0)::numeric, 2);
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

  if v_payment_method not in ('CASH', 'TRANSFER', 'DEBT') then
    raise exception 'Invalid payment method: %', v_payment_method;
  end if;

  if v_payment_status not in ('PAID', 'UNPAID') then
    raise exception 'Invalid payment status: %', v_payment_status;
  end if;

  if v_payment_method = 'DEBT' then
    if nullif(btrim(coalesce(p_visit_id, '')), '') is null
       or nullif(btrim(coalesce(p_patient_name, '')), '') is null then
      raise exception 'Debt sales require both external patient ID and patient name.';
    end if;

    v_payment_status := 'UNPAID';
    v_amount_received := 0;
    v_change_amount := 0;
  elsif v_payment_status <> 'PAID' then
    raise exception 'Only DEBT sales may be saved as UNPAID.';
  end if;

  if v_amount_received < 0 or v_change_amount < 0 then
    raise exception 'Payment amounts cannot be negative.';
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
    external_patient_id,
    patient_name,
    location_id,
    status,
    subtotal_amount,
    discount_amount,
    tax_amount,
    total_amount,
    payment_method,
    payment_status,
    amount_received,
    change_amount,
    notes,
    created_by,
    posted_by,
    posted_at
  )
  values (
    v_invoice_id,
    p_visit_id,
    p_visit_id,
    nullif(btrim(p_patient_name), ''),
    p_location_id,
    'POSTED',
    0,
    0,
    0,
    0,
    v_payment_method,
    v_payment_status,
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
    v_usage_instructions := nullif(btrim(v_item ->> 'usage_instructions'), '');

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
      line_total,
      usage_instructions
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
      v_line_total,
      v_usage_instructions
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

  if v_payment_method = 'CASH' then
    v_amount_received := round(coalesce(p_amount_received, 0)::numeric, 2);
    if v_amount_received < v_grand_total then
      raise exception 'Cash received must be greater than or equal to the invoice total.';
    end if;

    v_change_amount := round(coalesce(p_change_amount, greatest(v_amount_received - v_grand_total, 0))::numeric, 2);
  elsif v_payment_method = 'TRANSFER' then
    v_amount_received := round(coalesce(p_amount_received, v_grand_total)::numeric, 2);
    v_change_amount := round(coalesce(p_change_amount, 0)::numeric, 2);
  else
    v_amount_received := 0;
    v_change_amount := 0;
  end if;

  update public."SUP_Invoices"
  set
    subtotal_amount = round(v_subtotal, 2),
    discount_amount = round(v_discount_total, 2),
    tax_amount = round(v_tax_total, 2),
    total_amount = round(v_grand_total, 2),
    payment_method = v_payment_method,
    payment_status = v_payment_status,
    amount_received = v_amount_received,
    change_amount = v_change_amount
  where id = v_invoice_id;

  return query
  select v_invoice_id, v_invoice_number;
end;
$$;

create or replace function public.sup_create_invoice_with_fefo(
  p_visit_id text,
  p_location_id uuid,
  p_items jsonb,
  p_notes text default null,
  p_patient_name text default null
)
returns table (
  invoice_id uuid,
  invoice_number bigint
)
language sql
security definer
set search_path = public
as $$
  select *
  from public.sup_create_invoice_with_fefo(
    p_visit_id,
    p_location_id,
    p_items,
    p_notes,
    p_patient_name,
    'CASH',
    'PAID',
    null,
    null
  );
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
language sql
security definer
set search_path = public
as $$
  select *
  from public.sup_create_invoice_with_fefo(
    p_visit_id,
    p_location_id,
    p_items,
    p_notes,
    null,
    'CASH',
    'PAID',
    null,
    null
  );
$$;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) to authenticated;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text) to authenticated;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text, text, text, numeric, numeric) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text, text, text, numeric, numeric) to authenticated;