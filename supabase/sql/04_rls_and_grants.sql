grant select, insert, update, delete on public."SUP_Roles" to authenticated;
grant select, insert, update, delete on public."SUP_Permissions" to authenticated;
grant select, insert, update, delete on public."SUP_Role_Permissions" to authenticated;
grant select, insert, update, delete on public."SUP_User_Profiles" to authenticated;
grant select, insert, update, delete on public."SUP_Vendors" to authenticated;
grant select, insert, update, delete on public."SUP_Purchase_Requisitions" to authenticated;
grant select, insert, update, delete on public."SUP_Purchase_Requisition_Items" to authenticated;
grant select, insert, update, delete on public."SUP_Purchase_Orders" to authenticated;
grant select, insert, update, delete on public."SUP_Purchase_Order_Items" to authenticated;
grant select, insert, update, delete on public."SUP_Stock_Transfers" to authenticated;
grant select, insert, update, delete on public."SUP_Stock_Transfer_Items" to authenticated;

grant select, insert, update, delete on public."SUP_Items" to authenticated;
grant select, insert, update, delete on public."SUP_Item_Lots" to authenticated;
grant select, insert, update, delete on public."SUP_Locations" to authenticated;
grant select, insert on public."SUP_Stock_Ledger" to authenticated;

grant select, insert, update, delete on public."SUP_Invoices" to authenticated;
grant select, insert, update, delete on public."SUP_Invoice_Items" to authenticated;

grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.sup_has_permission(text) from public;
grant execute on function public.sup_has_permission(text) to authenticated;

revoke all on function public.sup_has_any_permission(text[]) from public;
grant execute on function public.sup_has_any_permission(text[]) to authenticated;

revoke all on function public.sup_bootstrap_current_user_profile(text) from public;
grant execute on function public.sup_bootstrap_current_user_profile(text) to authenticated;

revoke all on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) from public;
grant execute on function public.sup_create_invoice_with_fefo(text, uuid, jsonb, text) to authenticated;

revoke all on function public.sup_receive_purchase_order_item(uuid, text, date, numeric, numeric, text) from public;
grant execute on function public.sup_receive_purchase_order_item(uuid, text, date, numeric, numeric, text) to authenticated;

revoke all on function public.sup_receive_stock(uuid, text, date, numeric, numeric, text) from public;
grant execute on function public.sup_receive_stock(uuid, text, date, numeric, numeric, text) to authenticated;

revoke all on function public.sup_write_off_stock(uuid, numeric, text, text) from public;
grant execute on function public.sup_write_off_stock(uuid, numeric, text, text) to authenticated;

revoke all on function public.sup_post_stock_transfer(uuid, uuid, jsonb, text) from public;
grant execute on function public.sup_post_stock_transfer(uuid, uuid, jsonb, text) to authenticated;

drop policy if exists sup_roles_select on public."SUP_Roles";
drop policy if exists sup_roles_insert on public."SUP_Roles";
drop policy if exists sup_roles_update on public."SUP_Roles";
drop policy if exists sup_roles_delete on public."SUP_Roles";

drop policy if exists sup_permissions_select on public."SUP_Permissions";
drop policy if exists sup_permissions_insert on public."SUP_Permissions";
drop policy if exists sup_permissions_update on public."SUP_Permissions";
drop policy if exists sup_permissions_delete on public."SUP_Permissions";

drop policy if exists sup_role_permissions_select on public."SUP_Role_Permissions";
drop policy if exists sup_role_permissions_insert on public."SUP_Role_Permissions";
drop policy if exists sup_role_permissions_update on public."SUP_Role_Permissions";
drop policy if exists sup_role_permissions_delete on public."SUP_Role_Permissions";

drop policy if exists sup_user_profiles_select on public."SUP_User_Profiles";
drop policy if exists sup_user_profiles_insert on public."SUP_User_Profiles";
drop policy if exists sup_user_profiles_update on public."SUP_User_Profiles";
drop policy if exists sup_user_profiles_delete on public."SUP_User_Profiles";

drop policy if exists sup_vendors_select on public."SUP_Vendors";
drop policy if exists sup_vendors_mutate on public."SUP_Vendors";

drop policy if exists sup_purchase_requisitions_select on public."SUP_Purchase_Requisitions";
drop policy if exists sup_purchase_requisitions_mutate on public."SUP_Purchase_Requisitions";

drop policy if exists sup_purchase_requisition_items_select on public."SUP_Purchase_Requisition_Items";
drop policy if exists sup_purchase_requisition_items_mutate on public."SUP_Purchase_Requisition_Items";

