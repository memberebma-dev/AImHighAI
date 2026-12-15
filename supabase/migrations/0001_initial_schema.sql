-- Idempotent initial schema for AImHighAI (public schema).
-- Creates all 11 application tables managed by shared/dbAdapter.ts plus the
-- public lead-magnet "optins" table. Designed to compose cleanly when
-- 0001 -> 0002 -> 0003 -> 0004 -> 0005 are run sequentially on an empty
-- Supabase public schema (0002 adds defaults, RLS policies, update triggers,
-- and indexes for the 11 core tables; 0003-0005 add incremental columns).

create table if not exists public."leads" (
  "id" text primary key,
  "userId" text,
  "companyName" text not null default '',
  "website" text default '',
  "contactEmail" text default '',
  "contactName" text default '',
  "phone" text default '',
  "source" text default '',
  "dataSource" text default 'manual',
  "referralCode" text default '',
  "niche" text default '',
  "location" text default '',
  "leadScore" double precision,
  "intentUrl" text,
  "intentContext" text,
  "intentScore" double precision,
  "status" text not null default 'new',
  "consentObtained" integer not null default 0,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."leadScores" (
  "id" text primary key,
  "userId" text,
  "leadId" text not null,
  "conversionLikelihood" double precision not null default 0,
  "potentialServicesValue" double precision not null default 0,
  "overallScore" double precision not null default 0,
  "issuesJson" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."generatedAssets" (
  "id" text primary key,
  "userId" text,
  "leadId" text not null,
  "type" text not null,
  "content" text,
  "hostedUrl" text,
  "generatedAt" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."outreachSequences" (
  "id" text primary key,
  "userId" text,
  "leadId" text not null,
  "step" integer not null default 1,
  "status" text not null default 'pending',
  "emailSentAt" text,
  "replyText" text,
  "lastSentAt" text,
  "lastEmailBody" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."outreachAnalytics" (
  "id" text primary key,
  "userId" text,
  "sequenceId" text default '',
  "leadId" text not null,
  "step" integer default 1,
  "eventType" text not null,
  "metadata" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."invoices" (
  "id" text primary key,
  "userId" text,
  "leadId" text default '',
  "stripeInvoiceId" text,
  "amount" double precision not null default 0,
  "status" text not null default 'draft',
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."invoiceReminders" (
  "id" text primary key,
  "userId" text,
  "invoiceId" text not null,
  "reminderType" text not null default 'initial',
  "status" text not null default 'pending',
  "escalationLevel" integer not null default 1,
  "sentAt" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."agentRuns" (
  "id" text primary key,
  "userId" text,
  "agentName" text not null,
  "leadId" text,
  "status" text not null default 'pending',
  "logsText" text default '',
  "progressPercent" integer not null default 0,
  "startedAt" text,
  "finishedAt" text,
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."affiliates" (
  "id" text primary key,
  "name" text not null,
  "email" text not null,
  "referralCode" text not null unique,
  "commissionRate" double precision not null default 20,
  "totalReferrals" integer not null default 0,
  "totalEarned" double precision not null default 0,
  "status" text not null default 'active',
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."affiliateReferrals" (
  "id" text primary key,
  "affiliateId" text not null,
  "leadId" text,
  "invoiceId" text,
  "commissionAmount" double precision not null default 0,
  "status" text not null default 'pending',
  "createdAt" text,
  "updatedAt" text
);

create table if not exists public."subscribers" (
  "id" text primary key,
  "userId" text default '',
  "email" text default '',
  "stripeCustomerId" text default '',
  "stripeSubscriptionId" text default '',
  "status" text not null default 'active',
  "createdAt" text,
  "updatedAt" text
);

-- Public lead-magnet opt-ins (written by backend/routes/optin.ts via service role).
-- Not included in 0002's table loop, so defaults, RLS, and indexes live here.
create table if not exists public."optins" (
  "id" text primary key default gen_random_uuid()::text,
  "email" text not null,
  "name" text,
  "business" text,
  "city" text,
  "phone" text,
  "magnet" text not null,
  "consent" boolean not null default true,
  "consentText" text,
  "source" text,
  "utm" jsonb,
  "details" jsonb,
  "createdAt" text default to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
);

alter table public."optins" enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'optins' and policyname = 'owner_read'
  ) then
    create policy owner_read on public."optins" for select to authenticated
      using ((select auth.jwt()) ->> 'email' = 'memberebma@gmail.com');
  end if;
end $$;

create index if not exists optins_email on public."optins" ("email");
create index if not exists optins_magnet on public."optins" ("magnet");
