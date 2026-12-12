-- ═══════════════════════════════════════════════════════════════════
-- RLS for publicly readable tables: anyone may read the catalogue,
-- but writes are restricted to the owner, store managers, staff or
-- trusted system context. (Found by the integration test suite.)
-- ═══════════════════════════════════════════════════════════════════

create or replace function is_business_manager(bid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_members where business_id = bid and user_id = app_uid() and role in ('owner','manager')) $$;
create or replace function is_business_owner(bid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_profiles where id = bid and owner_id = app_uid()) $$;
create or replace function can_edit_product(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select app_is_system() or app_is_staff() or exists (
    select 1 from products p where p.id = pid and (p.owner_id = app_uid() or (p.business_id is not null and is_business_manager(p.business_id)))) $$;

-- ── products & children
alter table products enable row level security;
create policy prod_select on products for select using (true);
create policy prod_insert on products for insert with check (
  app_is_system() or (owner_id = app_uid() and (business_id is null or is_business_manager(business_id))));
create policy prod_update on products for update using (can_edit_product(id))
  with check (app_is_system() or app_is_staff() or owner_id = app_uid() or (business_id is not null and is_business_manager(business_id)));
create policy prod_delete on products for delete using (app_is_system() or app_is_staff());

alter table product_images enable row level security;
create policy pimg_select on product_images for select using (true);
create policy pimg_write on product_images for all using (can_edit_product(product_id)) with check (can_edit_product(product_id));

alter table product_wanted_items enable row level security;
create policy pwant_select on product_wanted_items for select using (true);
create policy pwant_write on product_wanted_items for all using (can_edit_product(product_id)) with check (can_edit_product(product_id));

-- ── accounts
alter table users enable row level security;
create policy users_select on users for select using (true);
create policy users_insert on users for insert with check (app_is_system());
create policy users_update on users for update using (id = app_uid() or app_is_staff() or app_is_system());

alter table user_profiles enable row level security;
create policy profiles_select on user_profiles for select using (true);
create policy profiles_insert on user_profiles for insert with check (app_is_system());
create policy profiles_update on user_profiles for update using (user_id = app_uid() or app_is_staff() or app_is_system());

alter table user_roles enable row level security;
create policy uroles_select on user_roles for select using (true);
create policy uroles_write on user_roles for all using (app_is_staff() or app_is_system()) with check (app_is_staff() or app_is_system());

-- ── stores
alter table business_profiles enable row level security;
create policy biz_select on business_profiles for select using (true);
create policy biz_insert on business_profiles for insert with check (owner_id = app_uid() or app_is_system());
create policy biz_update on business_profiles for update using (is_business_manager(id) or app_is_staff() or app_is_system());

alter table business_members enable row level security;
create policy bizm_select on business_members for select using (true);
create policy bizm_write on business_members for all using (is_business_owner(business_id) or app_is_staff() or app_is_system())
  with check (is_business_owner(business_id) or app_is_staff() or app_is_system());

-- ── reviews: written only by the reviewer (service checks completion + party), moderated by staff
alter table reviews enable row level security;
create policy rev_select on reviews for select using (true);
create policy rev_insert on reviews for insert with check (reviewer_id = app_uid() and is_transaction_party(transaction_id));
create policy rev_update on reviews for update using (app_is_staff() or app_is_system());
create policy rev_delete on reviews for delete using (app_is_staff() or app_is_system());

-- ── ads
alter table advertisements enable row level security;
create policy ads_select on advertisements for select using (true);
create policy ads_insert on advertisements for insert with check (user_id = app_uid() or app_is_staff() or app_is_system());
create policy ads_update on advertisements for update using (app_is_staff() or app_is_system());

-- ── reference data & configuration: staff / system writes only
do $$
declare t text;
begin
  foreach t in array array['platform_settings','categories','subcategories','cities','districts','subscription_plans','roles','permissions','role_permissions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (true)', t || '_select', t);
    execute format('create policy %I on %I for all using (app_is_staff() or app_is_system()) with check (app_is_staff() or app_is_system())', t || '_write', t);
  end loop;
end $$;
