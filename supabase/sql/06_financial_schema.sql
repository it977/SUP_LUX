create table if not exists public."SUP_Financial_Logs" (
  id uuid primary key default gen_random_uuid(),
  transaction_type varchar(20) not null,
  amount numeric(18,2) not null,
  reference_type varchar(80),
  reference_id uuid,
  transaction_date timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  constraint sup_financial_logs_transaction_type_chk check (
    transaction_type in ('REVENUE', 'EXPENSE', 'LOSS')
  ),
  constraint sup_financial_logs_amount_chk check (amount >= 0)
);

alter table public."SUP_Financial_Logs" enable row level security;

grant select, insert on public."SUP_Financial_Logs" to authenticated;

drop policy if exists sup_financial_logs_select_authenticated on public."SUP_Financial_Logs";
create policy sup_financial_logs_select_authenticated
on public."SUP_Financial_Logs"
for select
to authenticated
using (true);

drop policy if exists sup_financial_logs_insert_authenticated on public."SUP_Financial_Logs";
create policy sup_financial_logs_insert_authenticated
on public."SUP_Financial_Logs"
for insert
to authenticated
with check (true);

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
      and tablename = 'SUP_Financial_Logs'
  ) then
    alter publication supabase_realtime add table public."SUP_Financial_Logs";
  end if;
end
$$;