-- The admin area's lists before they came a page at a time (20261204230000_admin_pages.sql). The
-- app has read the paged ones since 2026-12-03, and nothing calls these.
drop function if exists public.admin_find_accounts(text, integer);
drop function if exists public.admin_reports();
drop function if exists public.admin_takedowns();
