-- ═══════════════════════════════════════════════════════════════════
-- عكاظ | OKAZ — core schema
-- ═══════════════════════════════════════════════════════════════════
create extension if not exists pg_trgm;

-- Arabic-aware normalisation used for search (hamza forms, taa marbuta,
-- alef maqsura, tatweel and harakat are folded).
create or replace function okaz_norm(t text) returns text
language sql immutable parallel safe as $$
  select lower(translate(coalesce(t, ''), 'أإآٱةىؤئـًٌٍَُِّْ', 'ااااهيوي'))
$$;

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ───────────── enums ─────────────
create type account_type        as enum ('individual','merchant','business');
create type user_status         as enum ('active','suspended','banned');
create type listing_kind        as enum ('product','service','skill','equipment','stock');
create type item_condition      as enum ('new','like_new','good','needs_repair','not_applicable');
create type product_status      as enum ('draft','pending_review','active','reserved','exchanged','hidden','archived');
create type offer_status        as enum ('pending','accepted','rejected','countered','withdrawn','expired');
create type cash_direction      as enum ('none','offerer_pays','receiver_pays');
create type transaction_status  as enum ('draft','pending','negotiation','accepted','scheduled','inspection','completed','cancelled','disputed','expired');
create type group_status        as enum ('proposed','accepted','rejected','cancelled','completed','expired');
create type member_status       as enum ('pending','accepted','rejected');
create type verification_status as enum ('unverified','pending','verified','rejected');
create type report_reason       as enum ('fake','fraud','prohibited','abuse','suspicious','spam','other');
create type report_status       as enum ('open','reviewing','resolved','dismissed');
create type payment_status      as enum ('pending','confirmed','rejected','refunded');
create type ad_status           as enum ('pending_payment','active','expired','cancelled');
create type subscription_status as enum ('pending_payment','active','expired','cancelled');

-- ───────────── geography & taxonomy ─────────────
create table cities (
  id          serial primary key,
  slug        text not null unique,
  name_ar     text not null,
  name_en     text not null,
  is_active   boolean not null default true,
  sort        int not null default 0
);

