insert into public."SUP_Permissions" (module_name, action_name, code, description)
values
  ('rbac', 'view', 'rbac.view', 'View roles, permissions, and user role mappings'),
  ('rbac', 'manage', 'rbac.manage', 'Create and modify roles, permissions, and assignments'),
  ('inventory', 'view', 'inventory.view', 'View inventory master, lots, locations, and stock ledger'),
  ('inventory', 'manage', 'inventory.manage', 'Create and edit inventory masters and stock records'),
  ('inventory', 'issue', 'inventory.issue', 'Issue stock out of inventory'),
  ('inventory', 'receive', 'inventory.receive', 'Receive stock into inventory'),
  ('inventory', 'adjust', 'inventory.adjust', 'Post stock adjustments'),
  ('procurement', 'view', 'procurement.view', 'View purchase requisitions, purchase orders, and goods receive activity'),
  ('procurement', 'manage', 'procurement.manage', 'Create and approve purchase requisitions and purchase orders'),
  ('logistics', 'view', 'logistics.view', 'View stock transfer operations'),
  ('logistics', 'manage', 'logistics.manage', 'Create and post stock transfers'),
  ('pos', 'view', 'pos.view', 'View invoices and invoice lines'),
  ('pos', 'create', 'pos.create', 'Create POS invoices and deduct stock'),
  ('pos', 'manage', 'pos.manage', 'Manage, void, or correct POS invoices')
on conflict (code) do nothing;

insert into public."SUP_Roles" (code, role_name, description, is_system)
values
  ('super_admin', 'Super Admin', 'Full access across all modules', true),
  ('manager', 'Manager', 'Operational manager access across core hospital workflows', true),
  ('inventory_manager', 'Inventory Manager', 'Manage items, lots, locations, and stock', true),
  ('pharmacist', 'Pharmacist', 'Dispense medicines and manage pharmacy-facing stock movements', true),
  ('procurement_manager', 'Procurement Manager', 'Manage purchase requisitions and purchase orders', true),
  ('logistics_manager', 'Logistics Manager', 'Manage stock transfer operations', true),
  ('cashier', 'Cashier', 'Create POS invoices and view required inventory data', true)
on conflict (code) do nothing;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'super_admin'
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'manager'
 and p.code in (
   'rbac.view',
   'inventory.view',
   'inventory.issue',
   'inventory.receive',
   'inventory.adjust',
   'procurement.view',
   'logistics.view',
   'pos.view'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'inventory_manager'
 and p.code in (
   'rbac.view',
   'inventory.view',
   'inventory.manage',
   'inventory.issue',
   'inventory.receive',
   'inventory.adjust',
   'logistics.view',
   'logistics.manage',
   'pos.view'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'pharmacist'
 and p.code in (
   'inventory.view',
   'inventory.issue',
   'pos.view',
   'pos.create'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'procurement_manager'
 and p.code in (
   'inventory.view',
   'procurement.view',
   'procurement.manage'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'logistics_manager'
 and p.code in (
   'inventory.view',
   'inventory.adjust',
   'inventory.issue',
   'logistics.view',
   'logistics.manage'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Role_Permissions" (role_id, permission_id, is_allowed)
select r.id, p.id, true
from public."SUP_Roles" r
join public."SUP_Permissions" p
  on r.code = 'cashier'
 and p.code in (
   'inventory.view',
   'pos.view',
   'pos.create'
 )
on conflict (role_id, permission_id) do update
set is_allowed = excluded.is_allowed;

insert into public."SUP_Vendors" (vendor_code, vendor_name, contact_name, phone, email)
values
  ('VEND-001', 'Global Medical Supply Co.', 'Procurement Desk', '+856-20-1234-5678', 'supply@globalmedical.example'),
  ('VEND-002', 'Pharma Distribution Group', 'Vendor Services', '+856-20-9876-5432', 'orders@pharmadist.example')
on conflict (vendor_code) do nothing;

-- After the first real user signs in, assign the initial super admin role manually.
-- Replace YOUR_AUTH_USER_UUID with the actual auth.users.id.
-- update public."SUP_User_Profiles" up
-- set role_id = r.id
-- from public."SUP_Roles" r
-- where up.user_id = 'YOUR_AUTH_USER_UUID'::uuid
--   and r.code = 'super_admin';

-- Example FEFO invoice RPC call:
-- select *
-- from public.sup_create_invoice_with_fefo(
--   p_visit_id => 'VISIT-2026-0001',
--   p_location_id => '00000000-0000-0000-0000-000000000000'::uuid,
--   p_items => '[
--     {
--       "item_id": "11111111-1111-1111-1111-111111111111",
--       "quantity": 2,
--       "unit_price": 15.50,
--       "discount_amount": 0,
--       "tax_amount": 0
--     }
--   ]'::jsonb,
--   p_notes => 'OPD dispensing'
-- );