create table if not exists public."SUP_System_Settings" (
  setting_key text primary key,
  setting_label text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

grant select, insert, update on public."SUP_System_Settings" to authenticated;

alter table public."SUP_System_Settings" enable row level security;
alter table public."SUP_System_Settings" force row level security;

drop policy if exists sup_system_settings_select on public."SUP_System_Settings";
drop policy if exists sup_system_settings_mutate on public."SUP_System_Settings";

create policy sup_system_settings_select
on public."SUP_System_Settings"
for select
to authenticated
using (true);

create policy sup_system_settings_mutate
on public."SUP_System_Settings"
for all
to authenticated
using (public.sup_has_permission('rbac.manage'))
with check (public.sup_has_permission('rbac.manage'));

insert into public."SUP_System_Settings" (
  setting_key,
  setting_label,
  setting_value
)
values (
  'hospital_branding',
  'Hospital Branding',
  jsonb_build_object(
    'hospitalName', 'Clinical Admin Suite',
    'hospitalAddress', '',
    'logoDataUrl', null
  )
)
on conflict (setting_key) do nothing;