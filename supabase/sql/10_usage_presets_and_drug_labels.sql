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

insert into public."SUP_Usage_Presets" (instruction_text, is_active)
values
  ('ກິນຄັ້ງລະ 1 ເມັດ 3 ຄັ້ງ ຫຼັງອາຫານ ເຊົ້າ-ສວຍ-ແລງ', true),
  ('ກິນຄັ້ງລະ 2 ເມັດ 2 ຄັ້ງ ກ່ອນອາຫານ ເຊົ້າ-ແລງ', true),
  ('ທາບໍລິເວນທີ່ມີອາການ ວັນລະ 2 ຄັ້ງ', true)
on conflict (instruction_text) do update
set is_active = excluded.is_active;

alter table if exists public."SUP_Invoices"
  add column if not exists patient_name text;

drop function if exists public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text);

create function public.sup_create_invoice_with_fefo(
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
    external_patient_id,
    patient_name,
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
    p_visit_id,
    nullif(btrim(p_patient_name), ''),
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
    null
  );
$$;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) to authenticated;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text, text) to authenticated;