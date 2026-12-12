-- ═══════════════════════════════════════════════════════════════════
-- Row Level Security. The application connects as a non-owner role and
-- every request runs inside a transaction that sets:
--   app.user_id   — the authenticated user (empty for guests)
--   app.is_staff  — 'on' for admin / super admin
--   app.is_system — 'on' for trusted server-side operations (auth, fan-out)
-- Service-layer checks are the first line of defence; these policies make
-- sure a bug there can never leak another user's private rows.
-- ═══════════════════════════════════════════════════════════════════

create or replace function app_uid() returns uuid language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid $$;
create or replace function app_is_staff() returns boolean language sql stable as $$
  select coalesce(current_setting('app.is_staff', true), '') = 'on' $$;
create or replace function app_is_system() returns boolean language sql stable as $$
  select coalesce(current_setting('app.is_system', true), '') = 'on' $$;

-- SECURITY DEFINER helpers avoid recursive policy evaluation.
create or replace function is_conversation_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members where conversation_id = cid and user_id = app_uid()) $$;
create or replace function conversation_is_reported(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from reports where status in ('open','reviewing') and (
    (target_type = 'conversation' and target_id = cid) or
    (target_type = 'message' and target_id in (select id from messages where conversation_id = cid)))) $$;
create or replace function is_transaction_party(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from transaction_parties where transaction_id = tid and user_id = app_uid()) $$;
create or replace function is_group_member(gid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from exchange_group_members where group_id = gid and user_id = app_uid()) $$;

-- ── secrets: system only
alter table user_credentials enable row level security;
create policy creds_system on user_credentials using (app_is_system()) with check (app_is_system());
alter table sessions enable row level security;
create policy sessions_system on sessions using (app_is_system()) with check (app_is_system());
alter table otp_codes enable row level security;
create policy otp_system on otp_codes using (app_is_system()) with check (app_is_system());

-- ── personal lists
alter table saved_products enable row level security;
create policy saved_products_own on saved_products
  using (user_id = app_uid() or app_is_system()) with check (user_id = app_uid() or app_is_system());
alter table saved_searches enable row level security;
create policy saved_searches_own on saved_searches
  using (user_id = app_uid() or app_is_system()) with check (user_id = app_uid() or app_is_system());
alter table user_blocks enable row level security;
create policy blocks_own on user_blocks
  using (blocker_id = app_uid() or blocked_id = app_uid() or app_is_system())
  with check (blocker_id = app_uid() or app_is_system());

alter table notifications enable row level security;
create policy notif_select on notifications for select using (user_id = app_uid() or app_is_system());
create policy notif_update on notifications for update using (user_id = app_uid() or app_is_system());
create policy notif_delete on notifications for delete using (user_id = app_uid() or app_is_system());
create policy notif_insert on notifications for insert with check (app_uid() is not null or app_is_system());

-- ── conversations & messages (staff only see conversations under an open report)
alter table conversations enable row level security;
create policy conv_select on conversations for select using (
  app_is_system() or created_by = app_uid() or is_conversation_member(id)
  or (app_is_staff() and conversation_is_reported(id)));
create policy conv_insert on conversations for insert with check (created_by = app_uid() or app_is_system());
create policy conv_update on conversations for update using (is_conversation_member(id) or app_is_system());

alter table conversation_members enable row level security;
create policy convm_select on conversation_members for select using (
  app_is_system() or user_id = app_uid() or is_conversation_member(conversation_id)
  or (app_is_staff() and conversation_is_reported(conversation_id)));
create policy convm_insert on conversation_members for insert with check (
  app_is_system() or exists (select 1 from conversations c where c.id = conversation_id and c.created_by = app_uid()));
create policy convm_update on conversation_members for update using (user_id = app_uid() or app_is_system());

alter table messages enable row level security;
create policy msg_select on messages for select using (
  app_is_system() or is_conversation_member(conversation_id)
  or (app_is_staff() and conversation_is_reported(conversation_id)));
create policy msg_insert on messages for insert with check (
  app_is_system() or (sender_id = app_uid() and is_conversation_member(conversation_id)));
create policy msg_update on messages for update using (sender_id = app_uid() or app_is_system());

