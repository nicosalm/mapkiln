# PROGRESS

Where the project stands. Updated at each milestone (see [PLAN.md](PLAN.md) §8 for milestone definitions).

## Current

**Milestone:** M1 (document & engine foundation) done. Next: M2 (terrain)
**Last updated:** 2026-11-23 (M1 closed)

## Milestones

| Milestone                           | Status                    | Notes                                                                 |
| ----------------------------------- | ------------------------- | --------------------------------------------------------------------- |
| Planning                            | Done                      | PLAN, DATA_MODEL, DEFERRED, DESIGN_REVIEW, CLAUDE.md                  |
| Scaffold                            | Done                      | See below                                                             |
| M0: Ink coastline spike             | Done (checkpoint pending) | 60 fps measured; usability checkpoint with 3–5 users is the last step |
| M1: Document & engine foundation    | Done (closed 2026-11-23)  | See below, including the close-out                                    |
| M2: Terrain                         | Not started               |                                                                       |
| M3: Civilization & politics         | Not started               |                                                                       |
| M4: Labels & overrides              | Not started               |                                                                       |
| M5: Accounts, cloud & collaboration | Not started               |                                                                       |
| M6: Maps, export & polish → R1      | Not started               |                                                                       |
| M7: Depth (R1.1)                    | Not started               |                                                                       |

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
- **Generalization:** islets under 0.25 mm² and lakes under 1 mm² are dropped, so there are no specks or blots.
- **Speed:** a full re-derive of a large continent is ~75 ms warm (fold < 1, coast ~57, water lines ~19) in the worker.
- **Tests:** 50 unit/property/browser tests + 3 end-to-end tests (draw → undo → redo on the production build, keyboard tools, theme).

## Remaining for M0

1. **Usability checkpoint** with 3–5 target users (TTRPG players/GMs). Still pending; can run any time, since the core drawing loop is stable.

## M1 (done 2026-11-23)

**Document (`packages/doc`):** Yjs world schema (DATA_MODEL §4), binary geometry codec (int32 units, delta + varint, versioned), Zod validation with quarantine of bad records, typed commands (`paintStroke`) with per-user undo, migration runner, `.world` file format (zip of header + Yjs state).

**Engine caches:** fold checkpoints by op-id prefix; world-anchored tiles for the coast field and the water lining, each fingerprinted and recomputed only when its neighborhood changes. Property tests prove cached output equals a fresh computation. Faster enclosure check (only pockets the new stroke touches).

**App:** world selector at `/` (new, import, rename, export backup, delete with confirmation), editor at `/w/[id]` backed by the document in IndexedDB, undo via Yjs, **exact previews**: while drawing, the worker computes the real coastline with the stroke included (only the tiles it touches) and shows exactly the land that will appear, matching the committed result; an instant lighter brush trail covers the ~50–150 ms until each exact update arrives, storage-persistence request and a one-time note that worlds live in this browser. Saves are tracked exactly (a quiet "Saved in this browser" status, "Saving…" only if a write is slow) with a leave-page guard while a write is pending, so a fast reload can't lose the last stroke.

**Fixtures and goldens:** `@map/engine/fixtures` (archipelago, heavy continent), scene golden test, on-demand timing test (`pnpm --filter @map/engine perf`).

**Timings (warm, in the worker):**

| World                 | Cold open | Add one stroke |
| --------------------- | --------- | -------------- |
| Typical (~30 strokes) | ~0.3 s    | ~55 ms         |
| Heavy (400 strokes)   | ~2.5 s    | ~230 ms        |
| Heavy (1,000 strokes) | ~7 s      | ~390 ms        |

(Superseded by the close-out timings below.)

## M1 close-out (2026-11-23)

**Exit criteria, checked:**

- **Reload restores exactly** and **editing one bay recomputes only that region** (tile caches; property tests prove cached = fresh).
- **Visual regression in three browsers:** the scene goldens run in Chromium, Firefox and WebKit (`pnpm --filter @map/engine test:browsers`, in CI) and match bit for bit. To make that hold, derive code no longer uses `Math.hypot`, and fixtures use `cosSin` from `@map/shared` (only `+ − × ÷`, identical in every engine) instead of `Math.sin/cos`.
- **60 fps while magnifying (M0 exit):** mean 60 fps, p95 frame 16.8 ms, on the 1,000-stroke heavy continent (Apple M1 Pro, Metal). On demand: `PERF=1 pnpm --filter web test:e2e magnify`.

