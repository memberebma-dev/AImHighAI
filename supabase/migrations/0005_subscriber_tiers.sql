-- Subscriber tier tracking for paid plan entitlements on /dashboard.
alter table "subscribers" add column if not exists "offerId" text;
create index if not exists subscribers_user_status on "subscribers" ("userId", "status");
create index if not exists subscribers_email on "subscribers" ("email");
