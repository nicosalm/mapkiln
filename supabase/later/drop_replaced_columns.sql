-- The columns the Supporter tier, the identicons and codes of many uses replaced (20261218010000,
-- 20261218050000, 20261219010000), dropped apart from them so the data stays until the app that
-- reads it is gone (docs/development.md, Change the database). Move this into
-- supabase/migrations under a new timestamp once the Worker built on those migrations is live on
-- the hosted project. `if exists`, as the local stack dropped them with the first runs of those
-- migrations.
drop index if exists public.entitlements_payment_ref_idx;
alter table public.entitlements drop column if exists payment_ref, drop column if exists product;
alter table public.profiles
  drop column if exists avatar_url,
  drop column if exists avatar_hidden,
  drop column if exists avatar_source;
drop index if exists public.promo_codes_redeemed_by_idx;
alter table public.promo_codes drop column if exists redeemed_by, drop column if exists redeemed_at;
