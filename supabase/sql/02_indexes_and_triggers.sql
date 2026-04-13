create index if not exists sup_user_profiles_role_idx
  on public."SUP_User_Profiles"(role_id);

create index if not exists sup_role_permissions_role_idx
  on public."SUP_Role_Permissions"(role_id);

create index if not exists sup_role_permissions_permission_idx
  on public."SUP_Role_Permissions"(permission_id);

create index if not exists sup_items_name_idx
  on public."SUP_Items"(item_name);

create index if not exists sup_item_lots_fefo_idx
  on public."SUP_Item_Lots"(item_id, location_id, expiration_date, received_at, created_at)
  where quantity_on_hand > 0 and status = 'ACTIVE';

create index if not exists sup_stock_ledger_item_loc_created_idx
  on public."SUP_Stock_Ledger"(item_id, location_id, created_at desc);

create index if not exists sup_stock_ledger_reference_idx
  on public."SUP_Stock_Ledger"(reference_type, reference_id);

create index if not exists sup_invoices_visit_idx
  on public."SUP_Invoices"(visit_id);

create index if not exists sup_invoices_location_status_idx
  on public."SUP_Invoices"(location_id, status, created_at desc);

create index if not exists sup_invoice_items_invoice_idx
  on public."SUP_Invoice_Items"(invoice_id);

create index if not exists sup_invoice_items_item_idx
  on public."SUP_Invoice_Items"(item_id);

create or replace function public.sup_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_sup_roles_updated_at on public."SUP_Roles";
create trigger trg_sup_roles_updated_at
before update on public."SUP_Roles"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_permissions_updated_at on public."SUP_Permissions";
create trigger trg_sup_permissions_updated_at
before update on public."SUP_Permissions"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_role_permissions_updated_at on public."SUP_Role_Permissions";
create trigger trg_sup_role_permissions_updated_at
before update on public."SUP_Role_Permissions"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_user_profiles_updated_at on public."SUP_User_Profiles";
create trigger trg_sup_user_profiles_updated_at
before update on public."SUP_User_Profiles"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_locations_updated_at on public."SUP_Locations";
create trigger trg_sup_locations_updated_at
before update on public."SUP_Locations"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_items_updated_at on public."SUP_Items";
create trigger trg_sup_items_updated_at
before update on public."SUP_Items"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_item_lots_updated_at on public."SUP_Item_Lots";
create trigger trg_sup_item_lots_updated_at
before update on public."SUP_Item_Lots"
for each row
execute function public.sup_set_updated_at();

drop trigger if exists trg_sup_invoices_updated_at on public."SUP_Invoices";
create trigger trg_sup_invoices_updated_at
before update on public."SUP_Invoices"
for each row
execute function public.sup_set_updated_at();