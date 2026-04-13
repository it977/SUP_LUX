alter table if exists public."SUP_Financial_Logs"
  add column if not exists reason_code text;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'sup_financial_logs_reason_code_chk'
  ) then
    alter table public."SUP_Financial_Logs"
      drop constraint sup_financial_logs_reason_code_chk;
  end if;

  alter table public."SUP_Financial_Logs"
    add constraint sup_financial_logs_reason_code_chk
    check (reason_code is null or reason_code in ('EXPIRED', 'DAMAGED', 'OTHER'));
end
$$;

create table if not exists public."SUP_Stock_Write_Offs" (
  id uuid primary key default gen_random_uuid(),
  item_lot_id uuid not null references public."SUP_Item_Lots"(id) on delete restrict,
  item_id uuid not null references public."SUP_Items"(id) on delete restrict,
  location_id uuid not null references public."SUP_Locations"(id) on delete restrict,
  requested_qty numeric(18,3) not null,
  unit_cost numeric(18,4) not null default 0,
  reason_code text not null,
  status text not null default 'PENDING_APPROVAL',
  notes text,
  decision_notes text,
  requested_by uuid not null references auth.users(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  rejected_by uuid references auth.users(id) on delete restrict,
  rejected_at timestamptz,
  stock_ledger_id uuid references public."SUP_Stock_Ledger"(id) on delete set null,
  financial_log_id uuid references public."SUP_Financial_Logs"(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sup_stock_write_offs_qty_chk check (requested_qty > 0),
  constraint sup_stock_write_offs_unit_cost_chk check (unit_cost >= 0),
  constraint sup_stock_write_offs_reason_chk check (reason_code in ('EXPIRED', 'DAMAGED', 'OTHER')),
  constraint sup_stock_write_offs_status_chk check (status in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED'))
);

create index if not exists idx_sup_stock_write_offs_status_created_at
  on public."SUP_Stock_Write_Offs" (status, created_at desc);

create index if not exists idx_sup_stock_write_offs_requested_by
  on public."SUP_Stock_Write_Offs" (requested_by, created_at desc);

grant select on public."SUP_Stock_Write_Offs" to authenticated;

do $$
begin
  if exists (
    select 1
    from pg_proc
    where proname = 'sup_approve_write_off'
      and pg_get_function_identity_arguments(oid) = 'uuid, boolean, text'
  ) then
    execute 'revoke all on function public.sup_approve_write_off(uuid, boolean, text) from public';
    execute 'grant execute on function public.sup_approve_write_off(uuid, boolean, text) to authenticated';
  end if;
end
$$;

alter table public."SUP_Stock_Write_Offs" enable row level security;

drop policy if exists sup_stock_write_offs_select on public."SUP_Stock_Write_Offs";
create policy sup_stock_write_offs_select
on public."SUP_Stock_Write_Offs"
for select
to authenticated
using (
  requested_by = auth.uid()
  or public.sup_has_any_permission(array['inventory.adjust', 'inventory.manage'])
);

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'SUP_Stock_Write_Offs'
  ) then
    alter publication supabase_realtime add table public."SUP_Stock_Write_Offs";
  end if;
end
$$;