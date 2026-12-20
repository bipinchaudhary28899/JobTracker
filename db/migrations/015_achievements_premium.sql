-- Achievement badges are a Premium feature. Adds the 'achievements' key (src/lib/features.ts) to the
-- premium list. Like every premium feature it is only locked while payments_enabled is on; until then
-- everyone has it. An admin can take it off the list again on the admin page.

update app_settings
set premium_features = array_append(premium_features, 'achievements'), updated_at = now()
where not ('achievements' = any(premium_features));