drop policy if exists sup_purchase_orders_select on public."SUP_Purchase_Orders";
drop policy if exists sup_purchase_orders_mutate on public."SUP_Purchase_Orders";

drop policy if exists sup_purchase_order_items_select on public."SUP_Purchase_Order_Items";
drop policy if exists sup_purchase_order_items_mutate on public."SUP_Purchase_Order_Items";

drop policy if exists sup_stock_transfers_select on public."SUP_Stock_Transfers";
drop policy if exists sup_stock_transfers_mutate on public."SUP_Stock_Transfers";

drop policy if exists sup_stock_transfer_items_select on public."SUP_Stock_Transfer_Items";
drop policy if exists sup_stock_transfer_items_mutate on public."SUP_Stock_Transfer_Items";

drop policy if exists sup_items_select on public."SUP_Items";
drop policy if exists sup_items_insert on public."SUP_Items";
drop policy if exists sup_items_update on public."SUP_Items";
drop policy if exists sup_items_delete on public."SUP_Items";

drop policy if exists sup_locations_select on public."SUP_Locations";
drop policy if exists sup_locations_insert on public."SUP_Locations";
drop policy if exists sup_locations_update on public."SUP_Locations";
drop policy if exists sup_locations_delete on public."SUP_Locations";

drop policy if exists sup_item_lots_select on public."SUP_Item_Lots";
drop policy if exists sup_item_lots_insert on public."SUP_Item_Lots";
drop policy if exists sup_item_lots_update on public."SUP_Item_Lots";
drop policy if exists sup_item_lots_delete on public."SUP_Item_Lots";

drop policy if exists sup_stock_ledger_select on public."SUP_Stock_Ledger";
drop policy if exists sup_stock_ledger_insert on public."SUP_Stock_Ledger";

drop policy if exists sup_invoices_select on public."SUP_Invoices";
drop policy if exists sup_invoices_insert on public."SUP_Invoices";
drop policy if exists sup_invoices_update on public."SUP_Invoices";
drop policy if exists sup_invoices_delete on public."SUP_Invoices";

drop policy if exists sup_invoice_items_select on public."SUP_Invoice_Items";
drop policy if exists sup_invoice_items_insert on public."SUP_Invoice_Items";
drop policy if exists sup_invoice_items_update on public."SUP_Invoice_Items";
drop policy if exists sup_invoice_items_delete on public."SUP_Invoice_Items";

alter table public."SUP_Roles" enable row level security;
alter table public."SUP_Roles" force row level security;

create policy sup_roles_select
on public."SUP_Roles"
for select
to authenticated
using (public.sup_has_permission('rbac.view'));

create policy sup_roles_insert
on public."SUP_Roles"
for insert
to authenticated
with check (public.sup_has_permission('rbac.manage'));

create policy sup_roles_update
on public."SUP_Roles"
for update
to authenticated
using (public.sup_has_permission('rbac.manage'))
with check (public.sup_has_permission('rbac.manage'));

create policy sup_roles_delete
on public."SUP_Roles"
for delete
to authenticated
using (public.sup_has_permission('rbac.manage'));

alter table public."SUP_Permissions" enable row level security;
alter table public."SUP_Permissions" force row level security;

create policy sup_permissions_select
on public."SUP_Permissions"
for select
to authenticated
using (public.sup_has_permission('rbac.view'));

create policy sup_permissions_insert
on public."SUP_Permissions"
for insert
to authenticated
with check (public.sup_has_permission('rbac.manage'));

create policy sup_permissions_update
on public."SUP_Permissions"
for update
to authenticated
using (public.sup_has_permission('rbac.manage'))
with check (public.sup_has_permission('rbac.manage'));

create policy sup_permissions_delete
on public."SUP_Permissions"
for delete
to authenticated
using (public.sup_has_permission('rbac.manage'));

alter table public."SUP_Role_Permissions" enable row level security;
alter table public."SUP_Role_Permissions" force row level security;

create policy sup_role_permissions_select
on public."SUP_Role_Permissions"
for select
to authenticated
using (public.sup_has_permission('rbac.view'));

create policy sup_role_permissions_insert
on public."SUP_Role_Permissions"
for insert
to authenticated
with check (public.sup_has_permission('rbac.manage'));

create policy sup_role_permissions_update
on public."SUP_Role_Permissions"
for update
to authenticated
using (public.sup_has_permission('rbac.manage'))
with check (public.sup_has_permission('rbac.manage'));

create policy sup_role_permissions_delete
on public."SUP_Role_Permissions"
for delete
to authenticated
using (public.sup_has_permission('rbac.manage'));

