# HANDOFF

Where the session of 2026-12-19 left off. Read with [AUDIT_2026-12.md](AUDIT_2026-12.md). Delete this file once its work is taken up.

## State

- Everything is committed on `dev` and pushed; the preview runs it, the migration `20261219010000_multi_use_codes.sql` applied on the hosted database.
- The site's pages were redesigned (PLAN D131): bands, compact, a step-over-the-working-pages head size, the landing page in four bands, framed and numbered contents on the policies, Help's tiles, the legend footer. `/changelog` and `/discord` are redirects (`lib/server/redirect.ts`).

## To build next

1. **Supporter's checkout** (PLAN D87, now R1 scope): a recurring Stripe Checkout, the customer portal, renewals and the webhook writing the entitlement. Pricing shows a red note where its button goes; the founder checkout's webhook and signature check, removed 2026-12-18, are in git history to start from.
2. Recordings and renders the red notes ask for on the landing page (the collaboration recording, a world of Nico's in place of the test archipelago).

## Open from the audit

E1 (split `Editor`, the drag kinds as a table), E2 (lift `FOCUS_RING`, `TAG`, `DISPLAY_TITLE`, label gaps into `surfaces.ts`), E4 (one changed-region tracker in the engine), E6 to E9. And `supabase/later/drop_replaced_columns.sql` (now also `promo_codes.redeemed_by` and `redeemed_at`): move it into `supabase/migrations` under a new timestamp once the preview has run on the new Worker without trouble.

## Rules met that are not obvious from CLAUDE.md

- No interpunct-separated facts: separate lines or one sentence (memory `no-interpunct-separated-items`).
- No narrating lines or casual paraphrases in UI copy; reasons and options by their standard names (memory `standard-terms-not-narrated-copy`).
- An ellipsis is three periods; `ellipsis.test.ts` fails on the character.
- `+page.server.ts` may export only what SvelteKit knows (`load`, `actions`, ...): a helper goes in `lib/server`.
- The site never says Supporter is not on sale (Nico, 2026-12-19).