create table districts (
  id          serial primary key,
  city_id     int not null references cities(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  is_active   boolean not null default true,
  unique (city_id, name_ar)
);
create index districts_city_idx on districts(city_id);

create table categories (
  id          serial primary key,
  slug        text not null unique,
  name_ar     text not null,
  name_en     text not null,
  icon        text not null default 'tag',
  is_service  boolean not null default false,
  is_active   boolean not null default true,
  sort        int not null default 0
);

create table subcategories (
  id          serial primary key,
  category_id int not null references categories(id) on delete cascade,
  slug        text not null,
  name_ar     text not null,
  name_en     text,
  is_active   boolean not null default true,
  sort        int not null default 0,
  unique (category_id, slug)
);
create index subcategories_cat_idx on subcategories(category_id);

-- ───────────── users & access control ─────────────
create table users (
  id                uuid primary key default gen_random_uuid(),
  phone             text not null unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email             text unique,
  account_type      account_type not null default 'individual',
  status            user_status not null default 'active',
  phone_verified_at timestamptz,
  is_demo           boolean not null default false,
  last_seen_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create trigger users_updated before update on users for each row execute function set_updated_at();

-- secrets live apart from the user row (RLS: system context only)
create table user_credentials (
  user_id        uuid primary key references users(id) on delete cascade,
  password_hash  text not null,
  updated_at     timestamptz not null default now()
);

create table user_profiles (
  user_id      uuid primary key references users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  bio          text check (char_length(bio) <= 500),
  avatar_url   text,
  city_id      int references cities(id),
  district_id  int references districts(id),
  show_phone   boolean not null default false,
  updated_at   timestamptz not null default now()
);
create trigger user_profiles_updated before update on user_profiles for each row execute function set_updated_at();

create table roles (
  id       serial primary key,
  code     text not null unique,
  name_ar  text not null,
  is_staff boolean not null default true
);

create table permissions (
  id          serial primary key,
  code        text not null unique,
  description text not null
);

create table role_permissions (
  role_id       int not null references roles(id) on delete cascade,
  permission_id int not null references permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table user_roles (
  user_id    uuid not null references users(id) on delete cascade,
  role_id    int not null references roles(id) on delete cascade,
  granted_by uuid references users(id),
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  token_hash   text not null unique,
  user_agent   text,
  ip           text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);
create index sessions_user_idx on sessions(user_id);

create table otp_codes (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  purpose     text not null check (purpose in ('verify_phone','reset_password')),
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index otp_phone_idx on otp_codes(phone, purpose, created_at desc);

create table user_blocks (
  blocker_id uuid not null references users(id) on delete cascade,
  blocked_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ───────────── businesses / stores ─────────────
create table business_profiles (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null references users(id),
  kind                   text not null check (kind in ('merchant','company')),
  name                   text not null check (char_length(name) between 2 and 80),
  slug                   text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  description            text check (char_length(description) <= 2000),
  logo_url               text,
  cover_url              text,
  city_id                int references cities(id),
  district_id            int references districts(id),
  address                text,
  public_phone           text,
  public_email           text,
  website                text,
  commercial_register_no text,
  verification_status    verification_status not null default 'unverified',
  verification_note      text,
  verified_at            timestamptz,
  verified_by            uuid references users(id),
  is_demo                boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  deleted_at             timestamptz
);
create index business_owner_idx on business_profiles(owner_id);
create trigger business_updated before update on business_profiles for each row execute function set_updated_at();

create table business_members (
  business_id uuid not null references business_profiles(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  role        text not null check (role in ('owner','manager','staff')),
  permissions text[] not null default '{}',
  added_by    uuid references users(id),
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_idx on business_members(user_id);

-- ───────────── listings ─────────────
create table products (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid not null references users(id),
  business_id             uuid references business_profiles(id),
  kind                    listing_kind not null default 'product',
  title                   text not null check (char_length(title) between 3 and 120),
  description             text not null default '' check (char_length(description) <= 5000),
  category_id             int references categories(id),
  subcategory_id          int references subcategories(id),
  condition               item_condition not null default 'good',
  quantity                int not null default 1 check (quantity >= 0),
  estimated_value         numeric(12,2) not null default 0 check (estimated_value >= 0),
  currency                char(3) not null default 'LYD',
  city_id                 int references cities(id),
  district_id             int references districts(id),
  negotiable              boolean not null default true,
  accepts_direct          boolean not null default true,
  accepts_cash_difference boolean not null default false,
  accepts_multi_party     boolean not null default true,
  wanted_description      text check (char_length(wanted_description) <= 1000),
  status                  product_status not null default 'draft',
  draft_step              int not null default 1,
  featured_until          timestamptz,
  view_count              int not null default 0,
  is_demo                 boolean not null default false,
  moderation_note         text,
  published_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  deleted_at              timestamptz
);
create index products_status_pub_idx on products(status, published_at desc) where deleted_at is null;
create index products_owner_idx on products(owner_id) where deleted_at is null;
create index products_cat_idx on products(category_id, subcategory_id);
create index products_city_idx on products(city_id, district_id);
create index products_value_idx on products(estimated_value);
create index products_featured_idx on products(featured_until) where featured_until is not null;
create index products_business_idx on products(business_id) where business_id is not null;
create index products_search_trgm on products using gin (
  okaz_norm(title || ' ' || description || ' ' || coalesce(wanted_description, '')) gin_trgm_ops
);
create trigger products_updated before update on products for each row execute function set_updated_at();

create table product_images (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  url        text not null,
  width      int,
  height     int,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on product_images(product_id, sort);

create table product_wanted_items (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid not null references products(id) on delete cascade,
  category_id    int references categories(id),
  subcategory_id int references subcategories(id),
  keywords       text check (char_length(keywords) <= 200),
  created_at     timestamptz not null default now(),
  check (category_id is not null or keywords is not null)
);
create index wanted_product_idx on product_wanted_items(product_id);
create index wanted_cat_idx on product_wanted_items(category_id);

create table saved_products (
  user_id    uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table saved_searches (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users(id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 80),
  query            jsonb not null default '{}',
  notify           boolean not null default true,
  last_notified_at timestamptz,
  created_at       timestamptz not null default now()
);
create index saved_searches_user_idx on saved_searches(user_id);

-- ───────────── offers ─────────────
create table exchange_offers (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references products(id),   -- the listing the negotiation is about
  from_user_id    uuid not null references users(id),
  to_user_id      uuid not null references users(id),
  parent_offer_id uuid references exchange_offers(id),
  status          offer_status not null default 'pending',
  cash_difference numeric(12,2) not null default 0 check (cash_difference >= 0),
  cash_direction  cash_direction not null default 'none',
  message         text check (char_length(message) <= 1000),
  terms           text check (char_length(terms) <= 1000),
  expires_at      timestamptz not null,
  responded_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (from_user_id <> to_user_id),
  check ((cash_direction = 'none') = (cash_difference = 0))
);
create index offers_from_idx on exchange_offers(from_user_id, status);
create index offers_to_idx on exchange_offers(to_user_id, status);
create index offers_product_idx on exchange_offers(product_id);
create trigger offers_updated before update on exchange_offers for each row execute function set_updated_at();

-- side 'offered' = owned by from_user, side 'requested' = owned by to_user
create table exchange_offer_items (
  id         uuid primary key default gen_random_uuid(),
  offer_id   uuid not null references exchange_offers(id) on delete cascade,
  product_id uuid not null references products(id),
  side       text not null check (side in ('offered','requested')),
  quantity   int not null default 1 check (quantity > 0),
  unique (offer_id, product_id)
);
create index offer_items_offer_idx on exchange_offer_items(offer_id);
create index offer_items_product_idx on exchange_offer_items(product_id);

-- ───────────── دائرة عكاظ (multi-party circles) ─────────────
create table exchange_groups (
  id          uuid primary key default gen_random_uuid(),
  status      group_status not null default 'proposed',
  created_by  uuid not null references users(id),
  score       numeric(6,2),
  explanation jsonb not null default '{}',
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger groups_updated before update on exchange_groups for each row execute function set_updated_at();

create table exchange_group_members (
  group_id            uuid not null references exchange_groups(id) on delete cascade,
  user_id             uuid not null references users(id),
  position            int not null,
  gives_product_id    uuid not null references products(id),
  receives_product_id uuid not null references products(id),
  status              member_status not null default 'pending',
  responded_at        timestamptz,
  primary key (group_id, user_id),
  unique (group_id, position)
);
create index group_members_user_idx on exchange_group_members(user_id);

-- algorithm output: explainable candidate circles surfaced to a user
create table exchange_group_proposals (
  id          uuid primary key default gen_random_uuid(),
  for_user_id uuid not null references users(id) on delete cascade,
  signature   text not null,
  product_ids uuid[] not null,
  user_ids    uuid[] not null,
  score       numeric(6,2) not null,
  explanation jsonb not null,
  status      text not null default 'suggested' check (status in ('suggested','converted','dismissed')),
  group_id    uuid references exchange_groups(id),
  created_at  timestamptz not null default now(),
  unique (for_user_id, signature)
);

-- ───────────── transactions ─────────────
create sequence transaction_code_seq;
create table exchange_transactions (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique default ('OKZ-' || to_char(now(), 'YY') || '-' || lpad(nextval('transaction_code_seq')::text, 6, '0')),
  offer_id           uuid unique references exchange_offers(id),
  group_id           uuid unique references exchange_groups(id),
  status             transaction_status not null default 'accepted',
  cash_difference    numeric(12,2) not null default 0,
  cash_direction     cash_direction not null default 'none',
  cash_payer_id      uuid references users(id),
  agreement          jsonb not null default '{}',
  meeting_at         timestamptz,
  meeting_place      text check (char_length(meeting_place) <= 300),
  meeting_city_id    int references cities(id),
  meeting_proposed_by uuid references users(id),
  completed_at       timestamptz,
  cancelled_at       timestamptz,
  cancel_reason      text,
  disputed_at        timestamptz,
  dispute_reason     text,
  resolution_note    text,
  resolved_by        uuid references users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((offer_id is not null) <> (group_id is not null))
);
create index transactions_status_idx on exchange_transactions(status);
create trigger transactions_updated before update on exchange_transactions for each row execute function set_updated_at();

create table transaction_parties (
  transaction_id        uuid not null references exchange_transactions(id) on delete cascade,
  user_id               uuid not null references users(id),
  schedule_agreed_at    timestamptz,
  delivery_confirmed_at timestamptz,
  primary key (transaction_id, user_id)
);
create index transaction_parties_user_idx on transaction_parties(user_id);

create table transaction_items (
  id             uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references exchange_transactions(id) on delete cascade,
  product_id     uuid not null references products(id),
  from_user_id   uuid not null references users(id),
  to_user_id     uuid not null references users(id),
  quantity       int not null default 1,
  value_snapshot numeric(12,2) not null default 0,
  title_snapshot text not null
);
create index transaction_items_tx_idx on transaction_items(transaction_id);

-- append-only timeline (UPDATE/DELETE revoked from the app role)
create table transaction_events (
  id             bigserial primary key,
  transaction_id uuid not null references exchange_transactions(id) on delete cascade,
  actor_id       uuid references users(id),
  type           text not null,
  from_status    transaction_status,
  to_status      transaction_status,
  data           jsonb not null default '{}',
  created_at     timestamptz not null default now()
);
create index transaction_events_tx_idx on transaction_events(transaction_id, id);

-- ───────────── messaging ─────────────
create table conversations (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid references products(id),
  offer_id        uuid references exchange_offers(id),
  transaction_id  uuid references exchange_transactions(id),
  group_id        uuid references exchange_groups(id),
  created_by      uuid not null references users(id),
  last_message_at timestamptz,
  created_at      timestamptz not null default now()
);
create index conversations_product_idx on conversations(product_id);
create index conversations_tx_idx on conversations(transaction_id);
create index conversations_group_idx on conversations(group_id);

create table conversation_members (
  conversation_id uuid not null references conversations(id) on delete cascade,
  user_id         uuid not null references users(id) on delete cascade,
  last_read_at    timestamptz,
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on conversation_members(user_id);

create table messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id       uuid not null references users(id),
  body            text check (char_length(body) <= 2000),
  image_url       text,
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  check (body is not null or image_url is not null)
);
create index messages_conv_idx on messages(conversation_id, created_at);
create index messages_sender_idx on messages(sender_id, created_at desc);

-- ───────────── trust ─────────────
create table reviews (
  id                   uuid primary key default gen_random_uuid(),
  transaction_id       uuid not null references exchange_transactions(id),
  reviewer_id          uuid not null references users(id),
  reviewee_id          uuid not null references users(id),
  rating               smallint not null check (rating between 1 and 5),
  commitment_rating    smallint not null check (commitment_rating between 1 and 5),
  accuracy_rating      smallint not null check (accuracy_rating between 1 and 5),
  communication_rating smallint not null check (communication_rating between 1 and 5),
  comment              text check (char_length(comment) <= 1000),
  is_hidden            boolean not null default false,
  created_at           timestamptz not null default now(),
  unique (transaction_id, reviewer_id, reviewee_id),
  check (reviewer_id <> reviewee_id)
);
create index reviews_reviewee_idx on reviews(reviewee_id) where not is_hidden;

create table reports (
  id              uuid primary key default gen_random_uuid(),
  reporter_id     uuid not null references users(id),
  target_type     text not null check (target_type in ('product','user','message','conversation','business','review')),
  target_id       uuid not null,
  reason          report_reason not null,
  details         text check (char_length(details) <= 2000),
  status          report_status not null default 'open',
  handled_by      uuid references users(id),
  handled_at      timestamptz,
  resolution_note text,
  created_at      timestamptz not null default now()
);
create index reports_status_idx on reports(status, created_at desc);
create index reports_target_idx on reports(target_type, target_id);

-- ───────────── monetisation (configurable from admin) ─────────────
create table subscription_plans (
  id                  serial primary key,
  code                text not null unique,
  name_ar             text not null,
  kind                text not null check (kind in ('store','featured','enterprise')),
  price               numeric(12,2) not null check (price >= 0),
  currency            char(3) not null default 'LYD',
  duration_days       int not null check (duration_days > 0),
  max_active_listings int,
  features            jsonb not null default '[]',
  is_active           boolean not null default true,
  sort                int not null default 0,
  updated_at          timestamptz not null default now()
);

create table payments (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null references users(id),
  amount                      numeric(12,2) not null check (amount >= 0),
  currency                    char(3) not null default 'LYD',
  purpose                     text not null check (purpose in ('featured_ad','subscription','other')),
  reference_id                uuid,
  method                      text not null default 'manual' check (method in ('manual','bank_transfer','cash','gateway')),
  status                      payment_status not null default 'pending',
  is_electronically_processed boolean not null default false,
  provider_ref                text,
  note                        text,
  confirmed_by                uuid references users(id),
  confirmed_at                timestamptz,
  created_at                  timestamptz not null default now()
);
create index payments_user_idx on payments(user_id);
create index payments_status_idx on payments(status);

create table subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id),
  business_id uuid references business_profiles(id),
  plan_id     int not null references subscription_plans(id),
  status      subscription_status not null default 'pending_payment',
  starts_at   timestamptz,
  ends_at     timestamptz,
  payment_id  uuid references payments(id),
  created_at  timestamptz not null default now()
);
create index subscriptions_user_idx on subscriptions(user_id);
create index subscriptions_business_idx on subscriptions(business_id);

create table advertisements (
  id         uuid primary key default gen_random_uuid(),
  placement  text not null default 'featured' check (placement in ('featured','home_banner','category_sponsor')),
  product_id uuid references products(id),
  user_id    uuid references users(id),
  plan_id    int references subscription_plans(id),
  title      text,
  image_url  text,
  link_url   text,
  status     ad_status not null default 'pending_payment',
  starts_at  timestamptz,
  ends_at    timestamptz,
  payment_id uuid references payments(id),
  created_at timestamptz not null default now(),
  check (placement <> 'featured' or product_id is not null)
);
create index ads_status_idx on advertisements(status, placement);

-- ───────────── system ─────────────
create table notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  type       text not null,
  title      text not null,
  body       text,
  link       text,
  data       jsonb not null default '{}',
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications(user_id, created_at desc);
create index notifications_unread_idx on notifications(user_id) where read_at is null;

create table audit_logs (
  id          bigserial primary key,
  actor_id    uuid references users(id),
  action      text not null,
  target_type text,
  target_id   text,
  data        jsonb not null default '{}',
  ip          text,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs(created_at desc);
create index audit_logs_actor_idx on audit_logs(actor_id);

create table platform_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid references users(id),
  updated_at  timestamptz not null default now()
);

-- Aggregated, public trust signals (no private rows exposed).
create view user_trust as
select
  u.id as user_id,
  coalesce((select round(avg(r.rating)::numeric, 1) from reviews r where r.reviewee_id = u.id and not r.is_hidden), 0) as avg_rating,
  (select count(*) from reviews r where r.reviewee_id = u.id and not r.is_hidden)::int as review_count,
  (select count(*) from transaction_parties tp join exchange_transactions t on t.id = tp.transaction_id
     where tp.user_id = u.id and t.status = 'completed')::int as completed_count
from users u;
