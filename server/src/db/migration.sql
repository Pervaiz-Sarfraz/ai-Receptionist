-- ============================================================
--  AI RECEPTIONIST — Supabase SQL Migration
--  Run this in: Supabase Dashboard → SQL Editor
-- ============================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ─── Businesses ─────────────────────────────────────────────
create table if not exists businesses (
  id              uuid primary key default uuid_generate_v4(),
  name            text not null,
  phone           text,
  email           text,
  address         text,
  timezone        text default 'America/New_York',
  hours_start     time default '08:00',
  hours_end       time default '18:00',
  business_days   text[] default array['Mon','Tue','Wed','Thu','Fri'],
  service_types   text[] default array['Plumbing','HVAC','Electrical','Cleaning','Moving'],
  knowledge_base  text,                   -- Plain text FAQ / info for the AI
  greeting        text,                   -- Custom AI greeting message
  google_tokens   jsonb,                  -- Stored OAuth tokens (encrypted at rest by Supabase)
  stripe_customer_id text,
  subscription_tier text default 'free',
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

-- ─── Users (Business Owners / Staff — Linked to Supabase auth.users) ──
create table if not exists users (
  id              uuid primary key references auth.users(id) on delete cascade,
  business_id     uuid references businesses(id) on delete cascade,
  email           text unique not null,
  password_hash   text,
  name            text,
  role            text default 'owner' check (role in ('owner','admin','staff')),
  created_at      timestamptz default now()
);

-- ─── Leads (Contacts who called/texted) ─────────────────────
create table if not exists leads (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  name            text,
  phone           text not null,
  email           text,
  address         text,
  source          text default 'call' check (source in ('call','sms','web','manual')),
  status          text default 'new' check (status in ('new','qualified','booked','completed','lost','unresponsive')),
  notes           text,
  tags            text[],
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index if not exists idx_leads_business on leads(business_id);
create index if not exists idx_leads_phone on leads(phone);
create index if not exists idx_leads_status on leads(status);

-- ─── Calls ──────────────────────────────────────────────────
create table if not exists calls (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  lead_id         uuid references leads(id) on delete set null,
  call_sid        text unique,            -- Twilio CallSid
  from_number     text,
  to_number       text,
  direction       text default 'inbound' check (direction in ('inbound','outbound')),
  status          text default 'initiated',
  duration        int default 0,          -- seconds
  transcript      text,
  summary         text,                   -- AI-generated summary
  recording_url   text,
  missed          boolean default false,
  textback_sent   boolean default false,
  ai_data         jsonb,                  -- captured: service_type, urgency, notes
  created_at      timestamptz default now(),
  ended_at        timestamptz
);

create index if not exists idx_calls_business on calls(business_id);
create index if not exists idx_calls_lead on calls(lead_id);
create index if not exists idx_calls_created on calls(created_at desc);

-- ─── Bookings (Appointments) ────────────────────────────────
create table if not exists bookings (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  lead_id         uuid references leads(id) on delete set null,
  call_id         uuid references calls(id) on delete set null,
  google_event_id text,
  service_type    text,
  description     text,
  address         text,
  scheduled_at    timestamptz not null,
  duration_min    int default 60,
  status          text default 'confirmed' check (status in ('pending','confirmed','in_progress','completed','cancelled','no_show')),
  urgency         text default 'normal' check (urgency in ('emergency','urgent','normal','scheduled')),
  estimated_cost  numeric(10,2),
  final_cost      numeric(10,2),
  photos          text[],                 -- Cloudinary URLs
  notes           text,
  reminder_sent   boolean default false,
  review_sent     boolean default false,
  payment_link    text,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index if not exists idx_bookings_business on bookings(business_id);
create index if not exists idx_bookings_lead on bookings(lead_id);
create index if not exists idx_bookings_scheduled on bookings(scheduled_at);
create index if not exists idx_bookings_status on bookings(status);

-- ─── SMS Messages ────────────────────────────────────────────
create table if not exists messages (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  lead_id         uuid references leads(id) on delete set null,
  call_id         uuid references calls(id) on delete set null,
  booking_id      uuid references bookings(id) on delete set null,
  message_sid     text unique,
  direction       text default 'outbound' check (direction in ('inbound','outbound')),
  from_number     text,
  to_number       text,
  body            text,
  media_urls      text[],
  status          text default 'queued',
  type            text default 'general' check (type in ('general','confirmation','reminder','missed_call','review_request','payment')),
  created_at      timestamptz default now()
);

create index if not exists idx_messages_business on messages(business_id);
create index if not exists idx_messages_lead on messages(lead_id);

-- ─── AI Conversation Sessions ────────────────────────────────
create table if not exists conversations (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  lead_id         uuid references leads(id) on delete set null,
  call_id         uuid references calls(id) on delete set null,
  channel         text default 'sms' check (channel in ('call','sms','web')),
  messages        jsonb default '[]'::jsonb,  -- [{role, content, timestamp}]
  state           jsonb default '{}'::jsonb,  -- captured fields
  status          text default 'active' check (status in ('active','completed','abandoned')),
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

create index if not exists idx_conversations_business on conversations(business_id);

-- ─── Follow-ups ───────────────────────────────────────────────
create table if not exists followups (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  lead_id         uuid references leads(id) on delete set null,
  booking_id      uuid references bookings(id) on delete set null,
  type            text check (type in ('missed_call','no_response','reminder','review','payment')),
  scheduled_for   timestamptz not null,
  sent_at         timestamptz,
  status          text default 'pending' check (status in ('pending','sent','cancelled')),
  message         text,
  created_at      timestamptz default now()
);

create index if not exists idx_followups_scheduled on followups(scheduled_for) where status = 'pending';

-- ─── Review Requests ─────────────────────────────────────────
create table if not exists reviews (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  booking_id      uuid references bookings(id) on delete set null,
  lead_id         uuid references leads(id) on delete set null,
  token           uuid default uuid_generate_v4(),
  rating          int check (rating between 1 and 5),
  feedback        text,
  platform        text default 'internal',
  submitted_at    timestamptz,
  created_at      timestamptz default now()
);

-- ─── Availability Slots ───────────────────────────────────────
create table if not exists availability_blocks (
  id              uuid primary key default uuid_generate_v4(),
  business_id     uuid references businesses(id) on delete cascade,
  date            date not null,
  start_time      time not null,
  end_time        time not null,
  type            text default 'blocked' check (type in ('blocked','available_override')),
  reason          text,
  created_at      timestamptz default now()
);

-- ─── Row Level Security ───────────────────────────────────────
-- Enable RLS on all tables
alter table businesses enable row level security;
alter table users enable row level security;
alter table leads enable row level security;
alter table calls enable row level security;
alter table bookings enable row level security;
alter table messages enable row level security;
alter table conversations enable row level security;
alter table followups enable row level security;
alter table reviews enable row level security;
alter table availability_blocks enable row level security;

-- Service role bypasses RLS (backend uses service role key)
-- Frontend (anon key) will only see its own business data via policies

-- ─── Updated At Trigger ───────────────────────────────────────
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger businesses_updated_at before update on businesses
  for each row execute function update_updated_at();
create trigger leads_updated_at before update on leads
  for each row execute function update_updated_at();
create trigger bookings_updated_at before update on bookings
  for each row execute function update_updated_at();
create trigger conversations_updated_at before update on conversations
  for each row execute function update_updated_at();
