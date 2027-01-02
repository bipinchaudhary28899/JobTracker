-- The celebration that plays when a badge is earned or levels up (website and app): the number of the highest
-- level already shown, per badge ({"applications": 300}). Null until the first visit, which saves the badges
-- someone already has without playing them.
alter table users add column badges_celebrated jsonb;
