# PROGRESS

Where the project stands. Updated at each milestone (see [PLAN.md](PLAN.md) §8 for milestone definitions).

## Current

**Milestone:** M0 (Ink coastline spike), done except the usability checkpoint
**Last updated:** 2026-11-23

## Milestones

| Milestone                           | Status                    | Notes                                                |
| ----------------------------------- | ------------------------- | ---------------------------------------------------- |
| Planning                            | Done                      | PLAN, DATA_MODEL, DEFERRED, DESIGN_REVIEW, CLAUDE.md |
| Scaffold                            | Done                      | See below                                            |
| M0: Ink coastline spike             | Done (checkpoint pending) | Usability checkpoint with 3–5 users is the last step |
| M1: Document & engine foundation    | Not started               | Engine worker already in place                       |
| M2: Terrain                         | Not started               |                                                      |
| M3: Civilization & politics         | Not started               |                                                      |
| M4: Labels & overrides              | Not started               |                                                      |
| M5: Accounts, cloud & collaboration | Not started               |                                                      |
| M6: Maps, export & polish → R1      | Not started               |                                                      |
| M7: Depth (R1.1)                    | Not started               |                                                      |

## Scaffold (done 2026-11-23)

- pnpm workspace + Turborepo, TypeScript 6, Biome 2.6 (Svelte templates, Tailwind directives), Husky hooks, GitHub Actions CI (runs on `dev` and `main`).
- `apps/web`: SvelteKit 3 + Svelte 5, Tailwind v4, shadcn-svelte, Cloudflare adapter, Vitest (node + browser), Playwright.
- Two-tier CSS tokens with **light and dark** themes, canvas token bridge, themed toasts via `notify`.
- Product name and domain in one constant: `SITE` in `@map/shared` (MapKiln, mapkiln.com).

## M0 so far

**Engine (`packages/engine`, pure, runs in a Web Worker):**

- Paint folding with Clipper2 (provenance in Z), **enclosure rule** (multi-stroke outlines fill; later water carves lakes), live **paint delta** for previews.
- **Coastline as a sea-level contour** (after mapgen4): world-anchored grid, exact signed distance field, corridor-scaled domain-warped noise on a fixed octave ladder, marching squares. Emergent islets and inlets.
- **Ink echo lines**: offsets in paper millimeters, merged between islands, smoothed and wobbled.
- Brush strokes via perfect-freehand; held-still pointers no longer cause spikes.
- `@map/shared`: integer-hash + permutation-table 3D noise (deterministic across browsers).

**Rendering:** backend-agnostic scene list (`@map/scene`) drawn by Pixi (`@map/render-pixi`) and SVG (`@map/export-svg`).

**Editor (`apps/web`):** borderless paper canvas with an invisible world edge, land and water brushes, pan (H / Space / middle button), wheel and pinch zoom, brush size `[` `]`, undo/redo, scale bar, zoom controls, tooltips with shortcuts, both themes for UI and map.

**Tests:** 49 passing (property tests for determinism, locality, winding, enclosure, view math, scale bar; browser tests for tokens and toasts; out-of-order engine results).

## Style pass (2026-11-23)

Goal: sleek, professional cartography, not a copy of any one reference.

- **Hierarchy:** crisp 0.34 mm coast in solid ink. Four water-lining lines in softer ink (0.85 → 4.5 mm out, 0.18 → 0.10 mm wide), barely wobbled.
- **Tone:** land in paper over a faint cool sea tone (inverted in dark mode). Land fills cut out lakes properly in Pixi and SVG.
- **Coast character:** rugged mid-scale bays and headlands, with fine detail starting at 2 mm on paper so lines stay clean.
- **Generalization:** islands and lakes under 0.25 mm² are dropped, so there are no specks.
- **Speed:** a full re-derive of a large continent is ~75 ms warm (fold < 1, coast ~57, water lines ~19) in the worker.
- **Tests:** 50 unit/property/browser tests + 3 end-to-end tests (draw → undo → redo on the production build, keyboard tools, theme).

## Remaining for M0

1. **Usability checkpoint** with 3–5 target users (TTRPG players/GMs). Findings feed M1.

## Next up: M1 (document & engine foundation)

Yjs document schema and command layer, IndexedDB persistence with the guest world list, tile-local recompute, `.world` export/import, fixture corpus with the heavy continent.

## Known notes

- `runed` (a bits-ui/mode-watcher dependency) declares a peer on SvelteKit 2; we're on SvelteKit 3. It works; watch for an update.
- Local dev: `pnpm dev` (port 5173 by default). The engine runs in a Web Worker, so the editor route has SSR disabled.
- Running `pnpm --filter web test:e2e` builds into `.svelte-kit`, which disturbs a running dev server: restart `pnpm dev` afterwards.
