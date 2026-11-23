# PROGRESS

Where the project stands. Updated at each milestone (see [PLAN.md](PLAN.md) §8 for milestone definitions).

## Current

**Milestone:** M0 (Ink coastline spike), in progress
**Last updated:** 2026-11-23

## Milestones

| Milestone                           | Status      | Notes                                                |
| ----------------------------------- | ----------- | ---------------------------------------------------- |
| Planning                            | Done        | PLAN, DATA_MODEL, DEFERRED, DESIGN_REVIEW, CLAUDE.md |
| Scaffold                            | Done        | See below                                            |
| M0: Ink coastline spike             | In progress |                                                      |
| M1: Document & engine foundation    | Not started |                                                      |
| M2: Terrain                         | Not started |                                                      |
| M3: Civilization & politics         | Not started |                                                      |
| M4: Labels & overrides              | Not started |                                                      |
| M5: Accounts, cloud & collaboration | Not started |                                                      |
| M6: Maps, export & polish → R1      | Not started |                                                      |
| M7: Depth (R1.1)                    | Not started |                                                      |

## Scaffold (done 2026-11-23)

- pnpm workspace + Turborepo, TypeScript 6 base config, Biome 2.6 (with Svelte template support and Tailwind directives), Husky hooks (Biome on staged files; check + test before push).
- `packages/shared`: integer-only hashing with property tests (determinism, range, distribution).
- `apps/web`: SvelteKit 3 + Svelte 5, Tailwind v4, shadcn-svelte (button, tooltip, dropdown-menu, separator, sonner), Cloudflare adapter, Vitest (node + browser projects), Playwright.
- Two-tier CSS tokens with **light and dark** themes (system / light / dark menu via mode-watcher), canvas token bridge with browser tests.
- Themed toasts through a single `notify` module, with browser tests.
- GitHub Actions CI: Biome, typecheck, unit/browser tests, build, e2e. Deploy jobs come once Cloudflare/Supabase accounts are connected.

## Next up (M0)

1. `packages/engine`: seeded 3D noise, coastline displacement.
2. `packages/scene` + `packages/render-pixi`: scene list and Pixi backend.
3. Land brush/eraser, magnification, echo lines (Clipper2 offsets).
4. Compare against `docs/reference/own-ink-map.jpeg`.

## Known notes

- `runed` (a bits-ui/mode-watcher dependency) declares a peer on SvelteKit 2; we're on SvelteKit 3. It works; watch for an update.
