alter table if exists public."SUP_Items"
  add column if not exists selling_price numeric(18,2) not null default 0;

update public."SUP_Items"
set selling_price = 0
where selling_price is null;

alter table public."SUP_Items"
  alter column selling_price set default 0,
  alter column selling_price set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sup_items_selling_price_chk'
  ) then
    alter table public."SUP_Items"
      add constraint sup_items_selling_price_chk check (selling_price >= 0);
  end if;
end
$$;