**Shipped in the close-out:**

- **Stored fold:** the engine worker keeps each world's paint fold in IndexedDB (saved 2 s after edits pause, and on close), so reopening replays only strokes added since. A fold golden test forces a `FOLD_SNAPSHOT_VERSION` bump whenever fold output changes, so old snapshots can never be restored by new code.
- **Brushes paint what they show.** Each stroke's precision (its corridor) is now 0.3× the brush width, capped at 24 px, instead of a fixed 24 px; small brushes used to keep ~50% of the stroke and spill more than they painted. Brushes also never go thinner than the coast field can hold at the current zoom (1.6 grid cells, ~1.3 mm on paper): the toolbar shows the size that actually paints, and the smaller-brush button says why it stops. A fidelity test checks every allowed size keeps ≥ 75% of the stroke with ≤ 25% spill (today: 78–91% kept, ≤ 22% spill).
- **Backup nudges (D36):** each world card says "No backup yet", "Backed up …" or "Changed since backup …".
- **Measuring:** one set of round distances (10, 50, 100, 500 km…, each dividing the next) drives the grid, the scale bar and the measure readout. The optional grid (`⌘'` or the grid button: off → dots → lines) adapts continuously: finer levels fade in as you zoom, coarser lines stay solid, nothing jumps. The scale bar is one solid grid square long, in segments of the finer level. The **Measure** tool (`M`) drags a ticked line with a distance label; Shift keeps it horizontal, vertical or diagonal; Escape clears it. The grid and measurements are editor aids, never in the scene or exports.
- **CI/CD:** the `wrangler types` check no longer fails in CI (the generated file is no longer committed; it is regenerated before check and build). A deploy job publishes `dev` to preview and `main` to production through GitHub Environments.
- **Up to date:** Node 26 LTS, pnpm 12.23, SvelteKit 3.4 with Cloudflare adapter 9 (builds through the Cloudflare Vite plugin; Pages support is gone), tailwind-variants 4, every other dependency at its latest version. TypeScript stays on 6 until svelte-check and SvelteKit support 7.
- **Leaner packages:** package entry points export only what other packages use; dead code (`paintDelta`, `fbm3`, `hash3`) is gone.

**Deferred during the close-out** (see DEFERRED): Sentry (until testers use the preview), the seeded continent generator (with starter worlds and the pack system), tile-local folding (first opens only), contours per tile, detail finer than the map's scale.

**Timings (warm, Node 26):**

| World                 | First open | Reopen (stored fold) | Add one stroke |
| --------------------- | ---------- | -------------------- | -------------- |
| Typical (~30 strokes) | ~0.3 s     | ≤ 0.3 s              | ~55 ms         |
| Heavy (400 strokes)   | ~1.8 s     | ~0.5 s               | ~135 ms        |
| Heavy (1,000 strokes) | ~5.3 s     | ~0.5 s               | ~120 ms        |

**Tests:** 126 unit/property/browser tests, scene goldens in 3 browsers, 6 end-to-end tests, plus on-demand timing runs (`pnpm --filter @map/engine perf`, the magnify run above).

## Next up: M2 (terrain)

Pack system skeleton, relief layer (mountains/hills with hierarchical glyph scatter), cover layer (forests, deserts), naming by pointing (landmass, sea, lake, range, forest) with the outline panel, rivers (corridor routing, anchors, tributaries, carved heightfield), snap previews.

## Known notes

- `runed` 0.35 (pinned by bits-ui 2.22) declares a peer on SvelteKit 2; we're on SvelteKit 3. It works; newer runed supports 3, so this clears when bits-ui updates.
- TypeScript 7 is out, but svelte-check and SvelteKit only accept TypeScript 6 so far.
- Deploying needs a `CLOUDFLARE_API_TOKEN` secret in the `preview` and `production` GitHub Environments (and optionally a `CLOUDFLARE_ACCOUNT_ID` variable).
- Node 26: `fnm use` picks it up from `.node-version`.
- Local dev: `pnpm dev` (port 5173 by default). The engine runs in a Web Worker, so the editor route has SSR disabled.
- Running `pnpm --filter web test:e2e` builds into `.svelte-kit`, which disturbs a running dev server: restart `pnpm dev` afterwards.
