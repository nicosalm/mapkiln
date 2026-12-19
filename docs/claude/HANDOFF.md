# HANDOFF

Where the session of 2026-12-19 left off. Read with [AUDIT_2026-12.md](AUDIT_2026-12.md). Delete this file once its work is taken up.

## State

- Everything is committed on `dev`. The preview runs `2e78db2`. What came after it carries web changes and one migration, `20261219010000_multi_use_codes.sql` (codes for many accounts, deleting a batch). Deploy (recipe in memory, `preview-deploy-recipe`): a dry run of `supabase db push`, then the push itself, then the web Worker from a `git archive HEAD` copy (`CLOUDFLARE_ENV=preview pnpm build`, `pnpm exec wrangler deploy` in `apps/web`), then `git push origin dev`. Between the push and the deploy the old Worker's Codes page fails, since `admin_batch_codes` and `admin_make_codes` changed shape.

## Open from the audit

E1 (split `Editor`, the drag kinds as a table), E2 (lift `FOCUS_RING`, `TAG`, `DISPLAY_TITLE`, label gaps into `surfaces.ts`), E4 (one changed-region tracker in the engine), E6 to E9. And `supabase/later/drop_replaced_columns.sql`, which now also drops `promo_codes.redeemed_by` and `redeemed_at`: move it into `supabase/migrations` under a new timestamp once the preview has run on the new Worker without trouble.

## Rules met that are not obvious from CLAUDE.md

- No interpunct-separated facts: separate lines or one sentence (memory `no-interpunct-separated-items`).
- No narrating lines or casual paraphrases in UI copy; reasons and options by their standard names (memory `standard-terms-not-narrated-copy`).
- An ellipsis is three periods; `ellipsis.test.ts` fails on the character.
- `+page.server.ts` may export only what SvelteKit knows (`load`, `actions`, ...): a helper goes in `lib/server`.
