create table if not exists public."SUP_Audit_Logs" (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  action_type text not null,
  table_name text not null,
  record_id text not null,
  old_data jsonb,
  new_data jsonb,
  changed_at timestamptz not null default now(),
  constraint sup_audit_logs_action_type_chk check (action_type in ('INSERT', 'UPDATE', 'DELETE'))
);

create index if not exists idx_sup_audit_logs_changed_at
  on public."SUP_Audit_Logs" (changed_at desc);

create index if not exists idx_sup_audit_logs_table_name_changed_at
  on public."SUP_Audit_Logs" (table_name, changed_at desc);

create index if not exists idx_sup_audit_logs_user_id_changed_at
  on public."SUP_Audit_Logs" (user_id, changed_at desc);

grant select on public."SUP_Audit_Logs" to authenticated;

alter table public."SUP_Audit_Logs" enable row level security;

drop policy if exists sup_audit_logs_select on public."SUP_Audit_Logs";
create policy sup_audit_logs_select
on public."SUP_Audit_Logs"
for select
to authenticated
using (public.sup_has_permission('rbac.manage'));

drop function if exists public.sup_admin_list_user_profiles();
create function public.sup_admin_list_user_profiles()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role_id uuid,
  role_name text,
  role_code text,
  is_active boolean,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    up.user_id,
    up.email,
    up.full_name,
    up.role_id,
    r.role_name,
    r.code,
    up.is_active,
    au.last_sign_in_at,
    up.created_at,
    up.updated_at
  from public."SUP_User_Profiles" up
  left join public."SUP_Roles" r
    on r.id = up.role_id
  left join auth.users au
    on au.id = up.user_id
  where public.sup_has_permission('rbac.manage')
  order by coalesce(up.full_name, up.email) asc nulls last, up.created_at asc;
$$;

revoke all on function public.sup_admin_list_user_profiles() from public;
grant execute on function public.sup_admin_list_user_profiles() to authenticated;

drop function if exists public.sup_capture_audit_log();
create function public.sup_capture_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := coalesce(auth.uid(), nullif(current_setting('request.jwt.claim.sub', true), '')::uuid);
  v_record_id text;
  v_old_data jsonb;
  v_new_data jsonb;
begin
  if tg_op = 'DELETE' then
    v_old_data := to_jsonb(old);
    v_new_data := null;
    v_record_id := coalesce(old.id::text, old.user_id::text);
  elsif tg_op = 'INSERT' then
    v_old_data := null;
    v_new_data := to_jsonb(new);
    v_record_id := coalesce(new.id::text, new.user_id::text);
  elsif tg_op = 'UPDATE' then
    v_old_data := to_jsonb(old);
    v_new_data := to_jsonb(new);
    v_record_id := coalesce(new.id::text, old.id::text, new.user_id::text, old.user_id::text);
  else
    raise exception 'Unsupported audit operation: %', tg_op;
  end if;

  insert into public."SUP_Audit_Logs" (
    user_id,
    action_type,
    table_name,
    record_id,
    old_data,
    new_data,
    changed_at
  )
  values (
    v_user_id,
    tg_op,
    tg_table_name,
    coalesce(v_record_id, 'unknown'),
    v_old_data,
    v_new_data,
    now()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sup_audit_items on public."SUP_Items";
create trigger trg_sup_audit_items
after insert or update or delete on public."SUP_Items"
for each row
execute function public.sup_capture_audit_log();

drop trigger if exists trg_sup_audit_item_lots on public."SUP_Item_Lots";
create trigger trg_sup_audit_item_lots
after insert or update or delete on public."SUP_Item_Lots"
for each row
execute function public.sup_capture_audit_log();

drop trigger if exists trg_sup_audit_invoices on public."SUP_Invoices";
create trigger trg_sup_audit_invoices
after insert or update or delete on public."SUP_Invoices"
for each row
execute function public.sup_capture_audit_log();

drop trigger if exists trg_sup_audit_financial_logs on public."SUP_Financial_Logs";
create trigger trg_sup_audit_financial_logs
after insert or update or delete on public."SUP_Financial_Logs"
for each row
execute function public.sup_capture_audit_log();