-- ── offers
alter table exchange_offers enable row level security;
create policy offers_select on exchange_offers for select using (
  from_user_id = app_uid() or to_user_id = app_uid() or app_is_staff() or app_is_system());
create policy offers_insert on exchange_offers for insert with check (from_user_id = app_uid() or app_is_system());
create policy offers_update on exchange_offers for update using (
  from_user_id = app_uid() or to_user_id = app_uid() or app_is_staff() or app_is_system());

alter table exchange_offer_items enable row level security;
create policy offer_items_select on exchange_offer_items for select using (
  exists (select 1 from exchange_offers o where o.id = offer_id));  -- inherits offer visibility
create policy offer_items_insert on exchange_offer_items for insert with check (
  app_is_system() or exists (select 1 from exchange_offers o where o.id = offer_id and o.from_user_id = app_uid()));

-- ── transactions (creation runs in system context after service-level checks)
alter table exchange_transactions enable row level security;
create policy tx_select on exchange_transactions for select using (is_transaction_party(id) or app_is_staff() or app_is_system());
create policy tx_insert on exchange_transactions for insert with check (app_is_system());
create policy tx_update on exchange_transactions for update using (is_transaction_party(id) or app_is_staff() or app_is_system());

alter table transaction_parties enable row level security;
create policy txp_select on transaction_parties for select using (
  is_transaction_party(transaction_id) or app_is_staff() or app_is_system());
create policy txp_insert on transaction_parties for insert with check (app_is_system());
create policy txp_update on transaction_parties for update using (user_id = app_uid() or app_is_system());

alter table transaction_items enable row level security;
create policy txi_select on transaction_items for select using (
  is_transaction_party(transaction_id) or app_is_staff() or app_is_system());
create policy txi_insert on transaction_items for insert with check (app_is_system());

alter table transaction_events enable row level security;
create policy txe_select on transaction_events for select using (
  is_transaction_party(transaction_id) or app_is_staff() or app_is_system());
create policy txe_insert on transaction_events for insert with check (
  is_transaction_party(transaction_id) or app_is_staff() or app_is_system());

-- ── circles
alter table exchange_groups enable row level security;
create policy grp_select on exchange_groups for select using (is_group_member(id) or app_is_staff() or app_is_system());
create policy grp_insert on exchange_groups for insert with check (app_is_system());
create policy grp_update on exchange_groups for update using (is_group_member(id) or app_is_staff() or app_is_system());

alter table exchange_group_members enable row level security;
create policy grpm_select on exchange_group_members for select using (is_group_member(group_id) or app_is_staff() or app_is_system());
create policy grpm_insert on exchange_group_members for insert with check (app_is_system());
create policy grpm_update on exchange_group_members for update using (user_id = app_uid() or app_is_system());

alter table exchange_group_proposals enable row level security;
create policy grpp_own on exchange_group_proposals
  using (for_user_id = app_uid() or app_is_staff() or app_is_system())
  with check (for_user_id = app_uid() or app_is_system());

-- ── money & moderation
alter table payments enable row level security;
create policy pay_select on payments for select using (user_id = app_uid() or app_is_staff() or app_is_system());
create policy pay_insert on payments for insert with check (user_id = app_uid() or app_is_staff() or app_is_system());
create policy pay_update on payments for update using (app_is_staff() or app_is_system());

alter table subscriptions enable row level security;
create policy sub_select on subscriptions for select using (user_id = app_uid() or app_is_staff() or app_is_system());
create policy sub_insert on subscriptions for insert with check (user_id = app_uid() or app_is_staff() or app_is_system());
create policy sub_update on subscriptions for update using (app_is_staff() or app_is_system());

alter table reports enable row level security;
create policy rep_select on reports for select using (reporter_id = app_uid() or app_is_staff() or app_is_system());
create policy rep_insert on reports for insert with check (reporter_id = app_uid());
create policy rep_update on reports for update using (app_is_staff() or app_is_system());

alter table audit_logs enable row level security;
create policy audit_select on audit_logs for select using (app_is_staff());
create policy audit_insert on audit_logs for insert with check (app_is_staff() or app_is_system());
