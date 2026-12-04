-- ============================================================
--  Defense-in-Depth Row Level Security (RLS) Policies
--  Run in Supabase SQL Editor after migration.sql
-- ============================================================

-- Helper function: return the authenticated user's business_id
create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
as $$
  select business_id from public.users where id = auth.uid() limit 1;
$$;

-- Businesses: users can only read their own business
drop policy if exists "businesses_tenant_select" on businesses;
create policy "businesses_tenant_select" on businesses
  for select using (id = public.current_business_id());

-- Users: users can only read profiles in their own business
drop policy if exists "users_tenant_select" on users;
create policy "users_tenant_select" on users
  for select using (business_id = public.current_business_id());

-- Leads
drop policy if exists "leads_tenant_all" on leads;
create policy "leads_tenant_all" on leads
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Calls
drop policy if exists "calls_tenant_all" on calls;
create policy "calls_tenant_all" on calls
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Bookings
drop policy if exists "bookings_tenant_all" on bookings;
create policy "bookings_tenant_all" on bookings
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Messages
drop policy if exists "messages_tenant_all" on messages;
create policy "messages_tenant_all" on messages
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Conversations
drop policy if exists "conversations_tenant_all" on conversations;
create policy "conversations_tenant_all" on conversations
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Followups
drop policy if exists "followups_tenant_all" on followups;
create policy "followups_tenant_all" on followups
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Reviews
drop policy if exists "reviews_tenant_all" on reviews;
create policy "reviews_tenant_all" on reviews
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- Availability Blocks
drop policy if exists "availability_blocks_tenant_all" on availability_blocks;
create policy "availability_blocks_tenant_all" on availability_blocks
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());
