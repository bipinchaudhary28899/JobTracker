-- The celebration that plays once when someone gets Premium (website and app): when it was last shown.
-- Shown again only if Premium is granted again later (plan_updated_at moves past it).
alter table users add column premium_welcomed_at timestamptz;
