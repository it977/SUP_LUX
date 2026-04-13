create table if not exists public."SUP_Expense_Logs" (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null,
  amount numeric(18,2) not null,
  payment_method text not null,
  receipt_path text,
  receipt_file_name text,
  notes text,
  financial_log_id uuid references public."SUP_Financial_Logs"(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sup_expense_logs_amount_chk check (amount > 0),
  constraint sup_expense_logs_category_chk check (char_length(btrim(category)) > 0),
  constraint sup_expense_logs_payment_method_chk check (payment_method in ('CASH', 'BANK'))
);

create index if not exists idx_sup_expense_logs_expense_date
  on public."SUP_Expense_Logs" (expense_date desc);

create index if not exists idx_sup_expense_logs_category
  on public."SUP_Expense_Logs" (category);

grant select on public."SUP_Expense_Logs" to authenticated;

alter table public."SUP_Expense_Logs" enable row level security;

drop policy if exists sup_expense_logs_select_authenticated on public."SUP_Expense_Logs";
create policy sup_expense_logs_select_authenticated
on public."SUP_Expense_Logs"
for select
to authenticated
using (true);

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
      and tablename = 'SUP_Expense_Logs'
  ) then
    alter publication supabase_realtime add table public."SUP_Expense_Logs";
  end if;
end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'expense-receipts',
  'expense-receipts',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

drop policy if exists sup_expense_receipts_select on storage.objects;
create policy sup_expense_receipts_select
on storage.objects
for select
to authenticated
using (
  bucket_id = 'expense-receipts'
  and public.sup_has_any_permission(array['procurement.manage', 'rbac.manage'])
);

drop policy if exists sup_expense_receipts_insert on storage.objects;
create policy sup_expense_receipts_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'expense-receipts'
  and public.sup_has_any_permission(array['procurement.manage', 'rbac.manage'])
);

drop policy if exists sup_expense_receipts_update on storage.objects;
create policy sup_expense_receipts_update
on storage.objects
for update
to authenticated
using (
  bucket_id = 'expense-receipts'
  and public.sup_has_any_permission(array['procurement.manage', 'rbac.manage'])
)
with check (
  bucket_id = 'expense-receipts'
  and public.sup_has_any_permission(array['procurement.manage', 'rbac.manage'])
);

drop policy if exists sup_expense_receipts_delete on storage.objects;
create policy sup_expense_receipts_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'expense-receipts'
  and public.sup_has_any_permission(array['procurement.manage', 'rbac.manage'])
);

drop function if exists public.sup_create_expense_log(date, text, numeric, text, text, text, text);

create or replace function public.sup_create_expense_log(
  p_expense_date date,
  p_category text,
  p_amount numeric,
  p_payment_method text,
  p_receipt_path text default null,
  p_receipt_file_name text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_financial_log_id uuid;
  v_category text;
  v_payment_method text;
  v_notes text;
begin
  if auth.uid() is null then
    raise exception 'Authenticated user required.';
  end if;

  if not public.sup_has_any_permission(array['procurement.manage', 'rbac.manage']) then
    raise exception 'Insufficient permission to record expenses.';
  end if;

  v_category := nullif(btrim(p_category), '');
  v_payment_method := upper(coalesce(p_payment_method, ''));
  v_notes := nullif(btrim(p_notes), '');

  if v_category is null then
    raise exception 'Expense category is required.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Expense amount must be greater than zero.';
  end if;

  if v_payment_method not in ('CASH', 'BANK') then
    raise exception 'Expense payment method must be CASH or BANK.';
  end if;

  insert into public."SUP_Expense_Logs" (
    expense_date,
    category,
    amount,
    payment_method,
    receipt_path,
    receipt_file_name,
    notes,
    created_by
  )
  values (
    coalesce(p_expense_date, current_date),
    v_category,
    round(p_amount::numeric, 2),
    v_payment_method,
    nullif(btrim(p_receipt_path), ''),
    nullif(btrim(p_receipt_file_name), ''),
    v_notes,
    auth.uid()
  )
  returning id into v_expense_id;

  v_financial_log_id := public.sup_log_financial_event(
    p_transaction_type => 'EXPENSE',
    p_amount => p_amount,
    p_reference_type => 'EXPENSE_LOG',
    p_reference_id => v_expense_id,
    p_transaction_date => coalesce(p_expense_date::timestamptz, now()),
    p_notes => coalesce(v_notes, format('Expense log: %s (%s)', v_category, v_payment_method))
  );

  update public."SUP_Expense_Logs"
  set financial_log_id = v_financial_log_id,
      updated_at = now()
  where id = v_expense_id;

  return v_expense_id;
end;
$$;

grant execute on function public.sup_create_expense_log(date, text, numeric, text, text, text, text) to authenticated;