-- Idempotent migration for 10-step funnel telemetry events (public schema).
-- Written by POST /api/analytics/event via service role; owner can read directly via RLS.

create table if not exists public."funnelEvents" (
  "id" uuid primary key default gen_random_uuid(),
  "event" text not null,
  "userId" text,
  "sessionId" text,
  "niche" text,
  "city" text,
  "source" text,
  "offerId" text,
  "metadata" jsonb,
  "createdAt" timestamptz not null default now()
);

alter table public."funnelEvents" enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'funnelEvents' and policyname = 'owner_read'
  ) then
    create policy owner_read on public."funnelEvents" for select to authenticated
      using ((select auth.jwt()) ->> 'email' = 'memberebma@gmail.com');
  end if;
end $$;

create index if not exists funnel_events_event_created_at on public."funnelEvents" ("event", "createdAt");
create index if not exists funnel_events_source on public."funnelEvents" ("source");
create index if not exists funnel_events_niche on public."funnelEvents" ("niche");