alter table public."SUP_User_Profiles" enable row level security;
alter table public."SUP_User_Profiles" force row level security;

create policy sup_user_profiles_select
on public."SUP_User_Profiles"
for select
to authenticated
using (
  user_id = auth.uid()
  or public.sup_has_permission('rbac.view')
);

create policy sup_user_profiles_insert
on public."SUP_User_Profiles"
for insert
to authenticated
with check (public.sup_has_permission('rbac.manage'));

create policy sup_user_profiles_update
on public."SUP_User_Profiles"
for update
to authenticated
using (
  user_id = auth.uid()
  or public.sup_has_permission('rbac.manage')
)
with check (
  user_id = auth.uid()
  or public.sup_has_permission('rbac.manage')
);

create policy sup_user_profiles_delete
on public."SUP_User_Profiles"
for delete
to authenticated
using (public.sup_has_permission('rbac.manage'));

alter table public."SUP_Vendors" enable row level security;
alter table public."SUP_Vendors" force row level security;

create policy sup_vendors_select
on public."SUP_Vendors"
for select
to authenticated
using (public.sup_has_any_permission(array['procurement.view', 'procurement.manage', 'inventory.view']));

create policy sup_vendors_mutate
on public."SUP_Vendors"
for all
to authenticated
using (public.sup_has_permission('procurement.manage'))
with check (public.sup_has_permission('procurement.manage'));

alter table public."SUP_Purchase_Requisitions" enable row level security;
alter table public."SUP_Purchase_Requisitions" force row level security;

create policy sup_purchase_requisitions_select
on public."SUP_Purchase_Requisitions"
for select
to authenticated
using (public.sup_has_any_permission(array['procurement.view', 'procurement.manage']));

create policy sup_purchase_requisitions_mutate
on public."SUP_Purchase_Requisitions"
for all
to authenticated
using (public.sup_has_permission('procurement.manage'))
with check (public.sup_has_permission('procurement.manage'));

alter table public."SUP_Purchase_Requisition_Items" enable row level security;
alter table public."SUP_Purchase_Requisition_Items" force row level security;

create policy sup_purchase_requisition_items_select
on public."SUP_Purchase_Requisition_Items"
for select
to authenticated
using (public.sup_has_any_permission(array['procurement.view', 'procurement.manage']));

create policy sup_purchase_requisition_items_mutate
on public."SUP_Purchase_Requisition_Items"
for all
to authenticated
using (public.sup_has_permission('procurement.manage'))
with check (public.sup_has_permission('procurement.manage'));

alter table public."SUP_Purchase_Orders" enable row level security;
alter table public."SUP_Purchase_Orders" force row level security;

create policy sup_purchase_orders_select
on public."SUP_Purchase_Orders"
for select
to authenticated
using (public.sup_has_any_permission(array['procurement.view', 'procurement.manage']));

create policy sup_purchase_orders_mutate
on public."SUP_Purchase_Orders"
for all
to authenticated
using (public.sup_has_permission('procurement.manage'))
with check (public.sup_has_permission('procurement.manage'));

alter table public."SUP_Purchase_Order_Items" enable row level security;
alter table public."SUP_Purchase_Order_Items" force row level security;

create policy sup_purchase_order_items_select
on public."SUP_Purchase_Order_Items"
for select
to authenticated
using (public.sup_has_any_permission(array['procurement.view', 'procurement.manage']));

create policy sup_purchase_order_items_mutate
on public."SUP_Purchase_Order_Items"
for all
to authenticated
using (public.sup_has_permission('procurement.manage'))
with check (public.sup_has_permission('procurement.manage'));

alter table public."SUP_Stock_Transfers" enable row level security;
alter table public."SUP_Stock_Transfers" force row level security;

create policy sup_stock_transfers_select
on public."SUP_Stock_Transfers"
for select
to authenticated
using (public.sup_has_any_permission(array['logistics.view', 'logistics.manage', 'inventory.view']));

create policy sup_stock_transfers_mutate
on public."SUP_Stock_Transfers"
for all
to authenticated
using (public.sup_has_permission('logistics.manage'))
with check (public.sup_has_permission('logistics.manage'));

alter table public."SUP_Stock_Transfer_Items" enable row level security;
alter table public."SUP_Stock_Transfer_Items" force row level security;

create policy sup_stock_transfer_items_select
on public."SUP_Stock_Transfer_Items"
for select
to authenticated
using (public.sup_has_any_permission(array['logistics.view', 'logistics.manage', 'inventory.view']));

