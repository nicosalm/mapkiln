# HANDOFF

Where the last session (2026-12-18 to 19, the CLAUDE.md conformance pass) left off. Read with [AUDIT_2026-12.md](AUDIT_2026-12.md), which lists every item found and what shipped. Delete this file once its work is taken up.

## State

- Everything is committed on `dev`. The preview runs `2e78db2` (both Workers, every migration applied on the hosted database). The commits after it carry only web changes: deploy them with the web Worker alone (recipe in memory, `preview-deploy-recipe`): `git archive HEAD` into a scratch copy, `CLOUDFLARE_ENV=preview pnpm build`, `pnpm exec wrangler deploy` in `apps/web`, then `git push origin dev`. A dry run of `supabase db push` first should say the hosted database is up to date.
- The admin session's leftover scratch test and `year.png` were moved out of the tree to the session's scratchpad (`admin-leftovers`); the push hook runs every test in the working tree, so an untracked scratch test blocks a push.

## Asked for and not yet built

1. **The grid's third mode.** Nico asked for dots back beside the grid and nothing, the grid button cycling the three on each press. Today `Editor.gridShown` is a boolean (`editor.svelte.ts`, `toggleGrid`, `readGridShown`/`saveGridShown`), drawn by `setGrid` in `packages/render-pixi/src/index.ts` and in `map-canvas.svelte`. Dots existed in an early milestone: look in `git show 724a1e2` and `d3b347b` for how they were drawn. Make it a mode (`'none' | 'grid' | 'dots'`), keep the key (`SHORTCUTS.grid`) cycling the same way, and give the button a label and icon per mode.
2. **Deleting a batch of codes** from Admin, Codes: an admin action written to `admin_audit_log` before it runs (`audited()` in `lib/server/admin/audit.ts`), a `private`/`admin_*` SQL function granted to `service_role` only, with a pgTAP test. Decide with Nico whether codes already redeemed stay as history or the batch is only deletable while none is.
3. **Supporter by a link.** A batch of one code already gives a single person a link (`/redeem/<code>`). Still to build: a **multi-use code**, one link (for Nico's own site) that any number of accounts redeem until a count set when it is made runs out, each redemption ticking it down. Needs a migration (a code's `uses_left` or `max_uses`, the redeem function taking one at a time under a row lock), the batch form's field for it, the Codes page showing what is left, and pgTAP tests. Run `pnpm gen:types` after the migration.

## Open from the audit

E1 (split `Editor`, the drag kinds as a table), E2 (lift `FOCUS_RING`, `TAG`, `DISPLAY_TITLE`, label gaps into `surfaces.ts`), E4 (one changed-region tracker in the engine), E6 to E9. And `supabase/later/drop_replaced_columns.sql`: move it into `supabase/migrations` under a new timestamp once the preview has run on the new Worker without trouble.

## Rules met this session that are not obvious from CLAUDE.md

- No interpunct-separated facts: separate lines or one sentence (memory `no-interpunct-separated-items`).
- No narrating lines or casual paraphrases in UI copy; reasons and options by their standard names (memory `standard-terms-not-narrated-copy`).
- An ellipsis is three periods; `ellipsis.test.ts` fails on the character.