create policy sup_stock_transfer_items_mutate
on public."SUP_Stock_Transfer_Items"
for all
to authenticated
using (public.sup_has_permission('logistics.manage'))
with check (public.sup_has_permission('logistics.manage'));

alter table public."SUP_Items" enable row level security;
alter table public."SUP_Items" force row level security;

create policy sup_items_select
on public."SUP_Items"
for select
to authenticated
using (public.sup_has_permission('inventory.view'));

create policy sup_items_insert
on public."SUP_Items"
for insert
to authenticated
with check (public.sup_has_permission('inventory.manage'));

create policy sup_items_update
on public."SUP_Items"
for update
to authenticated
using (public.sup_has_permission('inventory.manage'))
with check (public.sup_has_permission('inventory.manage'));

create policy sup_items_delete
on public."SUP_Items"
for delete
to authenticated
using (public.sup_has_permission('inventory.manage'));

alter table public."SUP_Locations" enable row level security;
alter table public."SUP_Locations" force row level security;

create policy sup_locations_select
on public."SUP_Locations"
for select
to authenticated
using (
  public.sup_has_any_permission(array['inventory.view', 'pos.view', 'pos.create'])
);

create policy sup_locations_insert
on public."SUP_Locations"
for insert
to authenticated
with check (public.sup_has_permission('inventory.manage'));

create policy sup_locations_update
on public."SUP_Locations"
for update
to authenticated
using (public.sup_has_permission('inventory.manage'))
with check (public.sup_has_permission('inventory.manage'));

create policy sup_locations_delete
on public."SUP_Locations"
for delete
to authenticated
using (public.sup_has_permission('inventory.manage'));

alter table public."SUP_Item_Lots" enable row level security;
alter table public."SUP_Item_Lots" force row level security;

create policy sup_item_lots_select
on public."SUP_Item_Lots"
for select
to authenticated
using (
  public.sup_has_any_permission(array['inventory.view', 'pos.view', 'pos.create'])
);

create policy sup_item_lots_insert
on public."SUP_Item_Lots"
for insert
to authenticated
with check (public.sup_has_permission('inventory.manage'));

create policy sup_item_lots_update
on public."SUP_Item_Lots"
for update
to authenticated
using (public.sup_has_permission('inventory.manage'))
with check (public.sup_has_permission('inventory.manage'));

create policy sup_item_lots_delete
on public."SUP_Item_Lots"
for delete
to authenticated
using (public.sup_has_permission('inventory.manage'));

alter table public."SUP_Stock_Ledger" enable row level security;
alter table public."SUP_Stock_Ledger" force row level security;

create policy sup_stock_ledger_select
on public."SUP_Stock_Ledger"
for select
to authenticated
using (public.sup_has_permission('inventory.view'));

create policy sup_stock_ledger_insert
on public."SUP_Stock_Ledger"
for insert
to authenticated
with check (
  public.sup_has_any_permission(array['inventory.manage', 'inventory.issue', 'inventory.receive', 'inventory.adjust', 'pos.create'])
);

alter table public."SUP_Invoices" enable row level security;
alter table public."SUP_Invoices" force row level security;

create policy sup_invoices_select
on public."SUP_Invoices"
for select
to authenticated
using (
  created_by = auth.uid()
  or public.sup_has_permission('pos.view')
);

create policy sup_invoices_insert
on public."SUP_Invoices"
for insert
to authenticated
with check (public.sup_has_permission('pos.create'));

create policy sup_invoices_update
on public."SUP_Invoices"
for update
to authenticated
using (public.sup_has_permission('pos.manage'))
with check (public.sup_has_permission('pos.manage'));

create policy sup_invoices_delete
on public."SUP_Invoices"
for delete
to authenticated
using (public.sup_has_permission('pos.manage'));

alter table public."SUP_Invoice_Items" enable row level security;
alter table public."SUP_Invoice_Items" force row level security;

create policy sup_invoice_items_select
on public."SUP_Invoice_Items"
for select
to authenticated
using (
  public.sup_has_permission('pos.view')
  or exists (
    select 1
    from public."SUP_Invoices" i
    where i.id = invoice_id
      and i.created_by = auth.uid()
  )
);

create policy sup_invoice_items_insert
on public."SUP_Invoice_Items"
for insert
to authenticated
with check (public.sup_has_permission('pos.create'));

create policy sup_invoice_items_update
on public."SUP_Invoice_Items"
for update
to authenticated
using (public.sup_has_permission('pos.manage'))
with check (public.sup_has_permission('pos.manage'));

create policy sup_invoice_items_delete
on public."SUP_Invoice_Items"
for delete
to authenticated
using (public.sup_has_permission('pos.manage'));