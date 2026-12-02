# PROGRESS

Where the project stands. Updated at each milestone (see [PLAN.md](PLAN.md) §8 for milestone definitions).

## Current

**Milestone:** M5 (accounts, cloud and collaboration) is under way: accounts and cloud worlds in Postgres with their access rules, each world's live room, signing in, cloud worlds end to end with claiming, sharing, and email ("M5 so far"). M4 (labels and overrides) is done and closed ("M4 close-out"): the type is picked; settlements and sites have their labels, and rivers and roads theirs, roads named by pointing; a world chooses the typeface its names are set in; and areas have their names, set across them, the largest first (see "Labels: the type, and the names of settlements" through "Areas' names" below); its code so far is reviewed ("M4 review"), and the edges of relief and cover are natural ones, which the outline of what is selected follows ("Edges of relief and cover"); the names of small ranges, forests and roads are set smaller and run on past their ends, and a range's or a forest's name is laid out in its area as painted ("Small names"); and the largest names leave every settlement's name a place ("A village's name beside a realm's"); a name is found by typing part of it ("Finding a name"); and names are hidden, sized and put by hand, with a bar over the selected name ("Overrides"); and peaks are taken off the map, moved, sized and made volcanoes by hand, with the Peak tool ("Peak patches"), a peak grown into a lone mountain ("Lone mountains"); and the exit check's first pass found three things: a name with no room now shows faded where it would be put by hand, and lines and realm borders under names are left to the halo ("Exit check, first pass"). M3 (civilization and politics) is done and closed: named areas, realms, settlements, and roads with their bridges, then a review for correctness bugs (see "Areas" through "M3 close-out"). M0's and M2's usability checkpoint, which M3's tools join, is what is left of them
**Last updated:** 2026-12-01 (M5 begun, with the schema for accounts and cloud worlds and each world's live room; before it the site drawn for R1's scope: the landing, About, pricing, gallery and worlds pages in the map's own face, a new header, red notes for what is still to come; before it the landing page reworked with diagrams of the engine's rules, a palette from the map's paper and sea, the site drawn on a map sheet, and an 88 by 31 badge; before it the About page and the landing page, first passes; before it the site's footer, the wordmark's answer to the pointer and the mascot, after TigerBeetle's site; before them, M4's close-out, with the exit check's second pass in the running app; before it the exit check's first pass, with names with no room; before it lone mountains and the volcano's blown top; before them peak patches, with volcanoes and the Peak tool, before them overrides, with the top bar and its keys, finding a name, a village's name beside a realm's, small names, the edges of relief and cover, M4's review, areas' names, typefaces, rivers' and roads' names, and M4's type and settlements' names: see below)

## Milestones

| Milestone                           | Status                   | Notes                                                                  |
| ----------------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| Planning                            | Done                     | PLAN, DATA_MODEL, DEFERRED, DESIGN_REVIEW, CLAUDE.md                   |
| Scaffold                            | Done                     | See below                                                              |
| M0: Ink coastline spike             | Done                     | 60 fps measured; friends test it in place of a checkpoint (PLAN §8)    |
| M1: Document & engine foundation    | Done (closed 2026-11-23) | See below, including the close-out                                     |
| M2: Terrain                         | Done                     | See "M2 so far" through "M2 close-out" below                           |
| M3: Civilization & politics         | Done (closed 2026-11-27) | See "Areas" through "M3 close-out" below                               |
| M4: Labels & overrides              | Done (closed 2026-11-30) | See "Labels: the type, and the names of settlements" to "M4 close-out" |
| M5: Accounts, cloud & collaboration | Done (closed 2026-12-02) | See "M5 so far" through "M5 close-out" below                           |
| M6: Maps, export & polish           | Not started              | Its community and launch work moved to M6b (2026-11-28)                |
| M6b: Community & launch → R1        | Not started              | The gallery, pricing, codes, marks, policies, pages, launch (D86–D101) |
| M7: Depth (R1.1)                    | Not started              |                                                                        |

## Scaffold (done 2026-11-23)

- pnpm workspace + Turborepo, TypeScript 6, Biome 2.6 (Svelte templates, Tailwind directives), Husky hooks, GitHub Actions CI (runs on `dev` and `main`).
- `apps/web`: SvelteKit 3 + Svelte 5, Tailwind v4, shadcn-svelte, Cloudflare adapter, Vitest (node + browser), Playwright.
- Two-tier CSS tokens with **light and dark** themes, canvas token bridge, themed toasts via `notify`.
- Product name, tagline and domain in one constant: `SITE` in `@map/shared` (MapKiln, "Forge Your World.", mapkiln.com). The name titles every page; the tagline (2026-11-27) stands beside it in the worlds page's header and is every page's description.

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

1. Friends try it in place of a formal checkpoint (PLAN §8, the owner's call, 2026-11-28).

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
- **Measuring:** one set of round distances (10, 50, 100, 500 km…, each dividing the next) drives the grid, the scale bar and the measure readout. The optional grid (`⌘'` or the grid button) adapts continuously: finer levels fade in as you zoom, coarser lines stay solid, nothing jumps. The scale bar is one solid grid square long, in segments of the finer level. The **Measure** tool (`M`) drags a ticked line with a distance label; Shift keeps it horizontal, vertical or diagonal; Escape clears it. The grid and measurements are editor aids, never in the scene or exports.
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

## M2 so far (2026-11-23)

**Phase 1:** pack system (fantasy content pack, Ink style, registry), schema v2 with relief and cover paint layers and the first migration, area folds, hierarchical cell-hashed scatter, Relief (`T`) and Cover (`F`) tools with a class options bar.

**One lit surface** (PLAN D55–D60). Two rebuilds in one day. The first replaced a fixed-resolution CPU raster under vector outlines. The second, after the owner's review, removed every ink line for natural things (marsh ticks, coast stroke, water lining) and made peaks grade continuously. What stands:

- **Heightfield after mapgen4.** Painted relief is elevation intent that rises inward from the stroke's edge; classes nest (mountains rise out of hills); peaks blend in by intent squared over rolling ground.
- **Peaks sized one by one.** Each peak is as large as its place calls for: small at a range's edge, growing toward its middle, as large there as the range is wide, with patches of larger and smaller ones. Measured before the change: slopes in the zone where sizes changed were three to four times a peak's own, because whole layouts of peaks were blended; now they are about 1.2 times deep inside. How wide a range is comes from a coarse region-wide field, so tiles agree.
- **Water in the surface.** Tiles carry the signed distance to the shore, exact near the coastline, so the coast is crisp at any zoom with no stroke: a lit bank and a dark line where it meets the water, stronger on shores turned from the light. The sea floor is a coarse depth field over the whole map (shelves and basins); lakes are the same water, paler. The open sea is one quad under the tiles.
- **Cover.** Trees are a grain of lit mounds (sparser for woodland). Classes that share a boundary meet with no gap; only the outer edge wanders.
- **Brushes paint what they show** (PLAN D59). Edges wander by a share of how wide the area is, so thin and middling strokes keep their shape (a 6 mm mountain stroke used to lose up to 1.8 mm from each side). Tests hold every size at every zoom: cover on at least 70% of a stroke, relief raised on at least 55%, nothing outside.
- **Stroke feedback** (PLAN D52). While drawing, the brush's own shape is shown at pointer rate, including the fill once an outline closes; the map changes once, on release, and the shape stays until the result lands. The old highlight of "the area that will change" is gone, and so is a live re-derive under the brush that was tried in between (it lagged and reshaped mid-stroke). One derive runs at a time, the newest state wins, and the worker sends the page only tiles that changed.
- **Editor.** The grid is a single toggle. Wheel and pinch zoom are faster (2.7× the old rate; buttons and keys step by 1.5). Shortcuts always keep their key from the browser, so quick or held `⌘=` zooms the map, never the page (the shortcut library skipped key repeats).
- **Export** draws the same surface with the reference arithmetic: the open sea as one coarse image, tiles of land and coast over it.
- **Removed:** the mark pipeline (area marks, treatments, reeds), water lining (`echo.ts`), draping, the engine's preview functions, vector path items and scene layers, the dot grid.

**Rivers, low ground and world settings** (PLAN D61, D63, D64; a third pass the same day, after the owner's review):

- **Rivers are inferred.** Nobody draws them: wind brings rain, rain gathers downhill, and a river shows wherever enough has gathered. They branch like trees, widen downstream, meander on open ground, keep to the valley floor between peaks, meet exactly at confluences and round into the sea or a lake at their mouths. The ground is carved to them (valleys, banks, gorges through high ground, dry valleys above each source), and forest keeps clear of the banks. Water is drawn from the exact course on screen and in export, so it is crisp at any zoom; a stream too narrow to show as water reads as a fine line.
- **Foothills.** A range's outer belt is low, round peaks that reach full height partway in, and every peak's slopes are hollow, so a range eases into the plain instead of standing on it like a slab.
- **Lowland** replaces marsh: a relief option that lets the ground down into a shallow basin in a quiet tone, running level into any sea or lake beside it. Trees can grow on it. Worlds with marsh are upgraded (schema 3).
- **World settings.** A panel (header button) with 17 sliders in four groups: mountains, weather, rivers, light. The map changes once, when a slider is released; each change is one undo; a changed setting offers Reset. Settings live in the document and come from one registry in the packs.
- **Dark theme.** Lit and shaded faces sit either side of the land tone, and land separates from water.
- **Code review** (15 findings, all fixed, most with a regression test). Among them: cover edges that jumped at tile borders, a paint layer that could be lost when two tabs upgraded a world at once, fold memory that grew with every stroke, wasted work on unchanged derives (~29 ms down to ~3 ms), a cursor that could disagree with the press, the stroke trail when the next stroke starts early, and the stored grid preference.

**Timings** (Apple M1 Pro, Node 26, in Node):

| World                                  | First open | Reopen  | Add one stroke                                                  |
| -------------------------------------- | ---------- | ------- | --------------------------------------------------------------- |
| Archipelago (29 strokes, with terrain) | ~1.8 s     |         | ~3 ms unchanged; ~140 ms for a forest; ~900 ms for a huge range |
| Heavy (400 strokes)                    | ~2.6 s     | ~1.35 s | ~415 ms                                                         |
| Heavy (1,000 strokes)                  | ~7.6 s     | ~1.6 s  | ~430 ms                                                         |

- Rivers cost a stroke on the heavy continent ~105–155 ms (inference ~80–115, carving ~25–40): most of the rise from ~205–245 ms. The rest of such a stroke: fold and clip ~55–60, coast ~90–100, heightfield ~85–110, surface ~15–25.
- The huge range: heightfield ~445 ms, rivers ~180, cover ~200.
- A setting, on the archipelago: light 3 ms, tilt ~230 ms, weather and rivers ~0.5–0.65 s, mountains ~1.4 s (the whole heightfield).
- **60 fps while magnifying** the 1,000-stroke continent with rivers in the shader: mean 59, p95 frame 16.7 ms (M1 Pro, Metal, against the dev server). That run used a 1280 x 720 canvas under the display's frame cap, which hides the cost: see the performance pass for what a frame costs at a laptop's own size.
- Handing a whole scene to the page costs ~8 ms for 17 MB; after the first, only changed tiles cross.
- Over budget, with stage breakdowns and next steps in DEFERRED: strokes on big worlds, large relief edits and settings (100 ms budget), first open of the 1,000-stroke continent (3 s budget).

**Tests:** 305 unit and property tests, 5 GPU agreement tests (tone, cover mound for mound, shore and water, a river and the stream joining it, lift), scene goldens identical in Chromium, Firefox and WebKit, 9 end-to-end tests (among them the relief and cover options, and world settings from the keyboard and by dragging).

**Known gaps:** `engineVersion` is written into every world and nothing reads it yet (M6); a river cannot be placed or named by hand; nothing shows while the map catches up on a setting; streams off one slope can run side by side for a long way; the Measure tool measures on the page, not the ground; recovery from a lost WebGL context is not exercised; hills and mountains share one peak character; detail stops at the heightfield's cells (0.2 mm on paper).

## Performance pass (2026-11-24)

An audit measured the build against PLAN §2 and found the cost in work done over the whole map on every edit and every frame, not in the tiles themselves. Fixed that day, with the output unchanged (scene goldens identical in three browsers):

**Screen**

- **Only what the canvas shows is drawn.** Each tile knows the part of the page it can draw on (`pageBounds`, lifted ground included) and is skipped when that is off the canvas: 21 draw calls at 1600% where there were 794.
- **Nothing is drawn while nothing changes.** The renderer draws on the frame after a change and at no other time. It used to draw every tile 60 times a second at rest.
- **Colors are the look's alone.** A theme or palette change sets uniforms and uploads nothing; it used to upload every texture again (1,113 of them on the heavy world, a 135 ms stall).
- **Triangles follow the ground.** A tile is cut into patches of 8 by 8 cells, each drawn through every corner or through every second, fourth or eighth: as coarsely as keeps the drawn ground within half a device pixel of where every corner would put it, with the edge between two patches as fine as the finer of them (`render-pixi/mesh.ts`). Rough ground keeps every corner and is cut as it always was; level ground and open water go from 8,192 triangles a tile to as few as 128. Tiles still meet corner for corner: an edge on a tile's border is judged by the ground within half a patch on either side, which both tiles hold in their margins. Triangles are chosen for each doubling of the magnification, for the tiles in view: 6.5 million a frame at 100% became 1.9 million.
- **A pixel pays only for what it can show.** The sea floor is read only under water, and the search for a silhouette runs only in tiles whose ground is steep enough to fold.

**Engine** (each kept result is tested against a fresh computation)

- **Cover:** a tile's painted part (edges shaped, classes nested: the costly part) is kept while only the ground under it changes, and the paint near a tile is digested a word at a time where it lies. The stage went from 80 to 6 ms on a typical land stroke, 320 to 20 ms on the heavy world.
- **Rivers:** a course is drawn again only when something its drawing reads has changed (its nodes, what they carry, the ground tiles it comes near), and nodes are kept per ground tile. Inference went from 80-110 to 36-59 ms.
- **Heights:** painted masks and room fields are kept between derives, and tiles with nothing in them are told from the coarse fields without reading their cells. A tile is told from what it was last computed from in blocks of half a tile, which is as far as it reads what is painted, and by the room of a zone only where that room sizes something: a stroke recomputes the tiles it reaches and not every tile around them (12 where it was 30 for a mountain stroke on a typical world, 20 where it was 38 for a land stroke). Levels of relief that cover the same ground around a tile share one distance field and one set of peaks; the scatter that places peaks drops a point too fine for any spacing before working out its own; masks are joined and coarsened only over the rows an outline reaches; the sea's swell is kept by place. The stage went from 118 to 49 ms on a typical mountain stroke and from 52 to 30 ms on a land stroke, 192 to 122 ms and 168 to 112 ms on the heavy world.
- **Carving:** a tile whose ground and nearby courses are the very same as at the last derive is taken as it was, with no sorting of stretches and no digest of those near it. The stage went from 40 to 29 ms on a typical land stroke, 29 to 10 ms on the heavy world.
- **Coast:** the contour skips blocks of one sign.
- **Every stage:** long cache keys are hashed once a derive, not once a tile.

**Opening**

- **A reopened world shows its stored scene at once.** The engine worker stores the derived scene per world in IndexedDB, next to the fold, and shows it when this very build of the app derived it from the same strokes and settings (never in development, where the engine's code changes under a running app). The engine then derives the map again behind it, so a stroke made in the first seconds waits for that.
- **New worlds get a seed of their own** (every world used to share one).

**One stroke, before and after** (Apple M1 Pro, Node 26, medians of five; `pnpm --filter @map/engine perf`)

| World                               | Edit            | Before | After  | After, by stage (ms)                                                        |
| ----------------------------------- | --------------- | ------ | ------ | --------------------------------------------------------------------------- |
| Archipelago (37 strokes, 425 tiles) | Land stroke     | 461 ms | 169 ms | coast 41, areas 17, heights 30, rivers 41, carve 25, cover 5, surface 8     |
|                                     | Mountain stroke | 420 ms | 125 ms | areas 9, heights 49, rivers 32, carve 22, cover 5, surface 8                |
|                                     | Forest stroke   | 64 ms  | 31 ms  | areas 7, cover 20, surface 4                                                |
| Heavy with terrain (1,048 strokes)  | Land stroke     | 776 ms | 428 ms | coast 111, areas 116, heights 112, rivers 37, carve 9, cover 16, surface 21 |
|                                     | Mountain stroke | 776 ms | 304 ms | areas 60, heights 122, rivers 59, carve 16, cover 19, surface 26            |
|                                     | Forest stroke   | 245 ms | 107 ms | areas 61, cover 27, surface 17                                              |

In the browser (dev build) a land stroke on the archipelago takes 284 ms from release to shown.

**Opening** (in the browser, production build, M1 Pro)

| World              | First open | Reopen, before | Reopen, after | First stroke right after reopening |
| ------------------ | ---------- | -------------- | ------------- | ---------------------------------- |
| Archipelago        | 1.9 s      | about as first | 0.16 s        | 1.3 s                              |
| Heavy with terrain | 7.3 s      | 4.5 s          | 0.32 s        | 3.8 s                              |

A stroke once the engine has caught up takes 0.8 s on the heavy world in the browser. In development no scene is stored, so a reopen there derives as a first open does. These times were taken before triangles followed the ground: working out a tile's relief takes about 50 µs and its triangles 6 to 33 µs, on the page when a tile is first drawn, which by that timing adds about 50 ms to showing the heavy world's 793 tiles.

A first open in Node: 1.3 s for the archipelago, 10.1 s for the heavy world (7.1 s of it the coast stage, which folds the strokes, 1.8 s heights, 0.7 s cover).

**A frame** (3456 x 2234 canvas, M1 Pro, frame cap off; `PERF=1 pnpm --filter web test:e2e magnify`)

| Magnification | Frame, before | Culled, drawn on change | Triangles that follow the ground | Triangles a frame | Draw calls | At rest |
| ------------- | ------------- | ----------------------- | -------------------------------- | ----------------- | ---------- | ------- |
| 100%          | 11.6 ms       | 11.0 ms                 | 5.7 ms                           | 6.5 M to 1.9 M    | 795        | none    |
| 200%          | 12.4 ms       | 11.5 ms                 | 6.9 ms                           | 4.5 M to 1.7 M    | 556        | none    |
| 400%          | 5.8 ms        | 6.4 ms                  | 4.6 ms                           | 1.6 M to 0.7 M    | 192        | none    |
| 1600%         | 4.0 ms        | 0.2 ms                  | 0.3 ms                           | 163 k to 115 k    | 21         | none    |

(Before: 794 draw calls at every magnification, at rest too. The before and after worlds differ a little in where their land lies. At 1600% the frame is no longer bound by the GPU, so the reading is the script's own time.)

The last step, by what gave it (the same day, old renderer and new measured one after the other):

| Renderer                                        | 100%    | 200%    | 400%   |
| ----------------------------------------------- | ------- | ------- | ------ |
| Every corner of every tile in view              | 11.4 ms | 11.6 ms | 6.4 ms |
| Triangles that follow the ground                | 6.4 ms  | 7.8 ms  | 5.0 ms |
| and the sea floor read only under water         | 6.1 ms  | 7.3 ms  | 4.8 ms |
| and no silhouette search where nothing can fold | 5.7 ms  | 6.9 ms  | 4.6 ms |

Zooming without a pause from 100% to 1600% and back (280 frames, frame cap off) costs 2.7 ms a frame on average and 36 ms at worst, against 4.0 and 52 ms before: giving tiles new triangles as the magnification doubles adds no stall. Under the display's frame cap no frame of it is late.

**The look is held to the old renderer's.** Both fixture worlds were drawn by the old renderer and the new at nine magnifications from 100% to 1600%, in both themes, and compared pixel by pixel (two runs of the old renderer differ by nothing in the map). Peaks, coasts, rivers and water are unchanged. What differs is lone pixels on the hard edges of the canopy's mounds, where ground drawn a fraction of a pixel off tips a pixel to the other side of an edge: from none to 2,000 of the 6 million in a view.

**Against PLAN §2, still missed:** a regional edit in 100 ms (125 to 170 ms on a typical world, 300 to 430 ms on the heavy one); the frame at low magnification (5.7 to 6.9 ms against 4 ms: the tone shader and multisampling, now that triangles are few); a first open of the heavy world in 3 s. Each has its next step in DEFERRED: local heightfield and river updates, area layers cut to the land locally, silhouettes smoothed without multisampling, tile-local folding.

**CI** passed its checks for the first time on 2026-11-24 (`verify`: lint, type checks, unit tests, the build, the three-browser goldens, the GPU tests on software rendering, and end-to-end). What it took: three early runs failed on a `wrangler types` check since fixed; two timed out in property tests at Vitest's default 5 s, so every package shares a 60 s test timeout (`vitest.shared.ts`); one end-to-end test that paints three strokes ran past Playwright's half minute on a runner that draws the map in software, so end-to-end tests have two minutes; and a settings property failed on a random case that told negative zero from zero, now pinned. Nothing has deployed yet: the `deploy` job stops at its own guard until the `preview` GitHub Environment holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

**Tests:** 338 unit and property tests (among them the mesh: it covers a tile once, draws the ground within its leave everywhere and not only at the grid's corners, comes north to south along every column, and meets its neighbors corner for corner), 11 GPU tests (the shader against its reference, with the edge under a silhouette; the renderer: draws on change only, culls, takes a palette without uploads, draws level ground through few corners), scene goldens identical in Chromium, Firefox and WebKit, 9 end-to-end tests.

## Color (2026-11-24)

Biome tone and a color style pack (PLAN D62), with a switch for it.

- **How wet the land is.** The rain that feeds the rivers is also read as wetness, from parched to soaked, evened out over a few millimeters so wet country and dry meet without an edge. It travels in the scene as one coarse field over the whole map, on the sea floor's grid. The ground itself is untouched: the scene golden's tiles are bit for bit what they were, and the golden now holds the wetness too.
- **Biome tone in the surface.** Both backends lay a wet tone on the land, thinning as the ground climbs and the height's tone takes over: wet lowland, dry lowland and the heights each read apart. Rain shadows show as dry country in the lee of a range; the Rain, Rain shadow and Wind from settings steer it.
- **Atlas, the color style.** Ink's surface in natural color: green where rain falls, sand where it does not, pale rock on the heights, forest as a darker green grain, low ground a damp green, water from a pale shelf to deep blue. Every color is a named role in the style's palette, with a table for light and one for dark. Tilt, light, grain and sizes are Ink's, so switching changes tones and nothing else: the same tiles, no upload.
- **Ink** keeps the wet tone faint (a few levels of gray), in both schemes.
- **A Color switch** in the editor's header swaps a world between Ink and Atlas. It is stored in the world (`defaultStyle`), written by a document command as one undo step, kept across reloads and followed by collaborators. Each scene is drawn in the colors of the style it was derived in, so nothing flashes in the wrong palette while the next scene is on its way.
- **Both themes, checked.** Style tests hold every style in both schemes to the same rules (every role a color, land told from water wet or dry, water deepening, lit above shaded, dark darker than light). An end-to-end test switches color on and off in light and dark and reads the canvas: the open sea is the style's own deep water, the land is green with color and neutral without. The shader is held to the reference with rain on bare ground, under trees and low ground, and beside water.

**What it costs** (Apple M1 Pro)

- Working out the wetness takes 3.8 ms a derive on the fixture worlds (about 95,000 coarse cells), on edits that change the ground or the weather; a forest stroke does not run it. It took 10 ms before its loops stopped asking where the grid ends.
- A frame, measured back to back with the code before, two runs after: 6.0 ms to 6.2 and 6.3 at 100%, 4.7 ms to 4.8 and 5.0 at 400% (one more texture read on land; readings move by as much from run to run).
- Switching color derives nothing anew and uploads nothing.

**Tests:** 402 unit, property and component tests (64 new: the wetness field, the wet tone, both styles in both schemes, the style command, the editor and the switch with axe checks), 17 GPU tests (6 new), scene goldens identical in Chromium, Firefox and WebKit, 10 end-to-end tests (1 new).

**Not done, on purpose** (DEFERRED): a style picker for more than two styles; a richer climate (level land is as wet far inland as at the coast); sea depth as a world setting.

## Texture (2026-11-24)

The surface read as soft and molded ("plasticky"). It is now printed, with restraint (PLAN D65):

- **Water in bands.** The sea deepens in five level tones with crisp edges that wander, as mapgen4's does, where it used to be a blurred halo. The open sea under the tiles and the tiles' own water draw the same bands, so there is no seam.
- **A print grain** over land and water: a few percent lighter or darker from speck to speck, with finer specks appearing as the map is magnified, so it is grit at 100% and at 1600%.
- **Harder shading**, quieter highlights, a stronger edge under silhouettes and along coasts in color.
- **Patchy ground.** Wet country is up to a quarter wetter or drier in patches, per world seed; dry country stays evenly dry. It is in the engine's wetness field, so both styles show it and the screen pays nothing for it.
- **Forest and low ground follow the rain**: each runs from a dry color to a soaked one with the land under it, so a dry basin and a fen no longer read alike.
- **The grid and the brush's trail hold on any ground.** Both were a middling tone or a single hue, and vanished on colored land and on the sea's bands. They are now in the theme's strongest tone (dark on light, light on dark) at a low strength, in both themes and both styles.

**What it costs** (Apple M1 Pro, 3456 x 2234 canvas, runs alternated with the code before): a frame went from 6.0 to 7.2 ms at 100%, 7.2 to 8.8 ms at 200% and 4.8 to 5.9 ms at 400%. The first version cost 3.9, 5.6 and 4.0 ms: every pixel worked out which layers of noise show (the same answer for the whole frame), the water read its bands three times to find how wide an edge to draw, and patches were three more reads on land. Now the layers' strengths are worked out once a frame, a band's edge takes one read of the noise, deep open sea reads none, and the patches are the engine's.

**Tests:** 462 unit, property and component tests (the noise lattice and its layers, banded water, grain, hard shading, forest and low ground by the rain, the engine's patches, rules that hold both styles' texture in both schemes), 22 GPU tests (the shader against the reference for grain on land, water and trees, hard shading, bands, and the open sea's quad), goldens identical in three browsers (the wetness in them changed, deliberately), 11 end-to-end tests.

## Climate (2026-11-24)

Snow, tundra and real deserts (PLAN D66). A map is a window onto a planet:

- **One world setting**, in a new Climate group: Latitude, of the map's middle (negative puts the cold to the south). A map spans 30 degrees from north to south, so there is a long stretch of the slider on which it holds two climates: at 62 snow lies across its north over tundra and green country, at 25 a desert crosses its middle above a jungle coast. At the default, 45, it is mild from top to bottom.
- **Warmth** falls from the equator to the poles and with height. It rides beside wetness in the scene's coarse field: one texture, no extra read, and the cooling of high ground is per pixel, so a snow line follows the relief.
- **Snow** lies where it is cold enough: on high peaks in mild country, down to the sea toward the poles, over the ground and under the trees.
- **A ground for every climate** in Atlas: tundra and moor in the cold, desert sand and a saturated green in the heat, the ground there was between. Ink keeps one paper and shows only the snow.
- **Rain by latitude and by the way to the sea.** Wet at the equator and around 60 degrees, dry around 30 and toward the poles; and rain that falls on land is partly lost, so country far downwind of the sea is drier. Deserts now form where they belong, and rivers follow the rain, so they change with the latitude. A default map is wetter to the north and drier to the south and east than it was.
- **Forest and low ground follow warmth as well as rain**, and in the cold a tree is a spire: a sharp cone in a dark blue-green, where a mild climate's tree is a round crown. Climate never thins what was painted: a tree line was built and dropped the same day (the owner's call: a brush must paint what it shows).
- **In the heat a tree is a broad crown**: level across its top and steep at its rim, so a hot forest reads as a closed canopy of pads, with about one tree in six standing above the rest as a tall round crown. The owner's pick of three shapes tried in renders (the same crowns without the taller trees, and a palm of fronds, which turned to noise wherever a frond was finer than a pixel). The shape eases in with the warmth, as the spire does with the cold; a mild climate's trees and a cold one's are bit for bit what they were.
- **Sea ice** on cold water, the sea's, a lake's and a river's: a sheet with a broken margin of floes and open leads, thick here and thin there, edged as a coast is with a faint rim and a dark line. A switch in the Climate group turns it off; the settings panel gained switches for it.
- **Snow sheds from steep rock**, and the climate is known over the whole world, not only near land, so the ice's margin runs true far out to sea.
- **Cost:** nothing measurable. Warmth is worked out once and kept; a frame reads 7.3, 8.5 and 5.8 ms at 100%, 200% and 400%, as before.

**Tests:** 544 unit, property and component tests (warmth and rain by latitude, ice and its margin, spires, broad crowns and the trees above them, the switch, the climate field kept and fresh, drying inland, the ground by its climate and snow in the reference, both styles' climates in both schemes), 27 GPU tests (the shader against the reference under every climate at once, with snow under trees and over low ground, a hot climate's trees, and ice on tiles and on the open sea), goldens identical in three browsers (rain, wetness and warmth in them changed, deliberately), 11 end-to-end tests.

**Deferred** (DEFERRED, each with its hook): dunes and glaciers, trees drawn by their kind, a climate brush, seasons.

## Key cues (2026-11-24)

Shortcuts were only in tooltips. Every control worked by a single key now shows that key small in its corner: the tools (B, E, T, F, H, M), a painting tool's options (1, 2, 3...) and the brush size buttons ([ and ]). Shortcuts with modifiers keep to their tooltips: they do not fit a corner. The cue is one component (`key-cue.svelte`) reading the one shortcut registry, hidden from a control's name and given to assistive technology as `aria-keyshortcuts`. The toolbar's buttons grew from 32 to 36 px, all alike, so a cue clears its icon. Tests: 411 unit, property and component tests (the cue's rule, the toolbar and the options bar with axe checks), 11 end-to-end tests (one measures, in the built app, that each cue sits inside its button and clear of its icon, and that every button of the bar is one size).

## Places and names (2026-11-24)

Two stages on one canvas, and naming by pointing (PLAN D67, D68).

- **Terrain and Places.** A switch in the header moves between shaping the land and naming what is on it. The toolbar shows the stage's own tools, with Pan and Measure in both; the side panel is the world's settings in Terrain and the outline in Places. A tool's key reaches it from either stage (V for Select; B, E, T and F for the brushes), so no stage locks anything out.
- **Naming is pointing.** In Places the Select tool says what the pointer is over and outlines it: a land, a sea, a lake, a range, a forest, a river. A click on something unnamed opens a field in place, and Enter names it as one undo step; where several unnamed things lie under the click, the field says which of them the name is for. A click on something named selects it, and a second click goes to what lies under it.
- **A name holds on by a seed.** It stays with its forest when another is painted into it (both names stand, and a pointer finds the nearer), with the part its seed lies in when the forest is cut in two, and with a lake that is opened to the sea. A river's name holds on to the course whose water lies nearest. A name whose thing is erased moves to the nearest of its kind within 4 mm on paper, and is otherwise listed as unplaced: counted on the Places switch, placed by a click on another thing of its type, or by itself when its own returns.
- **Tags until labels.** A name shows as a tag in the editor's own type where it stands: clicked to select, clicked twice to rename, dragged to point the name at another thing of its type. In Terrain the tags are dimmed and out of the brush's way. They are an editing aid, not in the scene or an export; M4's labels replace them.
- **The outline panel** lists the names by kind, the unplaced first, each to select and bring into view, rename, remove or place. It is how the map's content is reached without a pointer.
- **By keyboard.** The canvas takes focus: the arrows move a pointer that says what it is over, Enter clicks, F2 renames, Delete removes, and at the canvas's edge the map moves under the pointer.
- **In the engine** names are a stage of their own, after the surface. Each lookup is kept while its seed and the outlines it reads are the very same, and a ring with many edges keeps them in a grid, so a lookup reads the edges near its point.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, with names scattered evenly over the map, so that most must look for the nearest of their kind: the costlier lookup)

| World              | Names | First open | Land stroke | Mountain stroke | Forest stroke |
| ------------------ | ----- | ---------- | ----------- | --------------- | ------------- |
| Archipelago        | 40    | 5 ms       | 2 ms        | under 1 ms      | under 1 ms    |
| Heavy with terrain | 600   | 25 ms      | 12 ms       | 3 ms            | 1 ms          |

Before long rings kept their edges in a grid, the heavy world's 600 names cost a land stroke 139 ms and a first open 134 ms: every lookup read every edge of its coast. Renaming costs the engine nothing: a name is not among what it reads.

**Tests:** 629 unit, property and component tests (85 new: names in the document with their commands, undo and merges between clients; where a seed holds on through merges, cuts, repaints, erasures and returns, each kept lookup against a fresh one; what a pointer is over; the edge grid against a read of every edge; names through the derive and the stored scene; the editor's stages, naming, selecting and placing; the stage switch, the outline panel and the canvas by keyboard, with axe checks), 27 GPU tests, scene goldens unchanged and identical in three browsers, 13 end-to-end tests (2 new: a name through a merge, a reload, the loss of its forest and its return; a tag dragged from one forest to another).

**Not done, on purpose** (DEFERRED): a handle for how far a sea's name reaches (with labels, M4), towns and borders that hold on to a river (M3), measuring by keyboard.

## Waiting (2026-11-24)

A loading bar with a counter (PLAN D69). While a world opens, and whenever a change leaves the map behind (a stroke, a setting, an undo), a thin bar runs across the top of the canvas and a readout says what is waited for and how long it has taken, to the hundredth of a second; when the map has caught up it says how long that took ("Map updated in 0.42 s") for two and a half seconds. A wait under 150 ms shows nothing. The time runs from the change to the frame that draws its result, and several changes in a row count as one wait. The bar is one component (`loading-bar.svelte`) over a new progress primitive; the editor says since when its map is behind (`waitingSince`).

**Tests:** 641 unit, property and component tests (12 new: the counter's format; the bar coming up, running, ending and making way, with axe checks; the editor's wait from a change until the map has caught up; a river taken round mountains painted across it), 27 GPU tests, 14 end-to-end tests (1 new: how long the map took, read in the built app).

## World previews (2026-11-24)

Each world's card on the worlds page shows its map (PLAN D70).

- **Drawn by the engine worker**, from the scene it holds, with the reference arithmetic export uses: no WebGL, and nothing for the page to load but a small image. The land is framed with clear water round it, never closer than an eighth of the world's width, so an islet is not blown up past what the map holds.
- **In the world's own style and both color schemes**, so the card follows the page's theme.
- **Out of the way of editing.** It is drawn two seconds after edits pause and when a world is left, sixteen rows at a time; an edit that lands meanwhile is derived first and the drawing is given up for the newer map's. A picture of the very same map is not drawn twice, and names are no change to it.
- **Kept per world** beside the fold and the scene, and removed with the world. A world never opened in this browser (a fresh import) shows a plain place for its picture until it is opened (DEFERRED).
- **Two sets on the worlds page**: your worlds, and worlds shared with you to view or to edit. The second holds its place, with nothing in it to press, until sharing arrives with accounts (M5).

**What it costs** (Apple M1 Pro, Node 26): drawing 640 by 320 pixels framed on the land takes about 0.38 s a scheme on the archipelago and 0.48 s on the heavy world, in bands of about 20 ms each; a 320 by 160 picture would take 0.10 to 0.13 s and read soft on a dense screen.

**Tests:** 664 unit, property and component tests (23 new: a picture drawn in bands against one drawn at once; the frame round a wide land, a tall one, an islet and no land; the drawing given up when it is no longer wanted; the worker drawing once edits pause and on leaving, never twice of one map, and giving way to an edit; the card with a picture and without, with axe checks; the page's reading of pictures and reading them anew), 27 GPU tests, 16 end-to-end tests (2 new: a world's map on its card in both color schemes; the two sets of worlds, the second with nothing to press).

## Opening ahead (2026-11-24, closed out 2026-11-25)

A world is opened before the click that asks for it (PLAN D72).

- **Which world is meant.** The one whose card a pointer rests on or the keyboard is at (after 80 ms, so a pointer only crossing starts nothing), the one a card is pressed for, and, on a worlds page left alone for 0.8 s, the one edited last. Two are kept ready at most, each let go of after two minutes unopened.
- **What is made ready.** The document is read and the engine derives the map: the stored scene comes back at once, and the engine catches up behind it for the first edit. The editor takes over both, shows the map on its first frame and asks the engine for nothing until the world changes. The editor's code is fetched ahead too.
- **A worker to each world.** One engine worker served every world, so opening a world waited out a large one being made ready: 1.6 to 3.0 s for the archipelago beside the heavy world, against 0.25 s with nothing made ready. Each open world now has a worker of its own, which goes once the world is closed and its picture is drawn; the same opening takes 0.22 s.
- **Scenes kept in development.** A stored scene is shown only if this very code derived it. The code was named by a time stamp outside CI, so development stored none; it is now named by a digest of the source a scene is derived by, and a scene is dropped the moment that source is edited.
- **A bug found by measuring.** The app did not build: the engine worker reads the code's name, and a worker is bundled apart from the page with plugins of its own, which the name's plugin had not been given to. It was in no test's way, since none builds the app but the end-to-end suite, which had not been run. Fixed, and the end-to-end suite now opens a world from its card and checks its map is there when the canvas first appears.

**What it gives** (the built app, Apple M1 Pro, 3456 x 2234 canvas, medians of three; from the press on a card to the frame that draws the map, and from the release of a stroke painted at once to the frame that draws it)

| World       | How it is opened                   | Map, before | Map, now | First stroke, before | First stroke, now |
| ----------- | ---------------------------------- | ----------- | -------- | -------------------- | ----------------- |
| Archipelago | The pointer rested on its card     | 0.29 s      | 0.18 s   | 0.78 s               | 0.03 s            |
|             | After a glance (0.3 s on the card) | 0.28 s      | 0.17 s   | 0.80 s               | 0.50 s            |
|             | Clicked the moment the page is up  | 0.25 s      | 0.21 s   | 0.80 s               | 0.68 s            |
|             | By its address (a reload, a link)  | 0.27 s      | 0.23 s   | 0.78 s               | 0.75 s            |
| Heavy       | The pointer rested on its card     | 0.46 s      | 0.26 s   | 3.18 s               | 0.64 s            |
|             | After a glance (0.3 s on the card) | 0.39 s      | 0.26 s   | 3.11 s               | 2.72 s            |
|             | Clicked the moment the page is up  | 0.40 s      | 0.40 s   | 3.15 s               | 2.86 s            |
|             | By its address (a reload, a link)  | 0.52 s      | 0.40 s   | 3.19 s               | 2.95 s            |

- **The first stroke no longer waits for the engine** once the engine has had the time it needs to catch up: 0.7 s on the archipelago, 3 s on the heavy world. A pointer that rests that long, or a page left alone with the world edited last, gives it; a glance gives a third of a second of it. Opened at once or by its address, a world is as it was (DEFERRED: the engine's caches stored).
- **The map is drawn about 40% sooner** when its world was made ready: the scene is on the page 40 ms after the press. The rest is the page's: its renderer is ready at 80 ms, and it then makes every tile ready for the GPU, in view or not, which was about 100 ms of the archipelago's opening when it was profiled, and more of the heavy world's, with nearly twice the tiles (DEFERRED: tiles made ready as they come into view). Filling a tile's texture has since been made to skip the fields the tile has none of.
- A first open (an import: nothing stored) takes 1.5 s for the archipelago and 6.9 s for the heavy world, press to map.

**Tests:** the prefetcher by fake timers (which card is meant, what is kept, what is let go of), the editor taking a map made ready and passing over one the world has moved on from, the engine's workers (one to a world, a derive of one never waiting on another's, a worker let go of once idle and kept if its world is opened again), the build's name, and one end-to-end test.

## Edits (2026-11-25)

The second performance pass: what a stroke costs the engine (PLAN §2). Output unchanged: the scene goldens are identical in three browsers, and every kept result is tested against a fresh computation.

- **Painted classes are cut to the land by the coast near them.** Every class of a layer was cut against the whole coastline whenever any stroke of the layer or any part of the coast changed. A class is now cut by the rings of the coast whose bounds meet its own, and kept while those rings and its paint stand: a mountain stroke cuts one class, a coast edit the classes on that island. A property test holds the cut to what a cut against the whole coast gives, to the last point.
- **Rivers are inferred without a lookup per node.** Nodes are gathered a tile of the ground at a time, rain and drainage visit a node's neighbors in place, every node's distance from the shore is kept while the shore stands, and a course's digest names its tiles by number.
- **The coast keeps its noise by place.** A coast tile was worked out whole whenever anything in its reach changed. The noise at a cell depends on the place and the corridor there alone, so a cell whose corridor a stroke leaves alone keeps its noise. Tiles are told apart a word of the land's mask at a time, the edge's samples lie in typed arrays, and one corridor lattice serves a whole derive.
- **Cover keeps its masks.** Each class's mask over the region, and what each tile reads of it, are kept while the class's outline stands: a stroke that paints no cover draws none.

**One stroke, before and after** (Apple M1 Pro, Node 26, medians of five; `pnpm --filter @map/engine perf`; runs differ by about 5%)

| World                               | Edit            | Before | After   | After, by stage (ms)                                                       |
| ----------------------------------- | --------------- | ------ | ------- | -------------------------------------------------------------------------- |
| Archipelago (37 strokes, 425 tiles) | Land stroke     | 164 ms | ~125 ms | coast 25, areas 7, heights 31, rivers 27, carve 18, cover 6, surface 9     |
|                                     | Mountain stroke | 132 ms | ~100 ms | areas 2, heights 50, rivers 22, carve 16, cover 2, surface 8               |
|                                     | Forest stroke   | 31 ms  | 28 ms   | areas 3, cover 21, surface 4                                               |
| Heavy with terrain (1,048 strokes)  | Land stroke     | 493 ms | ~410 ms | coast 77, areas 105, heights 120, rivers 55, carve 8, cover 16, surface 22 |
|                                     | Mountain stroke | 284 ms | ~235 ms | areas 52, heights 122, rivers 24, carve 6, cover 3, surface 22             |
|                                     | Forest stroke   | 109 ms | 97 ms   | areas 49, cover 26, surface 17                                             |

In the browser a stroke on the heavy world, with the engine caught up, went from 0.69 to 0.58 s from release to shown.

**Against the budget of 100 ms:** on a typical world a forest stroke meets it, a mountain stroke sits on it, and a land stroke misses it by a quarter. A land stroke's time is spread thin: the coast's roughening shifts within about 250 km of a new stroke, so 20 tiles of ground are truly changed (31 ms), the rivers are inferred over the whole map (27 ms), the coast's changed tiles are worked out whole but for their noise (25 ms), and the tiles a changed course passes are carved (18 ms). The heavy world misses it everywhere, by its size: one ring of coast is the whole continent's. Each has its next step in DEFERRED. Tried and dropped: telling height tiles apart in finer blocks (it recomputed as many), working the distance transform's crossings out in place (no faster), and resolving the peaks' scatter one level less (wrong: its own tests said so).

**Tests:** 6 new in the engine (the cut against the whole coast, and after any run of strokes and coast changes; a class kept through a stroke of another and a coast change far from it; the coast's noise worked out only near an edit; the shore's distances kept while the shore stands; cover's masks drawn once).

## View (2026-11-25)

A third stage beside Terrain and Places, which looks at the world and changes nothing (PLAN D71, the owner's ask).

- **What is at hand:** Select, Pan and Measure. The pointer says the name of what it is over ("Greywood, forest"), a click selects it, a second click goes to the named thing under it, a drag moves the map, and the outline lists the names to select and bring into view. Tags are clicked to select. By keyboard the arrows move the pointer and Enter selects.
- **What is not:** no brush, no undo or redo, no Color switch, no way to name, rename, move or remove a name; the outline's rows have no buttons and its keys for changing a name do nothing. What has no name is not pointed at: a click on it would do nothing, so no cue or outline says it would.
- **It holds.** The keys of other stages' tools, of undo and of removing a name do nothing in it: it is left by the switch alone, so a key pressed by accident edits nothing on a map being shown. The editor passes over every change asked of it while the stage is in use, whatever asks: a property test asks for every kind of change in every order and finds the document byte for byte as it was.
- Select belongs to two stages now, with its own hint in each, and a tool's key goes to the first of its stages from elsewhere: V still goes to Places from Terrain.

**Tests:** 20 new (the stage and its tools, the hold, the property above, pointing at named things only, the toolbar, the switch by click and by keyboard, the outline and the canvas there, each with axe checks), and one end-to-end test that tries to paint, drag a tag, undo and delete in View, and then changes the world again from Places.

## The sliders, and what the same fault hid (2026-11-25)

The world settings' sliders showed a lone thumb and no track. The UI components style a part by its state under short names (`data-horizontal:`, `data-open:`), which the stylesheet never defined: each stood for an attribute of that very name, which nothing sets, so those styles never applied.

- The four names are defined once, in `layout.css`, as what bits-ui does set. Sliders have their track and their filled part, in both themes; the thumb takes a token for its color where it had a raw white.
- The same fault had hidden the toolbar's rules between its groups, the joined look of the stage switch (rounded ends, one border between stages), and the motion of what opens and closes: menus, tooltips and dialogs now come and go as their components were written to. Where motion is unwanted they do so at once.

**Tests:** a slider's track, its filled part and its thumb measured against its value; the toolbar's rules measured. Checked by eye in both themes.

## Hills (2026-11-25)

Hills read as too pointed: they were mountains at a quarter of the height, with the same sharp summits and cut faces. They are domes now (PLAN D55).

- **A peak is as round as its land is low.** Where the intent is a hill's or less, a peak is a dome: level at its summit, easing into the ground at its foot, with no faces cut into it. From nine tenths of full intent up it is as pointed as ever, sharpening in between. Hills are round; a range's foothills are round where its land has not risen far; its peaks deep inside are what they were, to the last bit.
- **The owner's pick** of three shapes rendered side by side: as it was, half round, and round. Built as the round one was rendered: the scene is the very same, by its fingerprint.
- The scene golden changed, deliberately: the fixture's hills and the edges of its ranges. Hills stand about as tall as before and fuller (mean height up by about a seventh). Strokes cost what they did.

**Tests:** 4 new (a hill's summit about level where a pointed peak's falls away at once; hills as tall and fuller; a range unchanged deep inside, bit for bit; its foothills rounded).

## M2 close-out (2026-11-25)

**Exit criteria, held by tests:** mountains painted across a river take it round them, with no water through the new range and more beside it; rivers appear on new land and the weather steers them; a forest's name outlives its merging with another.

**Against PLAN §2:** reopening meets its budget; edits meet it for a forest stroke on a typical world and miss it elsewhere by what "Edits" above says; the frame at low magnification is 7 to 9 ms against 4, unchanged, with 60 fps held on this machine (left for its trigger in DEFERRED: a tester on a weaker GPU); a first open of the heavy world takes 6.9 s against 3.

**Tests:** 738 unit, property and component tests, 27 GPU tests, scene goldens identical in Chromium, Firefox and WebKit (changed once, deliberately, for the hills), 18 end-to-end tests.

**Left of M2:** the usability checkpoint with 3 to 5 target users, with M0's.

## Areas (2026-11-25)

M3 opens with named areas (PLAN D73, the owner's ask): ground painted in Places and named in place, such as a plain inside a realm. They were built as regions and renamed the same day (the owner's word), with the tool's key: A.

- **The Area tool** (A) belongs to Places and paints with the brush, as land is painted. When a stroke is let go a field opens where the name will stand, and the name makes the area: its ground and its name are one undo step. Until then nothing is in the world: further strokes join the ground that waits, a half-typed name waiting with it, and Escape gives it up.
- **New, Add, Erase.** The tool's options say what a stroke does. Add and Erase work on the area that is selected, a stroke and an undo step at a time; with none selected they stay in reach, dimmed, and say how to select one.
- **Nothing in the terrain changes.** An area may lie over anything, land and sea, a forest, another area, and every tile of the scene stays the object it was.
- **Seen while it is worked on.** An area shows nothing on the map, so with the tool in hand every area is outlined, the selected one as what is chosen. With Select the pointer says its name and outlines it: under a forest or a range, over the land or the sea, and of several areas the smallest first.
- **Its name** is typed where it will stand, so the field becomes the tag in place: where the area's ground is roomiest, the point farthest from its edge. **The tag is dragged like any other** (the owner's ask the same day), anywhere on the area's own ground, as one undo step; off its ground the cue says "Outside Hyrule Field" and nothing changes. If the ground under a name put by hand is erased the name stands where the ground is roomiest, and where it was put again once the ground is back.
- **In the outline** areas have a heading of their own, to select, rename and remove. One whose ground is all erased is listed as unplaced with Paint, which takes up the tool to add ground to it. Removing an area's name removes the area.
- **Where the world is only viewed** an area is selected like any name, and neither painted, reshaped nor moved.
- **In the document** an area is a zone, the first feature the app writes, made with the entity that names it (DATA_MODEL §4.3, §4.4); where its name was put is that entity's label placement (§4.7). No schema step: older code passes both by. Three commands: `paintZone`, `reshapeZone`, `setLabelPlacement`. A zone with no name, a name with no zone and a second zone for one name are quarantined, never shown by halves.
- **In the engine** zones are a stage of their own before names: each is folded by itself and kept while its strokes stand, and a name put elsewhere works no ground out again.
- **Found on the way.** A derive that changes nothing the surface shows (a name, an area, a style) still went through every tile to say which strokes lie near it: 15 of the heavy world's 19 ms. The list of tiles is now kept whole while nothing it reads has changed. And a test of the loading bar failed now and then when every suite ran at once: the browser's test files share one thread, so a poll in one stood still while another derived a map and its second ran out. Polls now wait ten.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, which now paints areas too)

| World              | Areas | Their share of a first open | An area's stroke | A derive that changes nothing, before | Now  |
| ------------------ | ----- | --------------------------- | ---------------- | ------------------------------------- | ---- |
| Archipelago        | 8     | 3 ms                        | 1 ms             | 3 ms                                  | 1 ms |
| Heavy with terrain | 60    | 15 to 20 ms                 | 2 ms             | 19 ms                                 | 3 ms |

An area's stroke took 2 and 18 ms before the list of tiles was kept: on the heavy world that was over the 16 ms a one-feature edit has (PLAN §2). Naming, renaming's derive and switching color gain the same. Land, mountain and forest strokes cost what they did (about 125, 100 and 27 ms on the archipelago; 400, 233 and 95 ms on the heavy world).

**Tests:** 843 unit, property and component tests (105 new: the roomiest point of an area against probes of it; zones folded, kept and fresh, and a name put by hand; zones under the pointer and among the names; the document's commands with undo, merges between clients and quarantine; the editor painting, naming, reshaping and moving areas; the tool's options, the outline, the canvas by pointer and the View stage's hold, with axe checks), 27 GPU tests, scene goldens unchanged, 19 end-to-end tests (1 new: an area painted, named, reshaped, its name dragged, kept across a reload and removed).

**Not done, on purpose** (DEFERRED): an area's own look on the map and in exports, more kinds of zone with a choice among them, and a control that lets a name put by hand stand by itself again.

## Realms (2026-11-25)

Realms follow areas in M3 (PLAN D74): land held under a name, painted in Places. They were built as kingdoms and renamed the same day (the owner's word), with the tool's key; how they look is the owner's pick of three renders.

- **The Realm tool** (R) belongs to Places and paints with the brush. The world's pack names it and what it paints (the fantasy pack calls a polity a realm), so no genre is in the app's own words. When a stroke is let go a field opens where the name will stand, on the land the stroke takes in, which the engine says; the name founds the realm, its land and its name as one undo step. Until then nothing is in the world: further strokes join the land that waits, and Escape or another stage gives it up. Strokes that take in no land found nothing, and a notice says so.
- **New, Add, Clear.** The tool's options say what a stroke does. Add paints more land for the selected realm, taken from whoever holds it; Clear paints land that no one holds. With no realm selected Add stays in reach, dimmed, and says how to select one.
- **No two realms hold the same ground.** Their land is one paint layer (schema step 4), where a stroke overwrites what lay under it: a realm is what was painted for it and not painted over since, cut to the land.
- **Borders keep to rivers.** On every derive a territory's edge painted within 4 mm on paper of a watercourse runs along it, through the course's own points, and one painted within 4 mm more is drawn toward it, so a border leaves a river in a curve. Both sides of a border are carried alike: nothing opens between two realms and nothing is held twice. A river the land moves takes the border with it. Toward a river's source the pull fades out. Where two watercourses both draw a point, it is drawn toward the one that draws it more strongly, by as much as that one outdoes the other: midway between two rivers a border stays where it was painted.
- **The look.** Each realm lays a band of its color inside its own edge, along shores and borders alike: strongest at the edge and gone 3.4 mm in, with a level strip over the first 0.7 mm. A border that runs overland is drawn as a fine line; along a river or a shore the water is the line. Band and line are part of the surface: they lie on the ground, behind nearer peaks, and are as crisp as the shore at any magnification, on screen, on a world's card and in export.
- **Colors.** A style lists eight realm colors, each a role with a light and a dark tone, the same in Ink and Atlas. A realm takes the first that the fewest realms have, and keeps it in every style and scheme. Tests hold every band apart from every ground it may lie on (mild, cold and hot, dry and soaked, and snow) and any two bands apart from each other, in both schemes.
- **Its name** is a tag where its land is roomiest, dragged anywhere on its own land as one undo step. A realm that holds no land is listed as unplaced with Paint, which takes up the tool to paint land for it. Removing its name leaves its land to no one; the strokes stay, so undo brings back the name and all of the land.
- **To a pointer** a realm lies under rivers, cover, relief and areas, and over the land. **Where the world is only viewed** it is selected like any name, and never changed.
- **In the document** a realm is a polity: an entity with its class and its color, found by `territory`, and the strokes of the political layer painted with its id (DATA_MODEL §4.2, §4.4). Two commands, one undo step each: `paintPolity`, `paintTerritory`. A polity with no class is quarantined; a color gone wrong costs a realm its color and nothing else.
- **In the engine** territories are a stage of their own: folded, carried onto the rivers, cut to the land, and for the tiles near an edge worked into fields (who holds each sample, how far the edge lies, whether it runs overland), each kept while what it reads stands. The terrain is untouched: fingerprinted the way the commit before did it, the fixture's coast, heights, cover, rivers and climate come out the very same, with realms and without.
- **Found on the way**, in a border: each point of an outline was drawn toward whichever water lay nearest, so a border between two watercourses within reach of both, or past the head of a stream with a river beyond it, was thrown from one side to the other between two neighboring points: a notch tens of kilometers deep, seen in the built app. The pull now falls to nothing wherever the water a point is drawn toward changes, and such a border crosses in a curve. Along one river nothing changed; the fixture's borders moved in four places, by a few pixels each.
- **Found on the way**, in the tests: two randomized tests failed about one run in four, before the border was mended and after. Neither had found a wrong border. Where two borders part within reach of a river each outline cuts the corner by its own points, and the two may hold a sliver twice: 12 km² at most over 3,000 random paintings, a tenth of a square millimeter on paper, where the test allowed a millionth of the land. And where a border meets the shore, the two edges that meet there lie equally near the samples round the corner, so a tile may say either runs overland. Both tests now allow exactly that, and pass over thousands of random cases.
- **Found on the way**, in what a frame costs:
  - The realm colors were a uniform array. The renderer sends an array again with every draw, where it sends a single value only when it changes, and that cost **every** world's frame 1.4 ms at 1600%, realms or none, and 1.9 ms with them. Each color has a uniform of its own now, and a world with no realms draws in the time it did. (The switch that turns the realm drawing on per tile was suspected first and is not the cause: with the colors in single uniforms it costs nothing that can be measured, so it stays as the rivers' switch is.)
  - Name tags followed the map by `left` and `top`, so a dozen of them were laid out and painted again on every frame of a pan: 1.2 ms at 100%. They follow it by a transform now, each on a layer of its own. The frame measurement's world had never had a name on it; it has twelve realms now.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, which now paints realms too, three realms on the archipelago and a grid of twelve on the heavy world; medians of five)

| World              | Realms | Their share of a first open | A realm's stroke | A land stroke, before and now | A mountain stroke, before and now |
| ------------------ | ------ | --------------------------- | ---------------- | ----------------------------- | --------------------------------- |
| Archipelago        | 3      | about 180 ms of 1.5 s       | 50 ms            | 125 and 172 ms                | 100 and 120 ms                    |
| Heavy with terrain | 12     | about 0.8 s of 11 s         | 145 ms           | 400 and 650 ms                | 233 and 270 ms                    |

Where a first open's share goes on the archipelago: 108 ms the tiles' fields, 34 ms the roomiest point of each realm, 19 ms carrying onto the rivers, 10 ms cutting to the land. A realm's stroke there: 20 ms the two territories it changes, 17 ms their roomiest points, 8 ms the tiles. A land stroke carries and cuts every realm near the coast it moves; on the heavy world, whose continent is one ring of coast, that is all twelve (134 of its 242 ms). An area's stroke stays 1 and 3 ms, and a forest stroke 29 and 103 ms.

**A frame** (3456 x 2234 canvas, M1 Pro, frame cap off; `PERF=1 pnpm --filter web test:e2e magnify`, runs alternated, two of each)

| Magnification | The commit before | Now, no realms | Now, twelve realms | Twelve realms as first built |
| ------------- | ----------------- | -------------- | ------------------ | ---------------------------- |
| 100%          | 7.4 ms            | 7.4 ms         | 8.5 ms             | 9.9 ms                       |
| 200%          | 9.0 ms            | 9.0 ms         | 10.4 ms            | 11.3 ms                      |
| 400%          | 6.0 ms            | 6.0 ms         | 7.0 ms             | 7.9 ms                       |
| 1600%         | 0.3 ms            | 0.3 ms         | 0.3 ms             | 2.2 ms                       |

Realms cost a frame about 1.1 ms where they show: four reads of the tile's fields and the band's arithmetic, on every pixel of a tile near an edge (as first built, without realms, 1600% read 1.7 ms). Three ways to make that cheaper were tried and gained nothing on this GPU: skipping the work for pixels deep inside a realm by one read, the holder worked out without a loop, and a second variant of the shader for tiles with realms.

**Against PLAN §2:** a realm's stroke is a regional edit and meets its 100 ms on a typical world; on the heavy world it misses, as every stroke there does. With realms on the map a land stroke and a mountain stroke take 48 and 17 ms longer on a typical world, and a first open 12% longer; the frame at low magnification, already over its 4 ms, is 1.1 ms further over where realms show.

**Tests:** 963 unit, property and component tests (120 new: an outline carried onto a river, eased off it and past a stream's mouth, between two rivers and past a stream's head with no jump, and the two sides of a border carried alike, whatever is painted; territories as a partition of the land, kept and fresh; the tiles' fields against a measure of every edge; a point between samples, the band and the line in the reference; the realm colors told apart on every ground; the document's commands with undo, merges and quarantine, and schema step 4; the editor founding, adding and clearing; the tool's options, the outline, the canvas by pointer and the View stage's hold, with axe checks), 32 GPU tests (5 new: band, line and shore against the reference, flat and lifted, and a realm recolored by a palette with no tile sent again), the scene golden updated to pin who holds each tile and unchanged in three browsers, 20 end-to-end tests (1 new: two realms founded, their colors and the border's line read off the canvas, Add and Clear, the outline, and a reload).

**Not done, on purpose** (DEFERRED): provinces nested in realms, borders along ridges, a border tool, a choice of a realm's color, more kinds of polity with a choice among them, and the three costs above that are left (the roomiest point, carrying every realm when any river changes, cutting every realm to a one-ring coast).

## A faster first open (2026-11-26)

Two costs went, with nothing in any map changed.

- **The roomiest point, ten times faster.** `poleOf` measured every cell it tried against every edge of an outline. A cell is now measured against the edges near enough to matter, handed down from the cell it was cut from, and told inside from outside by the edges in its own row. It finds the very same point, held by a test against a search of every edge. Three realms on the archipelago: 33 to 3.3 ms; twelve on the heavy world: 184 to 18.6 ms.
- **A stroke is clipped against what it comes near** (`near-clip.ts`). The clipper reads every vertex it is given, and a fold gave it the whole coast for every stroke. Now only the rings a stroke comes near are sent, and of those only the stretches near it, each far stretch stood in for by a few chords and put back afterwards. What comes out is what clipping everything gives, point for point and in order; wherever that cannot be made sure of, everything is clipped as before (75 of the heavy fixture's 1,158 clips). What was learned of the clipper on the way is in `docs/clipper2-ts-notes.md`. Stored folds are of version 2.

**What it gives** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`): the heavy world with terrain opens for the first time in 5.2 s where it took 11.1 s (its coast stage 1.5 s, from 7.2 s); 1,000 strokes fold in 1.3 s, from 6.8 s; a realm's stroke takes 90 ms on the heavy world, from 142 ms, and 36 ms on the archipelago, from 49 ms. Left of the heavy first open: heights 1.8 s, the coast 1.5 s, cover 0.7 s, territories 0.6 s.

**Tests:** 17 new in the engine (the roomiest point against a search of every edge; near clipping against clipping everything, each thing it reproduces checked by taking it out).

## Settlements (2026-11-26)

Settlements follow realms in M3 (PLAN D75): marks put on the map at a point, each with a name. How they look is the owner's pick of three rounds of renders.

- **The Settlement tool** (S) belongs to Places and has no brush. The pack names it and lists what it puts: a village, a town, a city and a capital, and a landmark, which is a site. A mark not yet on the map is drawn faint where a click would put it; the click puts it there to wait for its name, typed beside it, and the name makes it: one undo step.
- **Near a river or a shore it stands on it**, shown before the click by a ring and by the words beside the pointer; Alt (Option on an Apple keyboard) puts it exactly where clicked. The document keeps where it was put and what kind of thing it was put on, never where it stands: on every derive it stands on the nearest of that kind within 4 mm on paper, so a river that moves takes its towns along.
- **Moved by a drag** of its mark or its name, one undo step; renamed and removed like any name. In the outline, under the pointer, by keyboard, and selected only in the View stage.
- **The look**: a dot, a ring, a ring round a dot, a ring round a star for a capital, a triangle for a landmark, each on a rimmed plate of paper, sized on paper. Marks are a list of their own in the scene, drawn over the surface by Pixi and as vector shapes in SVG export.
- **Keys in a tool's hint are key caps** (the owner's ask), called what the keyboard in use calls them: Option or Alt. A hint names a key with `keyCap`; a test keeps keys from being spelled out.
- **Found on the way**, in what a frame costs: with 1,500 settlements a frame of a pan took 52 ms at 100% against 8.6 ms with none. The marks cost nothing; the names did: each tag was looked up through the whole list and moved by a transform of its own on every frame. Tags are now laid out from a point near the view's middle and moved all together by one transform, and past 120 marks in view only the largest keep their names. With 1,500 settlements a frame costs what it does with none (8.6, 10.6, 7.1 and 0.4 ms at 100%, 200%, 400% and 1600%).
- **Found on the way**, in the tokens: muted text read 4.15:1 on a hovered or selected row and 4.42:1 on a sunken surface, where AA asks 4.5:1. The muted tone is a little darker now, and a test holds the text tokens to 4.5:1 on every surface in both themes.
- **Found on the way**, in the tools' tooltips: a tool's name and what it does stood side by side, the words in a narrow column. The name and its key now stand over the words.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, 40 settlements on the archipelago and 1,500 on the heavy world): 3 and 19 ms of a first open; a land stroke 1 and 18 ms, a mountain stroke under 1 and 8 ms, any other change 3 ms at most; putting or moving one, 1 and 4 ms in all.

**Tests:** 1,094 unit, property and component tests (131 new since realms: the 17 above, and 114 here: where a point feature stands, on a river, on a shore, kept and fresh, and the marks made of it; the document's commands with undo, merges and quarantine; the marks of both styles, the star among them, each on its paper and told from every ground; the editor putting, moving, renaming and removing; the tool's options, the outline, the canvas by pointer and by keyboard and the View stage's hold, with axe checks; names moved by one transform, held beside their marks, and the largest first; key names by keyboard and key caps in hints; the tooltip's layout; the text tokens' contrast), 38 GPU tests (6 new: marks over the land, lifted with it, a ring, a triangle, a star's gaps, a palette change, and a mark not yet on the map), the scene golden extended to pin where seven settlements stand, the same in Chromium, Firefox and WebKit, and 21 end-to-end tests (1 new: settlements put, held to a shore, freed by the key, moved, undone, kept across a reload, and the capital's star read off the canvas).

**Not done, on purpose** (DEFERRED): settlements as blocks of streets, a change of class, a least size for a mark on screen, marks on a world's card, and the danger color's contrast as text.

## Roads (2026-11-26)

Roads follow settlements in M3 (PLAN D76): routes drawn roughly from one place to another, each finding its own way, with a bridge wherever it crosses a river. How they look is the owner's pick of three renders (dashed, dotted, a solid road with a dashed trail): the third.

- **The Road tool** (D) belongs to Places and draws with the brush. The pack names it and lists what it draws: a road, and a trail, which minds a climb less. A stroke is drawn roughly along the way the road should take. The band it takes is the room the road has to find its way in, shown while it is drawn and until the map shows the road. One stroke, one undo step.
- **It finds its own way.** On every derive the way is the easiest between the stroke's ends inside the band, on the ground as the rivers carved it: it winds to keep its climbs gentle, takes the lowest pass in reach, crosses a river where that costs least, and goes round a lake while there is land to go round on. Over open water it runs in sparse dots. The document keeps the stroke and never the way, so land that moves a pass moves the road.
- **Bridges are derived.** Two rails stand wherever a road crosses a watercourse that carries water, as long as the water is wide. Nothing of them is stored: a road removed takes its bridges with it.
- **A road joins what it is begun or let go on**: a settlement whose mark the brush touches, or another road. A ring shows the hold before the press and while the road is drawn, with the words beside it ("Road from Holt", "Trail to this road"); Alt (Option on an Apple keyboard) leaves that end free. An end at a settlement lies where the settlement stands, so a town that is moved takes its roads along. An end on a road lies on that road's way, at the point nearest where it was drawn to, found again on every derive: a branch stays joined when the road it joins finds another way. With the town or the road gone the end lies where it was drawn, and takes it up again on an undo.
- **A brush of its own.** The Road tool's brush opens twice as wide as one that paints and keeps a size of its own: a fine brush taken up for a coast would leave a road no room to go round a hill. It goes no narrower than the room every road is given, 1 mm on paper to either side, and its button says why.
- **By keyboard.** Enter begins a road where the keyboard's pointer is, the arrows take it along, and Enter ends it. Escape gives it up.
- **Told without a name.** A road has no name of its own. The outline lists roads after the names, each by the settlements it runs between and by how long its way is ("Holt to Wick", "Road, 905 km"), and the pointer says the same with Select. A road is selected with Select or from its row, outlined along its line, and removed with Delete or its row's button: one undo step. Where the world is only viewed a road is selected, and never drawn or removed.
- **In the document** a road is a route: a line feature that keeps its class, its stroke, how far from the stroke its way may run, and what each end holds on to (DATA_MODEL §4.3, §4.5). Two commands, one undo step each: `drawRoute`, `removeRoute`. A broken record or stroke is quarantined; an end gone wrong costs a road nothing but that end's hold.
- **In the engine** routes are a stage of their own, after the surface and the points. A way is searched through a lattice of points anchored to the world, in whole meters with ties to the first point, so every browser finds the same way: the scene golden now pins the fixture's five routes, their join and their nine bridges, and is identical in Chromium, Firefox and WebKit. A way is kept while its stroke, its ends, its class and the ground and the water in its reach stand. The terrain is untouched: with routes and without, every tile of the fixture is the very object it was.
- **The look**: a road is a solid line in the marks' ink on a rim of paper, a trail a finer one in dashes. Over a lake or the sea a road runs in dashes and a trail in sparse dots. Built with the very values the pick was rendered with, in Ink and in Atlas.
- **In the scene** a road is a line listed apart from the surface: the stretches of it that are in sight, cut where nearer ground hides it, each point with the height of its ground, its dashes in step across whatever hides them. Pixi and SVG export draw the same strokes.
- **Found on the way**, in what the page pays for a change:
  - A scene's lines and marks crossed from the engine worker whole on every derive: 6.9 ms on the heavy world, where the engine takes 6 ms to draw a road. They cross by name while they stand, as tiles do: 1.7 ms is left, for where names stand and how long roads are.
  - The renderer made one drawing of every line and one of every mark, and made it again when any one changed: about 80 ms on the page for one road drawn among a thousand, about 20 ms for one settlement moved among 1,500. Both are drawn in parts of the map now, eight across its longer side: a change redraws the part it is in (about 3 ms, and 1 to 2 ms), parts out of view are passed over, and a frame costs what it did. Where two things of different parts overlap, the one listed later is still drawn over the other.
- **Found on the way**, in the parts: the randomized test of the order things are drawn in found, about one run in four, two things that meet in a part of the map neither begins in, drawn in whichever order their parts came. They are looked for there too now. The case is pinned, and the property tries 2,000 listings where it tried 100.
- **Found on the way**, in how tests are kept: `pnpm test` kept each package's result by that package's own files alone, so a change in a package it imports brought back an old pass. When the roads' look changed, the export's tests showed green with one of them failing. A package's tests now depend on the type checks of the packages it imports, and run again when those change.
- **Found on the way**, in the settlements: a bridge is a mark of the scene's, and every mark was something to point at, so over a bridge the Settlement tool showed nothing to put and a drag moved nothing. Only the marks of settlements and sites are pointed at now. And a world's card was drawn again for every settlement put, though it shows none: its picture is of the land alone.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, 12 routes on the archipelago and 1,000 on the heavy world, a quarter of them spurs that join another; medians of five)

| World              | Routes | Their share of a first open | A road drawn, in all | Their share of a land stroke | Of a mountain stroke | Of any other change |
| ------------------ | ------ | --------------------------- | -------------------- | ---------------------------- | -------------------- | ------------------- |
| Archipelago        | 12     | 27 ms of 1.6 s              | 3 ms                 | 1 ms                         | under 1 ms           | under 1 ms          |
| Heavy with terrain | 1,000  | 0.7 s of 6.2 s              | 6 ms                 | 44 ms                        | 18 ms                | 1 ms                |

A way takes about 0.7 ms to find, and an edit finds again only the ways whose reach it changed. A road drawn on the heavy world reaches the page in about 11 ms: 6 in the engine, 1.7 crossing over, about 3 drawn.

**A frame** (3456 x 2234 canvas, M1 Pro, frame cap off; `PERF=1 pnpm --filter web test:e2e magnify`, the heavy world with twelve realms and 1,500 settlements, runs alternated)

| Magnification | No roads | 1,000 roads | Triangles a frame, without and with |
| ------------- | -------- | ----------- | ----------------------------------- |
| 100%          | 8.6 ms   | 8.8 ms      | 2.0 M and 2.8 M                     |
| 200%          | 10.6 ms  | 10.7 ms     | 1.8 M and 2.1 M                     |
| 400%          | 7.1 ms   | 7.2 ms      | 0.81 M and 0.86 M                   |
| 1600%         | 0.4 ms   | 0.5 ms      | 0.27 M and 0.14 M                   |

Roads cost a frame 0.1 to 0.2 ms at 100% and 200% and nothing that can be measured closer in. Drawn in parts they measure what one drawing did, run against it by turns (9.1 and 9.0 ms at 100% on a busier machine), with 94 more draw calls at 100% and, closer in, fewer triangles than before there were roads: marks out of view are passed over too. The heavy world opens for the first time in 6.4 s in the browser where it took 5.6 s.

**Against PLAN §2:** a road drawn is a one-feature edit and meets its 16 ms on both worlds, the page's share counted. A land stroke on the heavy world, which misses its budget as every stroke there does, takes 44 ms longer with 1,000 roads; a first open takes 0.7 s longer.

**Tests:** 1,224 unit, property and component tests (130 new since settlements: a way over level ground, through high ground and across water, and what any way keeps to; the routes of a derived world, kept and fresh, and a route joined to another, in any order and round a ring; the document's commands with undo, merges and quarantine; a line's dashes; the pack's routes and both styles' lines; the editor drawing, joining, selecting and removing roads; the tool's options and brush, the outline, the canvas by pointer and by keyboard and the View stage's hold, with axe checks; a road under the pointer; lines and marks crossing by name), 59 GPU tests (21 new: lines over the land, dashed, dotted, lifted, under the marks and recolored; the ring round what a road would join; parts drawn again one at a time, passed over out of view, and in the order the scene lists), the scene golden extended to pin the fixture's routes and bridges, the same in Chromium, Firefox and WebKit, and 22 end-to-end tests (1 new: two settlements joined by a road, a trail joined to it, both read off the canvas, one removed and brought back, and a reload).

**Not done, on purpose** (DEFERRED): named roads, a bend dragged or a road drawn again, a settlement that holds on to a road, roads that share a way, cover cleared along roads, a least width for a line on screen and roads on a world's card, ways found off the derive, and lines drawn through fewer triangles.

## Rounder roads, and Measure on the ground (2026-11-26)

Roads read as too sharp and straight (the owner's words). Three looks were rendered beside the roads as they were: rounder bends, rounder bends with a gentle wander, and with more wander. The owner picked the gentle wander (PLAN D77), and it is built as rendered: the scene's fingerprint matched the render's, and after the fixes below the panels differ only where a road keeps off a river's bank and where one corner is now eased.

- **Wide bends.** A corner of a way is rounded over up to 2.5 mm on paper either side of it (it was 0.8 mm), through 16 points, so a bend turns a few degrees from one stretch to the next. A curve that does not fit is tried smaller, six times, down to under a tenth of a millimeter. A curve may not cost more over the ground than the corner it replaces, beyond what a stretch drawn straight may: without that, a wide curve went over the shoulder of a pass, 56 m higher on the test ridge.
- **A gentle wander.** On level ground away from water a way swings aside by up to about 0.5 mm on paper, in bends about 6 mm long with bends half as long and half as far on them: a swing of the plane anchored to the world, as rivers meander, so two roads over the same ground wander alike. It holds at its ends, over and across water and within a lattice step of any water's bank, and eases into its wander over a bend's length from each hold. A point swings less where the swing would climb, so a road keeps to a valley floor and to its pass. A wandered way crosses what the way as found crosses and runs as far afloat, or it does not wander.
- **Measure reads the ground.** Roads say how long they are over the ground, which was the trigger to make Measure do the same (DEFERRED): it says how far apart the places under the ends of its line lie, however high either stands. The line is drawn where it was dragged.
- **Found on the way**:
  - The wander as first built held still wherever water lay within its widest swing. On a map with a river every few millimeters that held most of every road, and where it was free it moved less than a quarter millimeter. It now swings, and holds only where the swung way comes near water, leaves its band or crosses a river, and then swings again.
  - A river's water reaches past its course's middle line. The wander kept clear of the line, so on the widest rivers a road could have wandered into the water. It keeps clear of the bank.
  - A swing stretches a way here and there, up to one and a half lattice steps between points on the fixture, and a line is drawn through points no farther apart than the lattice's so it can follow the ground it is lifted by. A wandered way is drawn through points as close as before.
  - The wider rounding, tried four times, no longer fit its smallest curve into a bend pressed against the edge of its band, and left such a bend sharp: 68 degrees at one point, where the old rounding turned 13 at most. It is tried six times.
  - A test held a road to climbing no higher than a trail on a ridge, but both ran straight over its crest and it passed on a tie. Given room to reach the pass, the road takes it and the trail goes over the shoulder, and the test holds them apart.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, four runs of each, alternated with the commit before; medians):

| World                             | Edit            | Routes, before | Routes, now | In all, before | In all, now |
| --------------------------------- | --------------- | -------------- | ----------- | -------------- | ----------- |
| Archipelago (12 routes)           | First open      | 23 ms          | 24 ms       | 1.67 s         | 1.66 s      |
|                                   | Road drawn      | 2 ms           | 3 ms        | 2.5 ms         | 3 ms        |
| Heavy with terrain (1,000 routes) | First open      | 665 ms         | 792 ms      | 5.78 s         | 6.03 s      |
|                                   | Land stroke     | 40.5 ms        | 56 ms       | 633 ms         | 671 ms      |
|                                   | Mountain stroke | 16.5 ms        | 23.5 ms     | 289 ms         | 301 ms      |
|                                   | Road drawn      | 2 ms           | 2 ms        | 6.5 ms         | 6.5 ms      |

A way takes about 0.8 ms to find where it took 0.7: the wider rounding tries more curves, and the wander reads the ground along each swing and looks for water near every point it moves. A road drawn meets its 16 ms (PLAN §2) as before; a land and a mountain stroke on the heavy world, over their budget before, take 16 and 7 ms more.

**A frame** (3456 x 2234 canvas, M1 Pro, frame cap off; `PERF=1 pnpm --filter web test:e2e magnify`, the heavy world with 1,000 roads, runs alternated, two of each): 9.0 and 9.7 ms before against 9.3 and 9.4 now at 100%, 10.8 and 11.3 against 10.7 and 11.3 at 200%, 7.7 and 6.8 against 7.3 and 7.5 at 400%, and 0.5 at 1600% throughout: no change the runs can tell apart (they varied by up to 0.9 ms between runs this time). Roads are drawn through more points, 61,000 on the heavy world where they had 51,600, most of them in the rounder bends: a frame at 100% draws 2.91 million triangles where it drew 2.82 million.

**Tests:** 1,236 unit, property and component tests (12 new: the wander on level ground, alike on the same ground, kept to a valley floor, clear of a river's bank at two widths, reading water as far as the widest bank, crossing where the way as found crosses, and a property over random strokes on every test ground that it crosses no other water, runs no farther afloat and keeps its points close; bends no higher than the way as found, turning gradually, even against the edge of the band; the pack's wander gentler than a river's meander; Measure across lifted ground), scene goldens updated deliberately for the roads and identical in Chromium, Firefox and WebKit, 22 end-to-end tests.

**Not done, on purpose** (DEFERRED): a road eased round a sharp bend drawn with a narrow brush, where any curve would leave the band.

## M3 review (2026-11-27)

M3's code was reviewed for correctness bugs, as M2's was: read by hand and by a code review, and probed by a random walk of edits on the archipelago (land, water, relief, cover and political strokes, settlements moved, roads added and removed, undos and settings, 40 to a seed), each step derived once with the caches kept and once fresh, and every array of every tile, every line and mark, every place and every route compared. 19 findings, all fixed: every bug from a failing test, the one cost by measuring it, and a flaky test by pinning its case. The worst two were the walk's, in M2's terrain, where every test of a stage kept against fresh had passed.

**Kept is fresh again**

- **Carved ground.** A carved tile was told apart by the water drawn near it, but the ground is cut along every second point of a course, counted from where its water begins. A river whose source moved by one point was cut along other points all the way down, while it was drawn as before: three seeds of six kept tiles up to 5 m off. A tile is now also told apart by the stretches it is cut along.
- **Shore tiles.** A height tile was told apart by the land's mask, which says which cells are land and not where between two of them the shore runs: a coast moved by less than a cell left a tile's shore as it was (one seed of six). DEFERRED had listed the case with none known. A tile is now also told apart by the stretch of coastline it measures its shore from, two words to each bucket of it.
- Together the two cost a land stroke on a typical world 3 to 5 ms, and nothing else measurably. The coastline's words first took 12.6 ms a land stroke on the heavy world, worked out through the general fingerprint; read as plain words, 2.9. **Found on the way**, in that: under the test runner a constant imported from another module and read inside a loop is read through a getter on every pass, so the timings showed a hot loop 6 times slower than it is. Such constants are read into locals before the loop (`WORD_DIGEST`).
- Six seeds of 40 random edits now agree, kept and fresh, to the bit.

**Borders** (PLAN D78)

- **The two sides of a border could take two rivers.** Each territory carried a point onto the watercourse its own outline ran along longest, and the two outlines of one border run along different lengths of water. With two rivers 30 km apart and a border painted between them, the whole strip between them, 24,000 km², was held by no one; where three realms met at a stream's mouth a hole opened, and 515 km² went to the wrong realm. A point now goes onto the watercourse its border runs nearest along, over a stretch about the point that both sides share. Three renders were shown: the borders as they were, this, and ground held twice given to whoever painted it (which left the strip between two rivers to no one, and drew a dark wedge where three meet). The owner picked this one; the fixture's borders moved 56 km² in all, and its scene is the very one rendered, by its fingerprint.
- **Found on the way:** the two sides of a border divided its edges each from its own end, so the same point came out a few bits apart on each, and a place on the water halfway between two of a river's points could round to either: a triangle 2 km by 79 km held twice, in one random border of 3,000. Every edge is divided from the same one of its ends now, and the stretches are averaged in whole coordinate units, so both sides carry the very same points. Of 3,000 random borders between two rivers none holds ground twice or leaves it to no one along the border; near its ends, where the two outlines part, 5 held up to 64 km² twice (DEFERRED, with the corner sliver).

**Roads**

- **Long roads.** A road was read, and found again, by the box round its whole stroke: one drawn corner to corner across a continent was found again (35 to 58 ms) by a stroke anywhere in that box. It is read in boxes along its stroke now: a far-off forest or mountain stroke leaves it as it was, and a change to the ground or the water it crosses still finds it again, as it must. Finding a long road still costs by the box round it (DEFERRED).
- A road let go on a road just removed threw, and its band stayed on screen: only roads still in the world are joined now. A road begun by keyboard stayed half drawn, band and all, when Pan or Measure was taken up. A road stored beyond the world's east or south edge, which only a document from elsewhere can hold, made every derive throw.

**Settlements and names**

- The Settlement tool's faint mark went at every change to the document (a name given, an undo) until the pointer moved, and its cursor said a click would do nothing until the engine first answered, though a click put a settlement. Both say what a click does, at once.
- A name just given could jump back to where an older map stood it, when that map landed after the naming. A name put ahead of the map stands until the map of its own change arrives.
- Where a realm's name stands was kept by its outline alone, though how near the roomiest point it stands is counted on paper; and a name standing where the strokes say, on land too thin to hold it, was kept as if found. It is kept by scale now, and only where it was found.

**Realms, folds and export**

- A founding given up refolded the political layer, up to 31 strokes: the painted fold is held beside the look ahead (`PrefixFold.hold`).
- The shader held eight realm colors where the export's raster drew any number: both draw up to eight (`REALMS.mostColors`). A new realm in a style that lists no realm colors took the color 0, which no style draws: it takes the first.
- Reading the realms from the document went through every stroke once for each realm, on every update: once in all now (about 5.3 to 4.3 ms for 50 realms and 2,000 strokes).
- An island in a pocket that a stroke fills was left a ring of its own inside the land round it, in the fold only (the coast was right). It is one ground with that land now; stored folds are of version 3.
- SVG export wrote ids into attributes unescaped (latent until export ships): they are written as text.
- The areas property failed about one run in 35 (M2's): a vertex one coordinate unit off, where the two cuts it compares round a crossing apart. It holds them to that rounding now, with the counterexample pinned, and passes 4,000 random cases.

**Found after the close-out**, in the warnings the app's tests printed: the open sea's shader was never destroyed. A mesh leaves its shader alive when it goes, so on every land or water stroke, which gives the sea floor another key, the old sea's shader stayed bound to the noise texture for as long as the map was open, and warned in the console as the textures it held were let go. It goes with its quad now (2 GPU tests: a sea floor swapped, and a renderer let go), and the app's tests print no PixiJS warning.

**Logged in DEFERRED, not fixed:** a border's line kept beside a lake or a river's head that comes within 2 coordinate units of it without touching any outline (no case known; working every line out again would cost each land and mountain stroke 1.4 ms on a typical world and about 8 ms on the heavy one), and routes joined round a ring, which only a document from elsewhere can hold. **Checked, no fault:** a way's first and last stretches cannot be impassable, since each runs from an end of its stroke to a lattice point within reach of it.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, two runs of each, alternated with the commit before): a land stroke on a typical world takes 3 to 5 ms more, for the two keys above. Every other edit, and every edit on the heavy world, takes what it did, the new border rule included: a realm's stroke 35 ms on the archipelago and 95 to 100 ms on the heavy world, before and after.

**Tests:** 24 new, and the areas property rewritten: the two keys, each against a fresh derive; the border's two sides on two rivers, at a stream's mouth, midway between two rivers and over random rivers and borders; long roads kept while the ground changes far from their way, and a stroke beyond the world; roads joined only while they are in the world and given up with the tool; the Settlement tool's mark and cursor; names put ahead of the map; a realm's name ground by scale; a held fold; a filled pocket; ids as text; the realm colors' limit and the first color; and the areas property pinned.

## M3 close-out (2026-11-27)

**Exit criteria, held by tests:** a road from A to B threads a pass and bridges the river unaided ("threads the pass" and "bridges every watercourse a road crosses" in `route-items.test.ts`; "takes the pass, though it lies well off the straight line" in `routes.test.ts`). Moving a river moves the border along it, with no slivers ("runs along the river, and along it still once the land has moved it: no sliver is left" in `derive.test.ts`; "follow the watercourse when the land moves it, and leave no sliver between them" in `territories.test.ts`; the two sides of a border carried alike, on one river and between two, in `snap.test.ts`). Two slivers are left, both in DEFERRED, and the owner counts them as meeting the exit: where two borders part within reach of a river, at most 12 km² over 3,000 random paintings, about a tenth of a square millimeter on paper; and near the end of a border between two rivers, where three territories meet, 5 of 3,000 random borders held up to 64 km² twice.

**Against PLAN §2:** a one-feature edit meets its 16 ms on both worlds: an area's stroke, a settlement put and a road drawn take 1 to 6 ms. A regional edit meets its 100 ms on a typical world for a forest stroke (28 ms) and a realm's stroke (36 ms), sits on it for a mountain stroke (about 120 ms) and misses it for a land stroke (about 175 ms); on the heavy world every stroke but those of an area, a settlement and a road misses it, as before. A first open of the heavy world takes about 6 s against 3. The frame at low magnification is 9 to 11 ms against 4 on the heavy world with its realms, settlements and roads, unchanged since roads, with 60 fps held on this machine. Each has its next step in DEFERRED.

**Tests:** 1,260 unit, property and component tests, 61 GPU tests, scene goldens identical in Chromium, Firefox and WebKit (changed once in the review, deliberately, for the borders), 22 end-to-end tests.

**Left of M3:** nothing of its plan. Its tools join the usability checkpoint with M0's and M2's, with two design questions parked for it (a border painted just beside a river, and a road band too narrow to reach a pass).

## Roads told by where they lead (2026-11-27)

A road was told only by the settlements at its own ends: a trail from Holt up to a road read "From Holt", and one between two roads "Trail, 40 km". Roads are now told by where their ends lead, as people name roads, for the towns they go to (PLAN D79, the owner's ask):

- An end at a settlement is that settlement. An end on another road is that road, called by the towns at its own ends: "Holt to the Wick road", "Holt to the Ash–Wick road", "The Ash road to the Wick road".
- A road with no towns of its own is called by the nearest towns it leads on to: the fewest joins away, two at most, never back through the road being told, and eight joins at most, as a signpost names the places a few junctions on. A trail from Holt up a chain of connectors to a road that reaches Wick is "Holt to the Wick road".
- The length is the road's own. A title follows the names and the roads it is made of: rename Wick and the trail reads "To the Holt–Wickham road"; remove the road it joins and it reads "Trail". In the outline such roads now sort among the others by where they lead.

**What it costs** (Apple M1 Pro, Node 26, medians of 15): every road's title is worked out at once, over the roads as numbers, and only when a road or a name changes, never as the pointer moves. A thousand roads, town to town, spurs and connectors: 0.6 to 1.1 ms. Contrived worst cases: a chain of a thousand roads with towns only at its ends, 0.6 ms (6.8 ms before the bound of eight joins); a mesh of 1,024 roads with towns only at its four corners, 3.5 ms (13 ms before it).

**Tests:** 9 new: each kind of end, a road with one town and with two, a trail, the look through a chain and the nearest of a fork, two towns at most, never back through the road being told, a road that is gone and a ring, a loop off one road, the bound of eight joins, a property over 2,000 random networks against a plain search, and the editor following a rename and a removed road; the end-to-end test reads the joined trail's row by where it leads.

## Labels: the type, and the names of settlements (2026-11-27)

M4 opens with the type, then the first names set on the map: those of settlements and sites (PLAN D80). Names are now part of the map, in the scene, on screen and in export, where they were tags of the editor's own.

- **The type, picked from renders.** The archipelago was named with 42 names (realms, a sea, a lake, ranges, forests, rivers, an area and 26 settlements), laid out alike for each of three typefaces and rendered in Ink and Atlas, light and dark, at an ordinary zoom and twice as close: a serif (Source Serif 4), a sans (Source Sans 3) and hand-lettered capitals (Neucha). The owner picked the sans. It ships as **Kiln Sans**: Source Sans 3 cut to four styles (regular, medium, semibold, italic), trimmed to Latin, Greek and Cyrillic, about 75 KB a style, and renamed, as the font's license asks of a trimmed copy. `packages/text/fonts/build.py` makes them from the published fonts; Adobe's notices and the license go with them (THIRD_PARTY_NOTICES).
- **Drawn whole over the terrain** (the owner's call): rendered both ways, a range's name cut where nearer peaks rise in front of it lost most of its first word. A name stands where its mark is drawn, lifted with the ground, and no ground is drawn over it.
- **A text package** (`@map/text`, no DOM): the faces, read with opentype.js; a line of text set one glyph to a character with the font's kerning and letter spacing; each glyph's outline, and its distance field.
- **The engine sets names.** A world's names are part of every derive's input, and the faces are read once in each engine worker. A settlement's or a site's name stands beside its mark, in the first of eight places round it (to its right, above right, below right, to its left, ...) that keeps clear of every other mark and, by 0.8 mm, of every name set before it; a road or water across a place costs it, so a name keeps off them where it can. Names are set by their class's rank, a capital's first, then by id; one with no place clear is not set. Sizes are points on paper, from the style: a capital's name 9.5 pt semibold, a city's 8.5 medium, a town's 7.5, a village's 6.5, a landmark's 6.5 italic, each in the marks' ink with a 0.3 mm halo of their paper. Ink and Atlas set names alike.
- **Kept between derives, by what each reads**: what crosses each place, until a road or water changes near it; and the place a name took, until a mark, a road, water or another name's place changes near it, since names are set in the same order every time. A rename, a settlement put or a road drawn sets again only the names near it.
- **On screen** each glyph is drawn from its distance field (64 px to the em) in one atlas, the halos of all names before the ink of any, so no halo covers a neighbor's ink; colors are uniforms, so another palette uploads nothing. A name whose capitals would stand under 4 px on screen is not drawn and not pointed at, and fades in up to 5 px.
- **In export** each glyph is its outline as a path, the halo a stroke under the fill, and the name is written as text beside it.
- **In the editor** a settlement's name has no tag: its label is pointed at ("Holt, village"), clicked to select it, dragged to move it (the mark keeps the distance from the pointer that the press began with) and double-clicked to rename it; it is left out while its name is typed over it and while the settlement is dragged. The stopgap that kept only the largest 120 marks' names is gone. Other names keep their tags until their labels come.
- **Found on the way**: the upright faces held their kerning in extension lookups, which opentype.js passes over, so every pair kerned by nothing; the build script holds it plainly. The server's build took opentype.js's UMD entry, which has no named exports; it is imported as its ES module build by path. A map prepared ahead of its world's opening is no longer shown after a rename: a name is now part of the map.
- **Kept is fresh, checked harder before it went in.** The property that holds the names kept between derives to fresh ones put every point within 10 mm on paper, in one or two of the 4 mm cells names are looked up in. Spread over 40 mm, with points moved and their classes changed, it found two faults. A change near a name was looked for only in the cells its places cover, though a name set within 0.8 mm of a place bars it: four settlements put one after another left a village's name standing where a fresh derive finds no room for it. And when names are set, which their class's rank says, was not part of what was kept: a capital made a town no longer crowds the city beside it, yet the city's name stayed below right. A change is now looked for within those 0.8 mm, and a name gone or set in another turn is a change where it stood; both cases are pinned as tests. Names are also set afresh under other label rules or in other faces, and the pieces of road and water they keep off are numbered afresh when they are sorted again: on the heavy world the numbers grew by about 1,300 with every land stroke, and a list as long as them was copied at every derive. 40,000 random runs of up to 40 changes, spread from 12 mm to 80 mm, now agree kept and fresh, and the fixes cost nothing measurable (the table is of the code as fixed).
- **Faces that cannot be read**: a failed read was kept, so every derive after it failed and the map stopped following edits until the page was opened again. A failed read is tried again at the next call; until the faces are read, the worker derives the map without names and the page asks for them again with each map.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, which now names every settlement; medians of five):

| World              | Named | Set   | Of a first open | Renamed      | Settlement put | Road drawn   | Land stroke |
| ------------------ | ----- | ----- | --------------- | ------------ | -------------- | ------------ | ----------- |
| Archipelago        | 40    | 40    | 9 ms of 1.5 s   | under 1 ms   | under 1 ms     | under 1 ms   | 2 ms        |
| Heavy with terrain | 1,500 | 1,464 | 44 ms of 6.1 s  | 4 ms (10 ms) | 4 ms (10 ms)   | 5 ms (12 ms) | 8 ms        |

(In brackets: the whole derive.) As first built the names cost the heavy world 16 to 33 ms of every derive, which put a rename and a road drawn over the 16 ms a one-feature edit has (PLAN §2): every name measured what crosses each of its places again. Keeping that, and then the place each name took, brought them to what the table says.

**What it costs a frame** (`PERF=1 pnpm --filter web test:e2e magnify`: the heavy world with its 1,500 settlements named "Settlement 1" on, 1,464 names set, on a laptop-size canvas at two device pixels with the frame cap off; two rounds by turns with the commit before, which agreed to 0.1 ms): names add two draws and 60,000 triangles, since every name's glyphs are drawn at every magnification, and 0.3 to 0.4 ms a frame: 8.9 to 9.2 ms at 100 %, 10.8 to 11.1 at 200 %, 7.3 to 7.6 at 400 %, where the slowest frame in twenty is as before. At 1,600 %, where the rest of the frame takes 0.3 ms, they bring it to 0.8 and the slowest frame in twenty from 0.8 ms to 5.8. That is not their pixels (every fragment transparent, or every quad of no size: the same), nor uploads (none a frame): one frame in ten or so takes 6 to 8 ms, as when the page waits on the GPU, which the uncapped test lets fall behind. With labels hidden it is 0.3 and 0.6. A frame at 60 fps has 16.7 ms; drawing only the names in view is in DEFERRED.

**Tests:** 1,314 unit, property and component tests (45 new: faces, setting text, glyph fields and their outlines; the styles' label rules; names beside their marks, never over another name or mark, by rank, in any order of points, off roads and water, inside the world, lifted with the ground; kept and fresh over random edits that put, move, rename, remove and change the class of points spread over many cells, and in the two cases that found; set afresh under other rules and in other faces; road and water numbered afresh as they come and go; faces read again after a failed read; names through the derive and the stored scene; names in export; labels in the editor, pointed at, dragged, renamed and too small to point at), 68 GPU tests (7 new: ink, halo, over marks, lifted, too small to read, left out while renamed, recolored without uploads), the scene golden extended to pin the fixture's seven labels and identical in Chromium, Firefox and WebKit (the rest of the scene the very same, bit for bit), 23 end-to-end tests (the settlement test reads a name off the canvas and points at it).

**Next in M4:** rivers' names, with named roads (done: see below); then the names of areas (the land, seas, lakes, ranges, forests, areas, realms), curved along each; then overrides, peak patches and the exit check.

## Rivers' and roads' names (2026-11-28)

Rivers' names now run along their courses, and a road may have a name of its own, set along it (PLAN D81). Both replace their tags in the editor.

- **The look, picked from renders.** The type sheets' map was rendered with five named rivers and six named roads in three looks, in Ink and Atlas, light and dark, at an ordinary zoom and close: names beside their line, names spaced out along it, and names over it. The owner leaned to the spaced one; on my advice rivers are spaced out (7.5 pt italic in the water's ink, 0.3 em apart) and roads compact beside theirs (6 pt in the marks' ink), so spacing tells water from all else. A river's name closes its spacing up to 0.1 em where its course has no room for it spaced, before it gives up. The water's ink is a role of its own in both styles and schemes, the blue the type sheets showed.
- **The engine sets names along lines** after every name beside a mark. A line is walked in even steps and eased; its stretches that hold the name are scored by how far they stray from straight, how steep they run and how far they lie from where the name holds on (a river's seed, a road's middle); the name is laid along the first that keeps it clear of every mark, every name set before it and its own line, and that no road or other water crosses, else the first that keeps it clear. It reads left to right, never upside down, above its line and else below, follows no bend tighter than 3 mm across, and a long line has it again every 120 mm. A river's name runs only where its course is drawn over land.
- **Kept between derives**: each river's line while its course, the coast and the tilt stand; each road's while its drawn line does; each line's stretches walked and scored while the line is the very same; and the names set along it while nothing near the line changed (a mark, a name beside one, a road or water, a name along another line set before it), as names beside marks are kept.
- **Named roads.** A route may point at an entity of type `route` (DATA_MODEL §4.3, §4.4): `nameRoute` makes the name and the link as one undo step; a road's name is renamed as any, taken off by typing none (the road stays) and goes with its road. Reads are tolerant: a link that cannot be read, to a name that is not there or to one another road has is quarantined by itself, and a road's name no road holds is quarantined. In the editor a road is named from its row in the outline (a pencil, or F2) or by renaming it; its name heads its row, and a road that joins it is told by it ("Holt to The King's Road").
- **In the editor** a river's and a named road's names have no tags: a name is pointed at by its glyphs, each turned the way it runs, so a click beside a slanting name meets nothing; a click selects its river or road, a double click renames it, and its label is left out while its name is typed over it.
- **Found on the way**: a river's name was set out at sea, where its course runs on unseen past its mouth: names keep to the land now. Spaced names let a road run between their letters, each letter clear of it: a name now keeps the whole strip it runs along clear. A line drawn right to left set its name elsewhere than one drawn left to right: lines are walked from their left ends. A name with nowhere it holds on went to the first stretch from its line's start: it goes to the middle. Dragging a line's name is logged in DEFERRED: it could mean sliding it along its line, an override, or pointing a river's name at another river.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, which now names every seeded name, rivers among them, and one road in four; medians of five):

| World              | Along lines | Of a first open | Renamed      | Settlement put | Road drawn   | Land stroke |
| ------------------ | ----------- | --------------- | ------------ | -------------- | ------------ | ----------- |
| Archipelago        | 3           | 17 ms of 1.5 s  | under 1 ms   | under 1 ms     | under 1 ms   | 4 ms        |
| Heavy with terrain | 52          | 73 ms of 6.4 s  | 7 ms (13 ms) | 8 ms (14 ms)   | 7 ms (14 ms) | 16 ms       |

(Labels in all, and in brackets the whole derive.) As first built, setting names along lines afresh on every derive put the heavy world's one-feature edits at 20 to 24 ms, over the 16 ms they have (PLAN §2); keeping each line's stretches scored brought them to 16 to 18, and keeping the names set along a line while nothing near it changed, to 13 to 14. The frame is as measured for settlements' names: the frame test's world names no rivers or roads.

**Tests:** 1,345 unit, property and component tests (31 new: names along a straight line, either way it was drawn, up a slanting line, closing their spacing up and giving up, none too steep, round a corner and on one leg of it, repeated on a long line, off a mark on the other side, clear of names before them, off a road across them, alike in any order, over random lines and marks never over a mark, a name or their own line, and kept and fresh over random changes of lines, names, marks, roads, names beside marks, spacing and rank; a river's course on land; rivers' and a road's names through the derive, kept and fresh; road names named, renamed, unnamed, removed with their road, refused, read tolerantly and over random runs; the styles' line names and the water's ink against its halo and every ground; a glyph turned in export; titles by a road's own name; a road named from the outline; a river's name pointed at and renamed), 69 GPU tests (1 new: a glyph turned up the page), the scene golden extended to the fixture's two named rivers and named road and identical in Chromium, Firefox and WebKit, 23 end-to-end tests (the roads test names its road from the outline).

**Next in M4:** the typefaces (done: see below), then the names of areas, curved along each, then overrides, peak patches and the exit check.

## Typefaces (2026-11-28)

A world's names are now set in the typeface it chooses, of the three the type was picked from (PLAN D82, the owner's ask): the sans (Kiln Sans, the default), a serif and a hand-lettered one, chosen as color is.

- **The faces.** Kiln Serif is Source Serif 4 at its default optical size, in the same four styles as the sans; Kiln Hand is Neucha, which has one style that every role takes, so its names are told apart by size and color. `packages/text/fonts/build.py` now makes all three, each trimmed to Latin, Greek and Cyrillic and given what it lacks of those from Source Sans 3 (262 characters for Neucha, most of Latin Extended and all of Greek; 21 rare ones for the serif), and keeps each face's own kerning, which a merge had hidden from opentype.js. Rebuilt, Kiln Sans comes out the very same in every outline and metric. Their licenses and notices are in THIRD_PARTY_NOTICES.
- **Per world.** The typeface is kept in the world's metadata (`setWorldTypeface`, one undo step; a value this app lacks reads as the sans). A style's rule asks for a style of the typeface (regular, medium, semibold, italic), and the engine sets names in the world's, so a switch sets every name again in it. Both label caches start over under another typeface.
- **In the top bar**, beside Color and for those who edit, three buttons each show an "Aa" drawn from its own face's outlines, the world's own pressed; named Sans, Serif and Hand-lettered for screen readers and in their tooltips.
- **Faces load a typeface at a time**: the world's own when it opens, another when it is chosen, and only the regular of the others for their buttons; each file is read once, wherever. They stay TTF: opentype.js reads no WOFF2, and compressed by the server the nine files come within about 35 KB of WOFF2 (284 KB against 250).

**What it costs:** a world in the sans fetches what it did; one in another typeface fetches its own instead, the serif about 146 KB compressed and the hand-lettered 33 KB, plus the regular of the others for their buttons. A switch sets every name afresh, about what the labels stage takes on a first open (PROGRESS above).

**Tests:** 1,362 unit, property and component tests (17 new: every face of every typeface read and its metrics, the hand-lettered face one face for every style, Latin, Greek and Cyrillic in every face, weights in each typeface that has them; the world's typeface stored, undone, refused, read tolerantly and converging; names set in each typeface and the same kept as fresh across switches; a face's letters drawn from its outlines; the toggle pressed, clicked, undone, from the keyboard and with axe; faces read a typeface at a time, once), 69 GPU tests, the scene golden unchanged in Chromium, Firefox and WebKit, 24 end-to-end tests (1 new: a typeface chosen in the top bar, undone and kept across a reload).

## Areas' names (2026-11-28)

The names of areas are now set across them (PLAN D83): the land's, seas' and lakes', ranges', forests', areas' and realms'. With them every name the map holds is a label, and the editor's tags are gone.

- **The look, picked from renders.** The archipelago was named with 50 names, three realms, two seas, a lake, a range, forests, hills, islands and an area among them, and rendered in three looks in Ink and Atlas, light and dark, where a world opens and closer: names on one gentle arc, names following the shape of their area and spread wider, and bold names. The owner took my recommendation, the arcs. Land's names are spaced capitals with a halo of the paper, a realm's and an area's in a softer ink (`area-ink`, a role of its own in both styles and schemes); water's are italic in the water's ink with a halo of the shallows, which keeps a name clear of the deep where that is nearly as dark as the ink.
- **Across the area, on one arc.** The area is laid on a grid of square cells (128 across at most, a tenth of a millimeter at the finest) with an exact distance transform. A name runs through the corridor of room deep enough for it along the way the area lies longest (the long axis of those cells, held to its style's steepest), on a parabola whose bend its style holds to a share of its length, spaced out over a share of the area and sized by how large the area is, in half points between its style's least and most. Each way, spacing, slide along and shift across costs what it strays, and the cheapest that keeps the name inside its area and clear of every mark and name set before it is taken; a small area's name runs on past its ends by its style's share, and one with no room is not set. A sea's area is the water within its name's reach.
- **The largest first** (the owner's call, on names "crowded out by smaller labels, e.g. realm ones" as the map is seen from afar). A sea's, a realm's and a land's names lead: they are set before every other name, which keeps clear of their glyphs (not their bounds, which for a name on an arc bar far more of the page), so they hold the middle of their areas. Set last, as rendered for the pick, Vellard's name took its realm's low corner and left The Long Heath, an area inside it, no room; set first it takes the middle, the names round it find theirs, and all 50 are set.
- **Off roads and water.** Seen in the app once realms' names came first: Kestria's ran along The Long Road, the road threaded through its spaced letters, and the road's own name found no room. A name across an area now takes the cheapest placement where road and water inside its glyphs come to no more than two and a half times as long as the name is tall (a crossing or two, not a line along it), else the cheapest clear. The roads and water every name keeps off are gathered once a derive, before any name is set, so every stage reads the same and sees the same changes.
- **Kept between derives**: an area's room while its ground stands (for a sea, the coast within its reach), and its name while nothing it read changed: the marks, names, roads and water near every place it tried, and the ground under every line it tried.
- **In the editor** an area's name has no tag: its label is pointed at by its glyphs, clicked to select it, double-clicked to rename it and dragged as its tag was (a seed's name pointed at another thing of its type, a zone's or a polity's put elsewhere on its ground), the name taken along shown at the pointer. A double click on an area whose name is too small to draw renames it all the same, and on a thing with no name names it, as a click does.
- **Double clicks made sure** (the owner's ask): a double click's clicks are worked out in the engine and could be answered after the rename it starts, which they then undid. A click's answer is taken only while nothing newer has been asked.
- **Looked at again, at the owner's ask**, in the app with the archipelago imported, light and dark:
  - _The outline of what is selected_ was drawn over every name and mark: a forest's ran through the name and mark of the city at its edge, a river's through the town on it. It is now drawn over the lines and under the marks and names, which stand whole on it; snaps, the measure and the brush stay over everything.
  - _The field a name is typed in_ opened at its seed or its mark: a lake's 40 px from its name, the capital's to the right of its mark, over a village, though its name stood to the left. It now opens over the label it replaces, centered where the name was read; a name with no label is typed where it was before.
  - _The hierarchy_ reads in order: realms' names lead by size and spacing, then the capital's and the cities', the ranges', forests' and lakes', rivers' in the water's ink, towns' and villages', roads' last. The one fault was Kestria on its road (above).
- **Found on the way**: the property that holds clipping near a stroke to clipping the whole layer failed about one run in two, from before this work (its failing seeds fail at the last commit too): a brush stroke drawn out and back leaves a sliver of three points, which clipping the whole joins into the ring it touches while clipping near leaves it be, the very same points grouped otherwise, far from the stroke. Its allowance now takes that in, and the case is pinned. A palette in the renderer's GPU tests lacked the new ink.
- **Moved to the overrides**: the handle for how far a sea's name reaches, which needs its own command and keyboard path (DEFERRED).
- **Kept is fresh**, checked beyond the per-stage properties: two random walks of 30 edits on twelve seeds (land and water, relief and cover, realms painted and their names put, zones' names put, settlements put, moved and given another class, roads drawn, names changed and taken off, typeface and style switched, undos) agree kept and fresh at all 360 steps.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, which now names every zone and realm, with the heavy world's one-feature edits taken again fifteen times by turns with the last commit; medians):

| World              | Across areas | Of a first open | Renamed      | Settlement put | Road drawn    | Land stroke |
| ------------------ | ------------ | --------------- | ------------ | -------------- | ------------- | ----------- |
| Archipelago        | 21           | 111 ms of 1.7 s | under 1 ms   | under 1 ms     | 1 ms (5 ms)   | 13 ms       |
| Heavy with terrain | 160          | 581 ms of 6.9 s | 8 ms (14 ms) | 9 ms (15 ms)   | 10 ms (17 ms) | 89 ms       |

(Labels in all, and in brackets the whole derive.) Names across areas cost a first open their rooms and their tries, about 3.5 ms a name set afresh: half a second on the heavy world, whose first open takes 6.9 s against 6.3 at the last commit. A one-feature edit keeps them and costs about a millisecond more than at the last commit, which took 14 ms for a rename, 12 to 15 for a settlement put and 16 to 17 for a road drawn: the road was at the edge of the 16 ms it has (PLAN §2) before them. As first built they cost every derive 3 to 4 ms more, kept or not: each derive drew every mark and every name set before (1,500 and 1,600 on the heavy world), and set a name afresh wherever road or water changed anywhere it had tried. Marks and names are now drawn only for a name set afresh, and a name reads only the roads and water under the placements it measured. A land stroke sets afresh the names of the land and seas whose coasts it moves: 89 ms of 831. The frame is as it was (`PERF=1 pnpm --filter web test:e2e magnify`, two rounds by turns with the last commit, which agreed to 0.1 ms): the frame test's world names its twelve realms, and the outline of what is selected draws nothing at rest.

**Tests:** 1,408 unit, property and component tests (46 new: the room in an area, exactly as a look at every cell finds it, with holes and a sea's round, and the corridor through it; names across areas level along a long area, inside it by their inset, along the way it lies and no steeper than allowed, on one arc, sized by it, running past a small area's ends, as near where they hold on as it lets them, lifted with the ground or at the water's level, clear of every mark and name and of one another, alike in any order, kept and fresh over random changes, off a road along them where there is room, across a road across them, along one where nothing else holds them, and kept and fresh as roads come and go; the largest names first, with names beside marks and along lines clear of their glyphs and not their bounds as they come, go and move; names across areas through the derive, kept and fresh as land, names and realms change; the styles' names of areas, and the area ink against its halo and every ground; a sliver far from a stroke grouped otherwise by the whole clip; areas' labels pointed at, clicked, renamed in place and dragged, and a field over the label it replaces; a double click answered after its clicks, on a thing with no name, on what lies under a named thing, and where a name is too small to draw), 71 GPU tests (2 new: a mark and a name whole over the outline of what is selected), the scene golden extended to the fixture's areas and realms and identical in Chromium, Firefox and WebKit, 24 end-to-end tests (rewritten where they pointed at or dragged tags: a forest's, an area's and a realm's names pointed at, renamed and dragged by their labels).

## M4 review (2026-11-28)

M4's code so far (the type, and the names of settlements, rivers, roads and areas) was reviewed for correctness bugs, as M2's and M3's were: by a code review, by hand, and by a random walk of edits on the named archipelago (names given, changed and taken off, settlements moved and put, seeds moved, strokes of every layer, names put elsewhere, the typeface and the style switched, roads drawn, undos; 40 to a seed, eight seeds), each step derived once with the caches kept and once fresh, and every label, tile key, line, mark, place and route compared. The walk found nothing: kept and fresh agree at all 320 steps. The review found 15 things and the read by hand one more: 13 are fixed, each bug from a failing test, 2 were measured and left, and 1 is logged, with what is left of another.

**In the editor**

- **A double click with the Settlement tool lost its rename.** Each of its two clicks asked the engine where a settlement would stand there, and each answer, coming after the double click, put a settlement to name in place of the name being typed. The newest thing asked for wins now, as it does with Select.
- **A click on a name could not reach what lies under it.** On a label, what the name stands for was found twice, by its label and as the ground there, so a second click took the same thing again: a realm under a forest's name was out of reach from the name. Each thing is found once.
- **A name could be typed in a field off the canvas.** Another name is typed over the label, and a label may lie far from where its name holds on (a land's holds the middle of its land, a river's the straightest stretch of its course). From the outline's pencil the map went to where the name holds on, and the field opened wherever the label was. The map now moves, no farther than it must, to bring where the name is typed into view. And a road's first name was typed at the middle point of the stroke the road was drawn with, which its way passes by wherever the stroke has a corner (by 44 km in the test): it is typed halfway along the road as it is drawn.
- **A first name being typed for a road outlived the road.** Once the road was gone, or named, by an undo or another's hand, giving the name threw. The typing is let go with the road, and goes over to the name the road has got.
- **Every move of the pointer with a settlement in hand laid the labels out for drawing again**: the names whose labels are hidden were a new set at each read. They are one set while they are the same names.

**Kept is fresh, and every browser alike**

- **A map with no names could be kept for good.** The faces were left out of what a stored scene is told by, so a map derived while its faces could not be read, with no name on it, was stored, and then shown in place of the named map at every later open, until an edit. A scene is now told by which faces were at hand. A road's name was not part of that either (no case yet: a name moves between roads only with a change to the names).
- **Road and water across a name's place were measured in the order they were filed.** The measure was a sum of fractions, which hangs on its order by its last bit, and a kept index files what comes later last: a property over random roads found kept and fresh a bit apart after 23 cases, enough to count a crossing more or less where the length falls on a whole unit. They are counted in whole steps (2^20 to the unit) now, and a sum of whole numbers is the same in any order.
- **What earlier names cover was kept across a change of tilt** by the names beside marks alone (found by hand): under another tilt a kept cache barred the place a realm's name had been drawn at. It starts over with the rest, as the other two caches did.
- **Curves were cut into pieces counted from `Math.hypot`**, which engines may round apart, so two browsers could cut a glyph differently and box its ink differently. `Math.sqrt` is rounded alike everywhere.

**Cost and tidying**

- **Glyph fields in half the time**, byte for byte the same: a pixel is measured against the segments in the cells near it, as wide as the field's spread, since none farther off can say anything of it. The Latin letters take 18, 25 and 31 ms in the sans, the serif and the hand-lettered face, where they took 35, 55 and 68 (`pnpm --filter @map/text perf`, new).
- One writer of a glyph's outline as path data (`pathData`, for export and for the typeface buttons), one `rgb` in the renderer, one `grown`; the counts in the flattening and the fields are named.

**Measured and left:** the worker reads a world's faces before it derives, and the typeface buttons read the regular face of the other two typefaces. A face parses in 2 ms (5 the first time) and a button's letters are drawn in 0.1 ms, so neither holds anything up that is felt. **Logged in DEFERRED:** the three label caches' record of what changed, written three times over; glyph fields made off the page's thread.

**Tests:** 13 new: the Settlement tool's double click with late answers; a second click on a label; the rename field brought into view; a road's first name typed on the road; a road gone or named while its first name is typed; the hidden labels as one set; a scene told by its faces and by its roads' names; the crossings measured the same however gathered (a property) and to the nearest step; names beside marks kept as fresh across a tilt; curves cut without `Math.hypot`; a glyph's field byte for byte.

## Edges of relief and cover (2026-11-28)

The border of mountains and of the other drawn terrain (relief, cover) read too smooth, and so did the outline of one selected (the owner's words): both were the brush's own outline, a capsule with straight sides. Three looks were rendered beside the map as it was (soft, natural, rugged), and the owner picked the rugged one, since the outline of the land already follows a similar pattern (PLAN D59, rewritten). It is built as rendered: the scene's fingerprint equals the render's.

- **A natural edge.** The edge of each relief and cover stroke moves inward by fractal noise anchored to the world, by as much as the stroke's corridor allows: up to 0.65 of it, 3.9 mm at most, in bays about three times as long as they are deep with detail down to 0.8 mm on a craggy line. Below a corridor of 3 mm the share shrinks with it, so a thin stroke keeps nearly all of its shape. Nothing moves outward, and a stroke of roughness 0 keeps exactly what it painted. So `corridor` and `roughness`, which area strokes stored and ignored, now mean for a range and a forest what they mean for a coast: a fine brush paints a faithful edge, a broad one a ragged one (DATA_MODEL §4.2).
- **Classes nest**, relief by level and cover in the pack's order: each is roughened together with all above it and keeps what those leave. A range's edge is as rough where it rises out of hills as where it meets the plain, and the hills take the ground it gives up, so classes that share a boundary still meet with no bare gap.
- **The roughened area is the area.** The ground rises and the cover fades in from it; a name holds on to it, is pointed at over it and set across it; and what is selected is outlined along it, so the outline is the edge that is drawn. The surface's own inward wander, of the ground and of the cover, is gone with its pack and style values: the outline carries the edge.
- **Local and kept.** A point of an edge moves by where it lies, which way the edge runs there and the strokes beside it along the edge, so a stroke changes an edge only where it lies; a ring is moved again only where a stroke changed it, and a class whose area comes out as it was is the very object it was.
- **Found by the walk, and fixed:** a random walk of edits heavy on relief and cover strokes (every class, five corridors, some painted exactly), kept against fresh, differed at one seed's 33rd edit, in 19 tiles. Where an edge of one class crosses an edge of another exactly at a point of either, the clipper writes the crossing's source into the very point it was handed, and the points it was handed were the fold's own: joining a class with those above it changed which stroke some of the fold's points belong to, so the next roughening of the same fold moved those edges by another stroke's corridor. The fold is given to the clipper as a copy now, and stays what it was. The folds themselves are not open to it: kept through undos they have the sources fresh ones have (2,000 random cases each, area and surface). Thirteen seeds of 40 such edits now agree, kept and fresh, at every step.

**What it leaves of a stroke** (the brush-fidelity measure, five brush sizes at four zooms): cover on 76% of a stroke at the least and relief raised on 65%, where they were 73% and 67%, with nothing outside a stroke in any; PLAN D59 holds them to 70% and 55%. A stroke of the default brush where a world opens, the one most roughened for its size, keeps cover on 76% of itself where it kept 85%. A small area holds a long name less easily for it: a forest 12 mm across no longer holds an eight-letter one.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, two runs of each, before and after): the areas stage takes 8 to 13 ms more a relief or cover stroke on a typical world and about 20 ms more on the heavy one, and the cover and the heights take less without their wander. On a typical world a forest stroke takes 20 ms where it took 28 to 29, a mountain stroke 129 to 133 where it took 119 to 127, and a first open 1.6 s where it took 1.75. On the heavy world a forest stroke takes 122 to 126 ms where it took 115 to 120, a mountain stroke 313 to 317 where 310 to 312, and a first open 5.9 to 6.0 s where 6.3 to 6.6. Roughening only the islands a stroke touches is logged in DEFERRED.

**The golden** is updated deliberately. On the fixture one bridge is gone: rivers run by the ranges' new edges, and a road crosses one fewer. Worlds' cards are drawn again (the pictures' version is raised).

**Tests:** 11 new for the edge (inward and never outward, by no more than the most; rough along one edge; an exact stroke kept exactly; a thin stroke nearly whole and a broad one ragged; nothing where nothing was painted and no ground to two classes, a property; a class rising out of another with no bare ground between; an area the same whatever is painted far from it, and the very object from a kept cache; an edge moved only where a stroke lies; kept as fresh stroke after stroke and after an undo, a property; what was painted left as it was, so the same fold roughens the same again, a property; made again under another scale, seed or order), the cover's tests and the foothills' limits set for an edge with no wander after it, the scene golden. The canvas tests paint their small forest exactly, and the end-to-end tests point 8 pixels inside a forest where they pointed 3 pixels inside the brush's edge: both stood on ground an edge may now give up. In all, with the review's: 1,432 unit, property and component tests, 71 GPU tests, the scene golden identical in Chromium, Firefox and WebKit, and 24 end-to-end tests.

## Small names (2026-11-28)

The names of small ranges, forests and roads are now set where they were left out (the owner's ask: "find a way to accommodate labeling smaller roads/forests/cover/relief", "maybe depending on the zoom level"). Built as rendered: the build sets every name of the sheet's map as the render did, label for label.

- **The look, picked from renders.** Four forests 6 to 20 mm long, a crag, hills, a small range, a wood, and three short roads between villages were named on the archipelago and rendered where a world opens and closer, three ways: names that shrink to fit inside their area, down to 3.5 pt; names that keep their size and run on past their area's ends; and both, shrinking to 5 pt and then running on. Of the eleven names the map set four; the three ways set ten, nine and ten. The owner picked both, on my recommendation: small names show as a view comes close enough to read them, which is the zoom the owner asked after, printed type stays at 5 pt or more, and it goes on from what names of areas did already, sized by their area and running on past a small one's ends.
- **A range's or a forest's name** (of mountains, hills, lowland, forest and woodland) with no room inside its area at its size is tried again at 0.85 of it, in half points, its spacing let close up to 0.05 em, down to 5 pt: a forest's 6.5 pt name at 5.5, hills' 6 pt at 5. Each of those keeps inside its area; at the last, the name is tried once more running on past the area's ends, straight, its glyphs free of the area's edge, up to eight times the area's length past them. So a name that ran on past a small area's ends at its size, as Greywood did at 6.5 pt, is set inside at 5.5 pt now, and shows from closer.
- **A road's name** with no room at its size is tried at 0.85 of it, down to 5 pt (a road's 6 pt at 5.1), and may run on straight past either end of its road by 8 mm, so a short road between two villages keeps its name where their names leave it room: one of 10 mm takes its name at 5.1 pt; one of 8 mm between two named villages still has none.
- **Lakes and islands** took the same rule after (the owner's call, so every small area's name shrinks with it before it spills: a small lake's italic name, in the water's ink with a halo of the shallows, no longer runs out over the shore at full size). Rivers, seas, realms and areas keep their names as they were; the styles say which classes shrink (`smallest` for areas, `smallestPt` and `runOnMm` for lines; PLAN D81, D83). Set alone, a lake's or an island's name comes out as a forest's does (a long one at 5 to 5.5 pt in a round area 5 to 12 mm across); the fixture's names are as they were.
- **On screen**, a name whose capitals would stand under 4 px is not drawn, as before, so a small name appears as the view comes closer to it; in export every name is drawn at its size.
- **Names the rough edges took, given back.** Rendering the candidates showed the map setting three of the eleven names, not four: a range's or a forest's name was laid out inside its natural edge, whose bays pinch the room a line through the area has, and a forest 20 mm long and 8 across lost its name. A range's or a forest's name is now laid out in its area as painted, cut to the land (PLAN D59); the natural edge is still what is drawn, pointed at and outlined. The cut of a painted region is kept while the region and the coast inside its bounds stand, and is made against that coast alone. As first built, every named forest and range was cut against the whole continent's coast whenever its layer or any coast changed, about 8 ms a cut, which took a forest stroke on the heavy world from 122 ms to 191; and the first build gave a forest painted across a strait one ground for both its pieces, so a name on the second island was set across the first island's piece. Both were found before it went in.

**Kept is fresh:** properties hold a painted region's ground, kept or cut afresh, to lay out the very same room as the coast changes near it and far from it; names of areas that shrink, in areas down to 4 mm across, and names of roads that shrink and run on, crowded by marks and names past their ends, kept and fresh over random changes. Two random walks of edits on the named archipelago, eight seeds of 40 each, agree kept and fresh at every step: one before small names, on the painted ground (150 cuts along a shorter walk), and one after.

**What it costs** (Apple M1 Pro, Node 26; `pnpm --filter @map/engine perf`, three runs by turns with the last commit, the last two of each given): on the heavy world a forest stroke takes 125 to 127 ms where it took 120 to 123, a mountain stroke 315 to 317 where 309 to 310, a land stroke 786 to 793 where 769 to 777, and a first open 6.0 to 6.1 s as before; the labels stage takes about 5, 2, 25 and 50 ms more of them. A rename, a settlement put, a road drawn and an area stroke cost what they did, and nothing on the archipelago moved measurably.

**Tests:** 16 new: a painted region's ground (each piece the sea cuts its own, its clearings and lakes, whole where no coast runs through it, none where nothing is painted, kept while the land in its bounds stands, and kept as fresh over random coasts, paint and points: a property), names of areas that keep their size where they fit, shrink inside a small area in half points, run on straight at their smallest and are never smaller, names of roads that shrink and that run on by no more than their style says, kept as fresh past a short road's ends (a property), a forest's name the rough edge no longer takes, a small forest's and a short trail's names through the derive, and the styles' small names; the kept-and-fresh properties of names across areas and along lines now take in classes that shrink and roads that run on. The scene golden is unchanged by small names; the painted ground gives the fixture's range its name back as it stood before the rough edges (8 pt, where it stood, where it had been set at 7.5 pt 7 mm away) and moves its forest's name 0.7 mm.

## A village's name beside a realm's (2026-11-28)

The owner saw a village whose name was gone beside a realm's name. A sea's, a realm's and a land's names are set before every other name (they lead, the owner's call of the morning), and a settlement's name is tried in eight places round its mark: where a realm's spaced letters settled beside a village's mark they covered all eight, and the village's name was not set. On the archipelago, with a village put at every point of a 1 mm grid round each realm's name, 12 spots of 1,225 lost the village's name by Vellard's, 5 by Ormondy's and none by Kestria's.

- **Picked from renders.** Two ways were rendered at two of those spots, beside the map as it was: the realm's name moving to leave the village a place, and the village's name taking one of eight more places 1.5 mm farther from its mark. The owner picked the first, as I recommended: a village's name stays beside its mark, where one set farther out among villages can read as a neighbor's.
- **A leading name leaves each name beside a mark a place.** A placement of a sea's, a realm's or a land's name that would take a settlement's or a site's name the last of its places (of those no other mark bars and no name set before covers) is passed over for the next; with no other, the name takes the cheapest it had. On the grid no village loses its name now. At the spots rendered Vellard's name moved 5.7 mm and Ormondy's 5.5 mm; where no village's last place is at stake nothing moves, and the fixture's names are as they were.
- **Names beside marks in two steps.** Their places round their marks are worked out first, kept between derives as before, so the largest names can leave them one; then they are set. The largest names look at those places only as they are set afresh near them. A largest name is set afresh for a name beside a mark only where it passed over a placement for that name and the name's places came, went or changed, or where it would now take the last of a changed name's places: a village renamed near a realm's name moves nothing else.
- **Built as rendered:** at all 3,675 spots of the grid round the three realms' names every label's key is the prototype's.

**Kept is fresh:** the property that holds names across areas kept and fresh over random changes now takes in names beside marks that come, go and move, and finds a cache that misses them at once; 148 spots of the grid, derived with the caches kept and afresh, agree; and a random walk of 320 edits on the named archipelago agrees kept and fresh at every step.

**What it costs** (Apple M1 Pro, Node 26; the heavy world's one-feature edits taken fifteen times by turns with small names alone, two rounds, and `pnpm --filter @map/engine perf` three runs by turns): a rename takes 15 to 16 ms as it did, a settlement put 16 where 15, an area stroke 16 where 15 to 16, a road drawn 20 to 21 where 19 to 20; strokes and a first open cost what they did, within what runs differ by. As first built a rename took 21 to 22 ms: every derive sorted all 1,500 names beside marks into cells for the largest names, and a village renamed anywhere near a realm's name set that name afresh. They are sorted only as a largest name is set afresh, and the name is set afresh only as the bullet above says.

**Tests:** 4 new: names across areas that leave a name beside a mark a place where their area has room, that are set where they would be where every placement leaves none, and that leave be a place past the world's edge; and the village by Vellard's name named, kept as fresh, through the derive (failing before). The property of names across areas, kept and fresh, now has names beside marks coming, going and moving. The scene golden is unchanged.

## Finding a name (2026-11-28)

A name is now found by typing part of it (PLAN D84; the owner's idea of the morning, taken up while a timing ran): on a map of hundreds of names the outline's list is long to look down.

- **A Find button in the top bar**, beside the stage's panel, in every stage and where a world is only viewed, and its key, Command F (Ctrl F elsewhere), named in its tooltip as every shortcut is. The key is the editor's only while nothing is being typed: in a field the browser's own find still works.
- **A field over the map**, shadcn-svelte's Command in a dialog (added with Input Group, which its field is built of; the group's textarea part, which nothing uses, left out). As letters are typed it lists the names on the map that hold them, each beside what it names, as their rows in the outline read: whatever their case and accents ("ale" finds Ålesund), a name the letters make whole first, then names they begin, then names where they begin a later word, then the rest, each by name; eight at the most. Arrow keys move through them; Enter, or a click, selects what the name names and brings it into view (a road's name by its road), as its row in the outline does, and puts the field away. Escape puts it away too; it opens empty.
- **Not listed:** a name whose thing is gone from the map. The outline gathers those under Unplaced, with what to do about each.
- **Looked at in the app**, light and dark: the button and its tooltip sit with the top bar's others; a result first read with what it names pushed to the middle of its row, by the item's own check mark kept for lists that check things, and now reads as the outline's rows do. The field's colors were measured once it had faded in: read mid-fade, every color is the page's blended in.

**Tests:** 11 new: the matching (case and accents, the order of answers, words after any mark, ties, nothing typed, at most eight, and a property: every name is found by any part of it, and only names that hold it); the field (names listed with what they name, none for what no name holds, chosen from the keyboard and brought into view, chosen by a click, opened again empty, and no accessibility violations shut or open); and end to end, a forest's name found by its key and from the top bar in another stage.

## Overrides (2026-11-28)

A name may now be hidden, sized and put by hand (PLAN D85), each part of its label record, one undo step, and read on its own (DATA_MODEL §4.7). With it, the top bar, the tooltips and Find were cleaned up, a double click renames what it is on, and small names lost the boxes round their letters (all on the owner's asks of the day).

- **Put by hand.** A settlement's or a site's name is dragged round its mark and snaps to the nearest of its eight places; with Alt it stands right where it is let go, kept as an offset on paper. A river's or a road's name slides along its line. While a name is dragged the engine answers where it would stand (`nameHeldAt`), by the very functions a derive uses, and draws it there: the preview is the result. One question is out at a time, each answer shown as it comes, so a slow answer never leaves the preview standing still while the pointer moves on. Dragging a mark still moves its settlement, and the name keeps its side.
- **Set first, the rest clear of it.** A name put by hand is set before every other, whatever is there, and every other name keeps clear of it. A long river's repeats keep apart from it, at its size. Over 3,240 nudges on ten crowded maps (52 settlements and every other name), 57 % moved no other name, 90 % none farther than 5 mm, and the farthest moved 26 mm: a neighbor pushed aside and the one it pushed. A property holds every nudge within 40 mm.
- **Hidden and sized.** A hidden name is set nowhere and bars nothing; the outline marks it with an eye, and Find lists it, so it can be shown again. A name's own size is scaled from 50 % to 200 %; one that shrinks for room shrinks from there.
- **Default placement** for every kind of name: a mark's or a line's name places itself again, a zone's or a polity's stands where its ground is roomiest, and a land's, a lake's, a range's or a forest's is moved there (its seed goes to the roomiest point the engine finds). A sea's name has **Default reach** instead: its reach is set by a handle on its edge, dragged or moved by the arrow keys, 6 to 160 mm on paper.
- **The bar.** Over the selected name, with Select in hand in Places where the world is edited: Hide or Show name (⇧H, its icon and label changing with it), Smaller and Larger name (⇧[ ⇧]), the size as a percent that a click resets (Reset size, ⇧S), and Default placement or Default reach (⇧P). Each says why when it does nothing ("Already default", "Smallest size"), under its name and key. It stands above the label, or below where there is no room, and over where the thing stands when its name is hidden.
- **Two concurrent edits.** The merge test found that two people setting a label's first part at once kept only one: the label record is now made with every entity. Entities named before today get theirs with their first part (DEFERRED, until M5 makes it for every world claimed).
- **Small names in boxes.** A halo wider than a glyph's distance field reaches (12 field pixels, 0.19 em) filled the glyph's whole square in its color, which a name set at 60 % showed at once and ordinary names showed faintly where they fade in. The halo now ends a pixel inside the field's reach (`render-pixi/labels.ts`); a regression test reads the corner of a glyph's square.
- **Double clicks and clicks.** A click stepped under what was selected wherever the selection lay in the stack under the pointer, so with a realm selected a click on a forest in it skipped to the land, and a double click on a selected forest selected the realm under it before renaming. A click now steps under the selection only from the uppermost thing there or at the spot of the last click, and only once a double click could no longer come (500 ms), unless anything else was chosen or taken up meanwhile: Escape, a name in the outline or Find, another tool or stage, a name or a mark taken in hand.
- **Top bar.** Grouped by what it acts on, every control one height, the stages kept in the middle however the sides fill (they were pushed aside at 1,180 px): Color and the typefaces, then Find and the stage's panel, then Export backup and the theme. Find is drawn as a search field, with its key. The stages have keys of their own, ⇧1 to ⇧3, shown after their names; the digits alone still choose a tool's option (the owner's question, answered so: options are chosen far more often, and a stage switch swaps the whole toolbar).
- **Tooltips.** Every tool's and stage's tooltip is one short line; a disabled control's names it and its key, with the reason below.
- **Escape** backs out of the innermost thing first: a press or a route under way, a line measured, a name being placed or in hand, then what is selected. Only with nothing left does it close the stage's panel (the Outline or World settings), and the keyboard goes back to the panel's button.
- **Find.** The name the keyboard is on was invisible in the dark theme (the highlight and the dialog were one tone): highlights on overlays have a tone of their own, a step off the overlay as hover is off a panel. Tab and Shift Tab go down and up the names found, and choosing one puts it in the middle of the map.
- **Near-clip.** The property that holds clipping near a stroke to clipping the whole layer failed on seed 1963510802: a sliver the layer already had, beside an outline the stroke reached elsewhere, was left as it was where a whole clip joins it. That is the documented effect clipping near avoids on purpose, and the land rasterizes the same either way: the property's allowance now judges edges, not whole rings, and an example holds it.

**Tests:** 50 new: the document's label commands and parts (8, among them a property of every run of changes and two clients at once); the engine's overrides (9: hidden, sized, put round a mark and off it, the preview the derive's label, a river's put by hand, kept against fresh, the nudge's reach, a sea's reach), line names put by hand (2), the places a mark's name is tried in (1) and the near-clip example (1); the editor (18: names taken in hand and dropped, Alt, the canvas's drags, Escape, a road's name, the engine asked one point at a time, the bar from the keyboard and its reasons, Default placement for a land and a realm, a sea's handle, double clicks, a click's step under dropped by what is chosen meanwhile, Escape), Find (3), keys (5); the halo (1); end to end, the top bar and Escape closing a panel last (2).

## Peak patches (2026-11-28)

A peak may now be taken off the map, moved, set larger or smaller, or made a volcano (PLAN D102, the owner's ask; the volcano the owner's idea, its look the owner's pick of three renders). Each part of a peak's patch is a record of its own (DATA_MODEL §4.6), one undo step, and two people setting different parts of one peak at once both stand.

- **A peak by its id.** A peak is a point of the terrain's scatter, known by its level and cell, and every class of relief scatters its peaks from one seed, so one id names one summit. `siteOf` finds a scatter point from its id alone, as the scatter of any bounds holding it gives it, and no point the scatter lacks (a property holds the two together).
- **Applied where the heights are made.** A patched peak is made where it first stood, as its place there makes it, then set where it now stands, its reach and height scaled; no peak stands taller than the tallest, so one set larger than that only grows wider. Rivers, roads and the surface follow. A tile's fingerprint takes every patch whose peak reached or reaches it, so moving a peak makes again only the tiles about its old and new places, and a tile a patch touches builds each class's peaks on its own, since a peak made where it first stood may lie beyond what the tile reads. Without patches every tile is made as before, to the bit: the goldens are unchanged.
- **The volcano** is the first shape registered for a peak to be made in: a smooth cone with no faces cut into it, its flanks sweeping down from the rim of a crater sunk in its top. Its measures are the terrain generator's: the crater reaches 0.3 of the way to its foot and sinks half the volcano's height, and the flanks are 0.75 hollow (look B of three, the owner's pick; the others were a smaller crater on longer flanks and a smaller one on the range's own slopes).
- **The Peak tool** (P, in Terrain). The round of a peak's foot is outlined under the pointer; a click selects it, and Escape lets it go; a drag moves it, the round following the pointer and the map following the drop; Delete takes it off the map. A bar over the selected peak, as over a name, holds Remove peak, Smaller and Larger peak (⇧[ ⇧]), the size as a percent that resets it (⇧S), Volcano (⇧V) and Reset peak (⇧P): the name bar's keys do the same to a peak. The keyboard's pointer and Enter select a peak as well.
- **Which peak a pointer means.** Each tile keeps the summits that stand above every other peak there; of those, the peak whose slopes stand highest at the pointer is the one meant.

**Not done, on purpose** (DEFERRED): a removed peak put back other than by undo, the ground following a peak while it is dragged, and patches of other generated things.

**What it costs** (`pnpm --filter @map/engine perf`, medians of five, a new row there): moving the archipelago's tallest peak by half its reach takes 263 ms, a mountain stroke 158 ms and a land stroke 226 ms in the same run. It is a regional edit and misses the 100 ms one has (PLAN §2), as relief strokes do: the heights take 54 ms, and the rivers it moves are inferred again (53 ms) and carved again (82 ms). A world without patches costs what it did: its tiles are made as before, and the shapes' loop is empty. On the heavy world moving its tallest peak takes 391 ms, against 398 ms for a mountain stroke.

**Tests:** 22 new: scatter points found by their ids (1, a property); the heightfield's patches (9: the peaks a range shows and the one a point means, a peak taken off, moved, set larger and smaller, made a volcano, a patch while its peak is gone and once it is back, only the tiles it reaches made again, kept against fresh over runs of patches, and the volcano's shape); the document's peak commands (7, among them a property over runs of changes, two clients at once and a part gone wrong); the Peak tool (5: selecting and Escape, a drag on the canvas as one undo step, the bar with axe, the bar's keys and Delete, another tool taken up).

## Lone mountains (2026-11-29)

A small patch of mountains makes small peaks, and a peak grown to twice its size was still small; one grown past its patch was cut at the patch's edge, and one dragged onto a plain vanished (the owner's report: "imagine only a small region of mountains... what if i want to do a magnificent lonely mountain"). A peak changed by hand now stands on its own (PLAN D102).

- **On its own.** A patched peak leaves its level's field: it is made where it first stood, as the highest class that makes it does deep inside its range (a mountain stays a mountain, a hill a hill), then moved and scaled, and its whole cone rises wherever it reaches on land, past what was painted too. Its faces and roundness are those of its first summit, all over it. A peak at the very edge of a range, where little of it stood, no longer vanishes when edited: its weight was read from whether its exact spot was painted.
- **As large as twice the largest a range makes**, and no larger: sixteen times its own size for the smallest peak, twice for the largest, so no peak grows past the rest of the map. The bar's steps go on past 200 % (250, 300, 400, 500, 600, 800, 1,000, 1,200, 1,600) and the last lands on the peak's own limit; Larger says "Largest size" there.
- **It buries the smaller peaks under it**, as far as its foot has grown: nothing at its own size, the patch it stands on once it is a lone mountain, so no smaller peak pokes through its flanks.
- **A handle on its round** sizes it, dragged or moved by the arrow keys, Home and End, one undo step each time, the round showing the size while it is dragged; the same as a sea's reach. The bar keeps to the canvas over a peak larger than the view.
- **The volcano's top is blown away** (the owner's report: "the rim is set too high... in reality the peak of the mountain was blown away leaving the hole"): its flanks are the peak's own slopes, and its rim stands where they reach the crater's edge, about half a summit's height for look B's wide crater, with the crater sunk half the rim's height below it (of 15, 30 and 50 %, the one that reads as a crater from the zoom a world opens at). Snow lies on it as it should with that: the summit that stood above the snow line is gone, so at the default latitude the crater no longer fills with white, while the peaks round it keep their caps; in a cold world snow lies in it as on everything else (the owner's report: "snow rests maybe a little goofy on volcanos").

**Tests:** 9 new: the heightfield's lone peaks (4: a small patch's peak grown into a lone mountain past its edge, the limit whatever is asked, the peaks it buries and none at its own size, a peak moved onto the plain); the size steps (2); the Peak tool (3: steps past 200 % to the limit, the handle dragged and from the keyboard with axe, the bar kept on the canvas). The volcano's shape test now holds its blown top.

## Exit check, first pass (2026-11-30)

M4's exit check (PLAN §8: a dense map of 50+ names reads cleanly with no nudging) had its first pass. The archipelago was named densely, 52 names (three realms, two seas, a lake, three ranges, three forests, an area, five rivers, six named roads and 25 settlements and sites), and rendered where a world opens on a retina laptop (6.84 px a paper mm: a world opens at twice the fit of its extent) and twice as close, in Ink and Atlas, light and dark. Nothing overlapped and every settlement was named; nudging was measured with the overrides. Three things read badly. One is built against; two were built, measured and taken out the same day, and are left to the halo:

- **Names with no room** (PLAN D104), built. Two named roads by the capital had none: the King's Road, whose stretches between Wick and four bridges are shorter than its name even at 5 pt, and Pilgrims' Way, whose one room the name of the landmark at its end takes. Nothing said so, and with no label there was nothing to put by hand. The derive now lists them (`crowdedOut`). Selected where the world is edited, such a name shows faded where it would stand put by hand (a settlement's in its first place, a line's at its middle), at once, in the layer a name taken in hand is drawn in, with the bar over it; dragged, it is put there. The outline marks a name with no room, and a hidden one, for those who edit, each saying what it means under the pointer, and neither in View.
- **Lines under names** (D103), left to the halo. A trail struck through the R of VELLARD, and a road and trails crossed THORNWOOD and Calder: the halo hid each line at the letters, and it showed between them. A cut was built (a road or a trail stopped 0.5 mm short of each word of a name over it, picked from three renders) and taken out: it could reach only roads and trails, since rivers, borders and coasts are drawn in the surface, so the map had two rules for one thing; across a widely spaced name it left a hole in the line between two letters; and it was the largest piece by far, about 1,100 lines with its tests (hulls and a cache in the engine, a stencil mask on screen, an SVG mask in export).
- **Names off borders** (D103), left to the halo. Realm borders ran through HARTWOLD and BRANNOCK HILLS. Names kept off overland borders, as off roads and water, were built and taken out: on the dense map three names moved, and neither of those two, whose areas straddle their borders.

**What the two cost, measured before they were taken out** (the heavy world's edits, medians of 15, three rounds by turns with the last commit, each piece switched off in turn): the cut and the borders each added at most about 1 ms to a rename (18 ms at the last commit, 20 with both), a settlement put (30, 32) and a road drawn (27, 29); the borders added 14 ms to a realm stroke (157, 172); a first open did not differ. A frame while magnifying the heavy world cost 0.9 ms without the cut's mask and 1.3–1.4 with it at 1,600 %, and 9.5–10 against 10.1–10.2 at 100 %. With both out the scene is the last commit's, and the golden stands unchanged. What was built is kept as a patch beside the repo (`mapkiln-exit-check-first-pass.patch`).

**Tests:** 7 new: names with no room in the engine (3), the screen's faded name (1), and the editor's faded name and the outline's marks (3, with axe).

## M4 close-out (2026-11-30)

**Exit criteria.** A dense map of 50+ names reads cleanly with no nudging: the exit check's second pass, in the built app. The dense archipelago (52 names) was opened in Chromium at a retina laptop's size, in Ink, light and dark, where a world opens (200 %) and closer (450 %). 49 names are set, none over another, and every settlement and site is named. The three with no room are road names, the King's Road and Pilgrims' Way among them: each is marked in the outline, shows faded when selected, to be put by hand (PLAN D104), and shows nowhere in View. Where a line or a border passes under a name, its letters read through their halos (D103). One name reads less than cleanly and is left so: GANNET ISLE lies along the border that crosses its island. Nudging one label moves nothing far away: held by a test ("moves no name far from one nudged by hand into another place round its mark", `label-overrides.test.ts`).

**Against PLAN §2** (`pnpm --filter @map/engine perf`, one run, medians of five). On a typical world (the archipelago, 64 names set) a one-feature edit meets its 16 ms: a rename, a settlement put and an area's stroke take 2 ms, a road drawn 5. A regional edit meets its 100 ms for a forest stroke (25 ms) and a realm's stroke (48), and misses it for a mountain stroke (155), a land stroke (227) and a peak moved (259); a first open takes 1.8 s. On the heavy world (1,697 names set) a one-feature edit misses its 16 ms, which it met at M3's close: a rename takes 19 ms, an area's stroke 20, a road drawn 29 and a settlement put 30, of which the labels stage is 11 to 22 (DEFERRED). Its regional edits take 157 ms (a realm's stroke) to 1.1 s (a land stroke), and a first open 7.6 s. A frame while magnifying the heavy world takes 9.5 to 10 ms at 100 % and 0.9 ms at 1,600 %, the frame cap off (measured at 2307be5: the scene is the same, and the renderer but for the faded name's fade, which nothing uses until one shows).

**Reviewed.** M4's code through 2026-11-28 ("M4 review"), and the exit check's three answers, of which two were taken out ("Exit check, first pass"). What was built after that review (the edges of relief and cover, small names, a village's name beside a realm's, finding a name, overrides, peak patches and lone mountains) is held by its tests and has had no review of its own.

**Tests:** 1,549 unit, property and component tests, 73 GPU tests and 27 end-to-end tests; the scene goldens are identical in Chromium, Firefox and WebKit.

## Site footer, the wordmark and the mascot (2026-12-01)

The worlds page has a footer, which every site page after it shares; the wordmark answers the pointer in place of its flicker; and a pixel ember mascot stands on the footer's line. Each was picked from candidates drawn in the app's own tokens and components, side by side in both themes, and the site then took its lessons from TigerBeetle's (PLAN D105 to D108).

- **One header and one footer for the site** (D105). The worlds page moved into a `(site)` route group, whose layout holds the header and the footer; the editor stands outside it and has none. The header holds the wordmark and Theme, and stays at the top as the page scrolls under it, frosted, as the readouts over the map now are too; the tagline is the pages' description and no longer stands in the header. The footer, after TigerBeetle's: the wordmark leading home beside the copyright line, and the site's pages in labelled columns below them (`SITE_LINK_GROUPS`): Your worlds a link, the pages not built yet plain text, dimmed and hidden from a screen reader, each a link once it lands. The pages' column is 1,232 px wide at most, about TigerBeetle's. A wordmark set across the page under the links was built first and dropped: at that width it stood about 300 px tall and parted the mascot from its kiln.
- **The wordmark answers the pointer** (D106, Nico's pick of four, the flicker having read as too little at the header's 20 px and snapping back on leaving). Pointed at or focused, the kiln lights up inside, gold by the flame and ember towards the vault, and its flame's heart turns gold; on a mark with its brick joints, which the brand draws from 150 px wide, the light shows through them. The flame bends with the pointer's movement, ducks under a press and sways back upright on a spring, clear of the arch at every lean and press; it never moves by itself, and not at all under reduced motion. The editor's All worlds kiln answers the same way. The kiln is drawn once (`kiln.svelte`), by the kiln mark alone and by the wordmark as its last letter, jointless or jointed.
- **The mascot** (D107, Nico's pick of three): a pixel ember drawn from the kiln's flame, standing on the footer's top line over the wordmark's kiln, its flame swaying through four frames and blinking now and then, the line warm under it. Still under reduced motion.
- **TigerBeetle's lessons** (D108): one style of small spaced capitals for the footer's group labels and the editor's panel headings, ready for sections' eyebrows; the figures the app measures in the mono face (scale bar, Measure, zoom, brush size, sizes, settings, the time a wait took); one bright accent with a glow, which the kiln's light and the mascot's line already are; real maps on the cards, as D96 asks.

**Tests:** the flame's motion (10, with property tests that it stays clear of the brick and on its base and comes to rest upright), the kiln (11), the mascot's frames and its idle (9), the footer (7) and the header (3); 2 end-to-end for the footer and the editor without one, and 2 for the mascot's idle and its stillness under reduced motion, not yet run.

## Landing page, first pass (2026-12-01)

`/` is now the landing page and the worlds page is `/worlds` (PLAN D98), the header leading to it once this browser holds a world, with Start drawing beside, which makes a world and opens it as New world does (the two now share `startWorld`). The page (D109) shows MapKiln at work in its own renders, light or dark with the page:

- **The hero**: the tagline in Bricolage Grotesque, the wordmark's own typeface, now the site's display face (self-hosted, trimmed to Latin, 70 KB; THIRD_PARTY_NOTICES); one plain line on what MapKiln is; Start drawing; and on a phone, that the editor needs a larger screen. The copy was rewritten once on Nico's read that it sounded machine-made: no paired slogans, no headings that make things act for themselves, no fragments for effect.
- **Painted and derived**: a slider over the test archipelago at 1 : 10 000 000 sweeps between its strokes, drawn flat (the land as folded, ranges, forests and realms clipped to it, straight roads, names at their points) and the map the engine derives from them, dragged or moved by the keyboard, with a scale bar true to the picture at any width. Rendered in a scratch copy from the engine itself, both in one view.
- **Climate, then three cards**: a wide card whose picture switches between the same country at 8°, 45° and 58° of latitude (rendered for it: broad crowns in the warm, spruce and snow on the ranges in the cold; 78° whited the map out), then rivers, roads and labels, each a close view from the M4 exit check with a word of its heading in that thing's color on the map.
- **Measured**: the figures in the mono face, each from PROGRESS: a rename on a typical world (2 ms), a reopen (0.4 s), 49 names on the test map none over another, and three browsers deriving the same scene.
- **The promise** of D97, and Start drawing once more.

The copy is a draft under D96 for Nico to write over and approve. The pictures show the test archipelago, whose names an assistant wrote; they are to be drawn again from a world of Nico's before launch (DEFERRED). The footer's copyright line now reads in full and stands centered at its foot.

## About page, first pass (2026-12-01)

`/about` (PLAN D110), linked from the footer's Product column: why MapKiln exists (most of a map follows from the rest, and MapKiln works it out), what it leaves out (no clutter, no generated art or text, no tracking), how it will be shared (several people editing one world, a link anyone can view, only the owner paying; with accounts, M5), and who makes it, beside Nico's portrait. The mascot is drawn large in its hero, eight screen pixels to one of its own, on its warm line. The copy is a draft for Nico to write over.

## Landing page, rework (2026-12-01)

Nico read the first pass as lacking character beside TigerBeetle's site, and the page was reworked the same day, each look picked from renders side by side:

- **Palette** (PLAN D111): the neutrals take the Atlas paper's hue at the light end and its deep sea's at the dark, the lightest keeping a trace of the paper so a card steps up from the ground in lightness only; the ember is the one accent, buttons, switches, sliders and the loading bar alike. In the light scheme glow reads as a smudge, so there the diagrams are drawn crisp, the flair colors are calmer and the ember's halo fainter. The worlds page's cards take the site's card surface, two tones in both schemes.
- **Map sheet** (D112): behind each page's content, a faint conic graticule a degree a parallel, and down the column's sides a neatline with each parallel's latitude in the mono face. A ground tinted by climate down the page was tried and dropped.
- **Diagrams** (D109): climate, rivers, roads and labels are rows of text beside a panel, alternating sides. The climate picture pages through its latitudes by itself, an ember bar filling under the one shown, until one is chosen. Rivers is a slope of cells tinted low to high that drains to the sea, its rivers smooth and tapering, a range dragged across it turning them (its valley's course chosen by simulating the grid so no stream runs across the slope at rest). Roads is what a stretch costs by grade, from the routing profiles, read by a line dragged across it. Labels is a town dragged toward a river whose name takes the first clear spot in the engine's order. Each draggable thing is a ring on a solid guide, and the keyboard moves it.
- **Dropped on Nico's read**: the benchmarks band, a fingerprint diagram, the heading over the rows, the closing card and a signed note on pricing. The closing section sets the promise of D97 beside a render in Ink, with Start drawing; a phone is offered no Start drawing anywhere on the site.
- **Pricing in brief**: D87's tiers and the founder lifetime, lit by the mascot, committed as a preview while nothing is sold (DEFERRED).
- **The mascot** stands on the hero map's top edge as it does on the footer's line. An **88 by 31 badge**, pixel for pixel, the mascot beside "mapkiln" with the kiln as its last letter, is in `docs/brand` and served at `/88x31.gif`.
- **About**: its labels over the cards and its clever turns of phrase are gone, and the copy on both pages was cut of what read machine-made.

Component tests cover each diagram's keyboard path and pointer, the carousel's paging and its stop, the pricing strip and the map sheet, with axe in both schemes; the label diagram's test holds that no spot is drawn over another or over the town's ring wherever the town stands.

## The site, drawn for R1 (2026-12-01)

Nico was still unhappy with the landing page after its first rework. Layouts were mocked side by side in a scratch copy (a wide map, an atlas sheet, three steps, soft edges, plates, an atlas look with a serif), then reviewed as a web designer would. The review found the page read as machine-made because it carried almost every mark that published lists give for pages built by AI agents (falia.co, Wikipedia's signs of AI writing): small spaced capitals over headings, mono labels, a colored word in each heading, 01 02 03, rows of equal cards, blur, a serif with hairline rules. A brief banning those, and holding the copy to plain sentences, gave the page as it stands, drawn for R1's scope from PLAN rather than for what is built (Nico's call):

- **Type** (PLAN D108): the site's pages are set in Kiln Sans, the face the map's names are set in, self-hosted as WOFF2 (`--font-family-site`); the editor keeps its small capitals and mono figures.
- **Header** (D105): 64 px, solid, the wordmark 26 px; Gallery, Pricing and Your worlds as text links; Start drawing opens out on the landing page only once the hero's own has scrolled away. The footer's labels are plain bold.
- **Landing** (D109): the tagline beside a recording of the editor painting an island, the map at reading size, then one claim to a section beside a render or a recording (rivers, names, climate, styles, print and detail maps, editing together, the gallery, pricing in brief, Nico's note, a blank world or a starter continent). Recordings loop muted with a pause button (`LoopVideo`), still under reduced motion.
- **About** (D110): why MapKiln exists (Nico's to write), how a map follows from the rest, what it leaves out, how it runs, D90's promises about money, and Nico.
- **Pricing** (D98): the founder lifetime, the three tiers as a table (stacked a plan at a time on a phone), and billing questions answered from D87, D88, D90 and D99, among them whether you need an account. Guest worlds are not sold as unlimited storage: the site says you can start without an account and that signing up keeps your worlds.
- **Gallery** (D86, D94, D101): listed worlds as cards with preview, name, description, owner and votes, renders of the test archipelago standing in; Hot and New, upvotes, flags and staff worlds as notes; how listing works.
- **Worlds**: notes for what R1 adds (the account menu, cloud usage, New world's starter continent, the guest notice, sharing and people on cards, Shared with you filled, the trash).
- **Red notes** (`TodoNote`): copy Nico writes and parts waiting on a milestone stand in place, in a new readable danger text color (`--danger-text`), logged in DEFERRED to be removed before launch.
- **No claim of being AI-free**: the landing page's section and About's paragraph are gone (D97 stays a rule for the product; other mapmaking tools use no generative AI either, so it sets nothing apart).
- **One frame for the editor's panels and dialogs** (`PANEL`, `PANEL_HEADER`, `PANEL_TITLE`, `PANEL_BODY`, `PANEL_DOCK` in `styles/surfaces.ts`, after World settings): World settings, the outline, version history, Share and Find each have a header bar of a small bold title and a close button over a rule, and groups headed in small capitals set apart by space; the toasts and the editor's notices stand on the same surface, border, corners and shadow. Find's field stays its one stop for the keyboard (Escape closes it).
- **Fixed**: coming back to the landing page from another left the header's Start drawing open beside the hero's; the header now looks for the hero's button on every page it is shown over.
- **Taken off every page and deleted**: the map sheet (D112), the landing page's slider, scale rule, diagrams and their frame, the pricing strip, the hero's sketch renders, the tokens only they used, and the Bricolage font file (the wordmark is outlines).
- **Mock account** (D54, D86, D91, D98): Nico signed in from `MOCK_ACCOUNT` (`lib/account/mock-account.ts`; `undefined` shows the site as a guest), so the avatar with its mark (staff blue, founder ember, their own tokens) and the account menu (name, mark, karma, settings, the theme, sign out) stand in the site's header and the editor's bar, and `/account` shows the profile, marks, karma and when the account was made (`profiles.created_at`), signing in, plan and billing, and export and delete. All outlined in red; nothing saves. M5 does the plumbing.
- **M5's parts, mocked** (`MOCK_M5` in `lib/account/mock-collab.ts`): a guest's Sign in button where the avatar stands (D54); `/sign-in` with Google, GitHub, a passkey, a code by email, Last used and the bot check (D53, D95); in the editor, the people in the world and Share beside the world's name, with a share dialog (invites, roles, the link and its rotation, listing in the gallery with how the owner's name reads; D41, D86), others' pointers on the map, and the notices it will show (offline, an idle tab, refused edits, a new version, view only, a guest's offer; D42, D89, D100), each previewed from a red picker and all one height; on the worlds page, how each world is shared and who is in it, Share in a card's menu, a world shared with you and the trash. And M6's version history: a panel from the editor bar, in the stage panels' place and look and taking turns with them (opening one closes the other; Escape closes it), listing daily and named versions with who made them, Save version as…, Restore applied as a new change, and the plan's reach (7 days on Free). Sign-in buttons carry Google's G, the GitHub mark and FIDO's passkey icon (its black and white versions as provided, under FIDO's usage agreement; THIRD_PARTY_NOTICES).

Checked by screenshots at 1,440 px in both schemes. Component tests: the header's links, keyboard order and Start drawing held back while the hero's is on screen; the red note; the loop video's pause; the bare climate view; axe in both schemes. Not yet run: the end-to-end suite. The landing page has no end-to-end test of its own.

## M5 so far (2026-12-01)

**Accounts and cloud worlds in Postgres** (`supabase/`, DATA_MODEL §5):

- A local Supabase project (CLI 3.5; realtime, storage, edge functions and analytics off, TOTP two-factor on), with the first migration: `profiles`, `worlds` and `world_members`, each length held by a domain whose limit is defined once (`private.*_max_length()`, matched by `#lib/account/limits.ts` and a test).
- Access rules read membership through two functions with their owner's rights, so no policy reads its own table. Members read a world and who is in it; owners and editors rename and describe it and write no other column; a world in the trash is seen by its owner alone. A profile is made for every account from the sign-in provider's name and photo.
- `create_world` makes a world and claims a guest world alike, under the id the browser gave it, with its owner's membership in one transaction; calling it again for a world you own changes nothing, so an interrupted claim is retried. `trash_world` and `restore_world` are the owner's.
- 38 pgTAP tests (`pnpm test:db`), each on accounts and worlds of its own. In a superuser session that has switched role, Postgres 17.6.1.106 crashes when a call is refused for want of EXECUTE, so those privileges are tested directly; through the Data API the same call is refused cleanly.

**Each world's live room** (`apps/realtime`, PLAN D113):

- A Durable Object per world on the hibernation API, and `@map/sync`, the protocol it shares with the editor. Nothing syncs before the client's hello, which carries the token and the protocol and schema versions: an older app is asked to update, a newer one told the server is behind, a bad token refused, and someone with no role in the world refused, each with a close code of its own.
- Editors and owners sync both ways; a viewer receives every edit, and an edit of theirs is refused and reported once. An edit that would take the world past the size limit is refused the same way, and so is every later edit from that connection.
- The document is kept in SQLite as a log of updates in parts under the 2 MB row limit, merged into one state every 500 updates; the room migrates a world when it loads. Presence is relayed, and leaving is announced after the room has slept. Every 30 s after an edit the room copies the world's size and last change to Postgres with the secret key.
- 16 tests in the Workers runtime through wrangler's test harness, against a stand-in for Supabase (routing, every refusal, two editors converging with offline edits, a viewer, the limit, presence, a restarted room giving back its document), plus the stored log on Node's SQLite. Checked once by hand against the local Supabase: a real account's token, its role read through the access rules, and the mirror's write.

**Signing in** (PLAN D53, D54, D95):

- The browser's one Supabase client (`#lib/supabase/client.ts`) keeps the session in cookies, for server routes to come. The deployment's project, publishable key and Turnstile site key are SvelteKit 3 environment variables (`src/env.ts`, from `.dev.vars` locally); where they are missing (a build without a project, tests) the app has no accounts and no one is offered Sign in.
- `/sign-in` offers the ways Supabase reports turned on (`/auth/v1/settings`): Google and GitHub, a passkey where the browser has them, and a 6-digit code by email (`supabase/templates/sign-in-code.html`, for new accounts and returning ones). The way that last signed in is marked Last used (only the way, never the email). It returns to the page it was opened from, and a property test holds that the link can never send anyone off the site. Errors are said plainly beside the field.
- Turnstile runs in Cloudflare's interaction-only mode before every code is sent and every passkey sign-in, its token spent once and the widget reset for the next; a check that never answers is reported after 15 s rather than left hanging. Supabase does not check a token when a provider signs someone in (DEFERRED).
- One account control ends every bar: the account menu for someone signed in (name, settings, the theme, Sign out; marks and karma once M6b gives them), Sign in and the theme for a guest, the theme alone while the session is read, so nothing flashes.
- `/account`: the display name and initials in place of a photo save to the profile (the switch shows only where the provider gave a photo), the ways to sign in are listed, and passkeys are added and removed (Supabase's passkeys are experimental, supabase-js 2.105 or later). Two-factor, marks and karma, billing, and export and delete stay red mocks until their turn.
- Tests: the flow, the session, the settings, the captcha tokens, the enabled ways and the redirect, with component tests (axe, the keyboard alone) for the form and the account control; 656 tests in the app pass. On demand against `supabase start`, `ACCOUNTS=1 pnpm --filter web test:e2e accounts` signs in with a code (a wrong one first), signs out, and adds a passkey on the account page with Chromium's virtual authenticator and signs in with it alone.
- Google needs its OAuth client's ID and secret in `supabase/.env` locally and in the dashboard for the hosted project; GitHub (a GitHub App, whose local callback is `localhost`, not `127.0.0.1`) likewise. Both are on locally. Where a provider vouches for emails of several accounts, Supabase will not choose one, and the sign-in page says so; a provider's way back keeps only where to go next.
- The account page marks the way this browser signed in (Signed in here), each way with its mark: Supabase's `amr` claim names the method, and the identity or passkey used at that moment names which.
- **Choosing the avatar** (PLAN D54): the one in use large, the others beside it small (each way's photo, then initials), and a red plus where a photo of one's own will go (DEFERRED). The profile records which way's photo it shows (`avatar_source`), set through `choose_avatar` from the person's own identities, and a trigger keeps it as that provider changes it; an account with none yet takes the first photo a way brings. Initials are sized by the circle (3/8 of it).

**Cloud worlds, end to end** (PLAN D21, D42, D70, D71, D89, D99, D100):

- **The provider** (`RoomProvider` in `@map/sync`, no DOM): opens with the hello and nothing before it, syncs a document and its presence, reconnects after a drop (0.5 s rising to 30 s), and stops for good where the room will refuse again (no role, an older app), retrying a refused token once. The room now says `stored` for each edit it keeps, so the editor's Saved means kept on the server; an edit the room never confirmed before a drop goes again with the next sync. A departure is announced at the last clock seen, and a returning tab advances its own, so it is seen again.
- **Opening a world**: `openWorld` opens a guest's world from this browser's list, or else a cloud world of whoever is signed in: its copy in IndexedDB shows at once and the room syncs it; a world never opened here, or kept at an older schema, waits for the room, which migrates worlds, never a client. Making or importing a world while signed in registers it in Postgres first.
- **The editor on a cloud world**: Saved once the room has stored everything, Saved in this browser while away from it, Not saved where the room refused. A viewer, or someone whose edits the room refused, may only view: the editor holds to View, and Terrain and Places say why they are closed (PLAN D71). The notices over the map are real: offline after 3 s away, an idle tab, refused edits with an export of them as they stand here, a newer app, view only. The others' pointers stand over the same ground on every screen, sent at most every 50 ms; their avatars are in the bar. A tab hidden for 5 minutes lets go of the room and connects again when shown (D89, provisional); presence is never renewed on a timer, so a quiet tab keeps no room awake.
- **Claiming** (`claims`): on signing in, on any page, each guest world is registered under its own id, given a label record for every entity (`ensureLabelRecords`, from DEFERRED), and sent whole; it leaves the guest list only once the room has stored all of it, so a claim cut short is taken up again. The worlds page says how many are left, and which could not be moved yet. Rewriting the guest's author id on old ops waits for something that reads it (DEFERRED).
- **The worlds page** for someone signed in lists the account's worlds from Postgres (`my_worlds()`): theirs, those shared with them (whose, and whether they may edit; an editor may rename one), and the trash, with Restore. Delete becomes Move to trash. A guest's page says their worlds are kept only in this browser, with Sign in.
- `pnpm dev` starts the realtime Worker beside the app (`REALTIME_URL` in `.dev.vars`).
- Tests: 44 pgTAP; 21 in the Workers runtime, the provider among them against the real room (offline edits, a viewer, refusals, a restarted room, an idle pause); the connection's idle pause and pointer pace; the notices, save status, people and read-only stages as components. On demand, `ACCOUNTS=1 pnpm --filter web test:e2e cloud` runs M5's exit checks in the browser: a guest's stroke survives signing up and opens from the account in another browser, and two browsers co-edit live, each seeing the other, while a viewer cannot write.

**Sharing** (PLAN D15, D22, D41):

- **Who is in a world** (`world_people`), seen by its members, by name: an account whose way of signing in gives none starts with its email before the @, never the address itself. The owner makes someone an editor or a viewer, or removes them; anyone else may leave (`set_member_role`, `remove_member`).
- **Invite links**, one per role, kept so the owner can copy one again and made new to stop the old (`invite_links`, `renew_invite_link`). `/join#<token>` keeps the code through signing in, joins in the link's role (someone already in keeps theirs), and opens the world. Email invites are Nico's call too and wait for the sender (DEFERRED, M5).
- **A public link** (`set_visibility`, `renew_public_link`): `/w/<id>#view=<token>` opens the world to view, for anyone, kept in memory only. In the hello it stands for a token; the room makes its holder a viewer whose presence is neither sent nor shown to them. Both links carry their token after `#`, which no server sees.
- **The room hears when sharing changes**: a trigger sends it word through `pg_net` (`private.refresh_room`, its address and a shared secret from Vault; `supabase/seed.sql` sets the local ones), and it reads everyone's role again with the secret key. A role changed applies at once (a `role` message: a demoted editor's edits are refused, a viewer made an editor edits again), and someone removed, or a visitor whose link was closed or made new, is turned away.
- **The share dialog**, in the editor and from a card's menu: the people, with a menu each for the owner; a link for each role, to copy or make new; Private or Link, with the public link; email invites and the gallery in red. Cards say how each world is shared ("Anyone with the link, 3 people"). Someone who can only view sees no stage switch.
- Tests: 82 pgTAP (sharing among them, and that a role changed queues word to the room); 23 in the Workers runtime (a public link, and a role changed, a removal and a closed link applying at once); the dialog as a component, axe and the keyboard. On demand, `ACCOUNTS=1 pnpm --filter web test:e2e sharing` joins by an invite link through signing in, makes the person a viewer and removes them while their tab is open, and opens a public link in a private window, which stops working when the world goes private (M5's exit check).

**Email** (PLAN D93):

- Cloudflare Email Service sends from `MapKiln <no-reply@mapkiln.com>` (sending enabled on mapkiln.com 2026-12-02: DKIM, SPF and bounce MX under `cf-bounce.mapkiln.com`, and a root DMARC of `p=reject`), through the web Worker's `send_email` binding; 3,000 a month are included on the Workers plan. Under SvelteKit 3 and the Cloudflare Vite plugin a server route reads its bindings from `cloudflare:workers`, not `platform`.
- **Sign-in codes on the hosted project**: Supabase's send-email hook posts each auth email to `/api/auth/send-email`, which checks its Standard Webhooks signature (`SEND_EMAIL_HOOK_SECRET`, five minutes' tolerance) and sends a code for every way Supabase asks to sign someone in, and one to each address in a change of email. The local stack keeps its mail catcher. Turning the hook on in the hosted project waits for its deployment.
- **Invites by email**: the owner types an address and Can edit or Can view; Postgres makes an invite bound to that address under the owner's own session (`invite_by_email`, at most 50 waiting per world) and the app's server sends it with its link. Only someone signed in with that verified address takes it, and someone signed in with another is told so; the owner sees invites waiting and cancels them.
- Tests: the signature check, the messages (every name escaped in HTML) and the hook's choices; 93 pgTAP; the dialog's email form as a component; and, on demand, the sharing run sends an invite, reads it from the file `wrangler dev` writes in place of sending, refuses it to another address and joins with the right one. The hook was posted to under `wrangler dev`: signed it sends, forged it is refused.

**The preview, deployed** (2026-12-02):

- The hosted Supabase project "MapKiln" is the preview's for now (a production project comes before mapkiln.com goes live). M5's eight migrations are on it (`supabase db push --remote`, through the CLI's sign-in, no database password), and its Vault holds the room's address and refresh secret.
- `map-realtime-preview` and `mapkiln-web-preview` are deployed on workers.dev, their public settings in each `wrangler.jsonc`'s `preview` environment and their secrets uploaded with the deploy (`--secrets-file`), never written to the repo.
- The hosted auth settings, pushed from a config that declares only them: the preview's address as the site, 6-digit codes, Google and GitHub, and the send-email hook to the preview's `/api/auth/send-email`. Passkeys and Turnstile wait on the dashboard (passkeys did not push) and on the widget's keys.
- Deploying by hand: `CLOUDFLARE_ENV=preview pnpm build` and `wrangler deploy` in `apps/web`; `wrangler deploy --env preview` in `apps/realtime`.

**Two-factor** (PLAN D53): the account page turns it on with an authenticator app (its QR code, or its key to type in, then its first code) and turns it off. An account with it reaches nothing until its session has given the app's code: Postgres asks `private.second_factor_satisfied()` (an `aal2` session, or no verified factor) in `world_role_of`, `my_world_ids`, `my_worlds`, `create_world` and `accept_invite`, so the access rules, the functions and the room all hold to it. The session is `second-factor` meanwhile: the bar offers Sign in, and the sign-in page asks for the app's code after any way in, with Use another account. Tests: 100 pgTAP; the flow, the session and the settings; the form's code step as a component; and, on demand, a run that turns it on with codes made from the key (RFC 6238), signs out and in, is refused a wrong code and let in by the right one.

**Export and deleting for good** (PLAN D38, D92): the account page's Export downloads one zip, every world the account owns as a `.world` file (the trash included), each read once its room has synced, and `account.json` with the account and every world it has a role in. Delete account asks first, offering the export in the dialog, then `delete_my_account()` deletes the worlds the account owns and the account, which takes its profile and its place in others' worlds; the browser drops its copies of every world the account had and signs out. A world's row going, by this or by the trash, tells its room through `pg_net` to empty itself (`private.purge_room`): everyone connected is turned away and its storage deleted. `pg_cron` empties the trash of worlds there 30 days, nightly. The warning that a lifetime plan ends with the account waits for billing (DEFERRED). Tests: 109 pgTAP; 24 in the Workers runtime (a purge turns everyone away and the room starts empty); the archive, its names and the deletion's order; and, on demand, the cloud run exports a drawn world, deletes the account, and signs the same email in to an empty account the world no longer opens for.

**Thumbnails** (PLAN D70, D101): each picture the engine stores of a world the account owns goes to R2 from whatever page is open, through `PUT /api/worlds/<id>/thumbnail`, which reads the owner from Postgres under their own session, writes both schemes, has `set_thumbnail` name them (`thumbnails/<world>/<drawn at, ms>`) and deletes the pair they replace. A tab that drew earlier never replaces a newer picture. The owner's worlds page shows the newer of this browser's picture and the thumbnail, so a world never opened here has its picture; the address names the picture, and the browser keeps it. No one else is shown a thumbnail, and a world's go with its room's purge. Pictures now record when they were drawn (`PREVIEW.version` 3, so each world draws once more). Tests: 118 pgTAP; the upload's checks, writing and replacing, and reading for the owner alone; what is sent and when; the newer picture shown; the purge emptying R2 in the Workers runtime; and, on demand, a world drawn in one browser shows its picture on the worlds page of another.

**The measurements** (PLAN D87, D89, M5's exit): a run of 20,000 edits as a person makes them (the editor's brush at its sizes and magnifications, one in ten undone, settlements and roads among them) keeps about 490 bytes an edit, growing in a straight line: 9.8 MB as the room stores it, 7.3 MB as a `.world` file, loaded in 65 ms. A loaded document takes 1.5 times its stored size in memory, and a room holds up to about 3.5 times it at once (the document, a whole copy for a merge or a new client's first sync, the parts read on waking). So the limit is 16 MB (`DOC_LIMIT_BYTES`): some 33,000 edits, a room's peak near 56 MB of the 128 MB its isolate shares, and under the 32 MiB a room takes in one message, which a claimed guest world is. Cloudflare bills no duration while a room hibernates with sockets open, and a hidden tab sends nothing, so staying connected costs nothing and reconnecting only one role read more than waking: `IDLE_DISCONNECT_MS` is 30 minutes, to bound what a forgotten tab does with others' edits. A test holds an edit under 600 bytes, so the limit is set again should edits grow.

**Billing alerts and the hosted sign-in settings** (2026-12-02): Cloudflare usage alerts at about 75% of what the Workers Paid plan includes, for Workers requests and CPU time, Durable Objects requests, duration, rows written and stored data, and R2 storage and operations. Supabase's spend cap is on. Passkeys are on in the hosted project, its relying party the preview's address. Turnstile is on: a widget in Managed mode for the preview's address and mapkiln.com, its site key in the preview's settings and its secret in the hosted project's captcha setting, which refuses a code asked for without a token.

## M5 review (2026-12-02)

M5's code (182 files: the access rules and functions in Postgres, the room, the provider, accounts, cloud worlds, sharing, email, export and deletion, thumbnails) was read whole against CLAUDE.md, as M2's, M3's and M4's were, with every suite run from a clean copy, the database linted, Supabase's advisors read on the hosted project, and the hosted setup checked: its migrations, the trash's nightly job, Vault's two secrets, and word from Postgres reaching the preview's room (a `refresh` for a world that is not there, answered 204). What it found is fixed, each fault from a failing test, or logged.

**What could be reached that should not**

- **Two-factor left three things to a first factor alone**: reading and renaming the profile, choosing the avatar, and leaving a world shared with the account. A restrictive policy on `profiles` and the two functions ask for the second factor now, as the worlds' rules did.
- **Invites by email had no limit by account.** Inviting the same address again sent another email each time, and worlds are without limit until M6b, so MapKiln's sender could be made to send any number, each carrying a name its sender chose. An account sends at most 50 a day (`email_invite_sends`), counted where cancelling gives none back, and an invite's subject is one line whatever the names hold.
- On the hosted project Supabase's own `rls_auto_enable()` could be called by anyone signed in or not: an event trigger's function, which does nothing called so, but no one's to call. Execute is revoked where it exists.

**The room when Supabase cannot be asked**

- **A moment's outage closed a world for good.** A handshake that could not read a role answered `forbidden`, as for someone with none, and the provider stops for good on that: the world stayed shut until a reload, under a notice that it could no longer be opened. The room tells what it could not ask from what it was answered, closes such a socket to come back (`tryAgain`), and refuses only on an answer.
- **A removal could be missed.** When sharing changed and the roles could not be read, the room left everyone as they were, the one just removed included. Everyone is sent back through the handshake, which asks for each of them afresh.
- **The provider's one retry of a refused token never ran**: the refusal's message stopped it before the close that asks for the retry. A token that had run out is tried once more with a fresh one.
- A server not yet as new as the app was told as "You can no longer open this world". It reads that MapKiln is being updated, in the editor and where a world is opened.

**What the pages said that was not so**

- **The trash said nothing of its 30 days**, which the nightly job made real the same day. The trash, each world in it and the question before moving one there say when it is deleted for good, by the number Postgres holds (a test keeps the two together).
- **A world that could not be opened always read "This world isn't in this browser"**, written for guests before accounts: so for a public link its owner had closed, and for a world not shared with the account signed in. Each now says what is so, and someone signed out is offered to sign in and comes back to the world.
- **A name longer than Postgres holds** (120) could be typed for a world: renaming failed without a word, and a guest's world so named could never be claimed. A name is fitted where a world is made, renamed, imported and claimed, and the field stops at the limit. Renaming, trashing and restoring say so when they fail.
- Someone signed in who made a world was told once that worlds are saved in this browser. Only a guest is.
- **An export from the worlds page** gave this browser's copy of a cloud world, which may be behind its room. It waits for the room, 30 s at most, as the account's archive does, which waited without end.
- A session still owing its second factor was told on the join page that its invite no longer works, and the invite was forgotten; the account page stood empty. Both send it to sign in.
- **D100's line for storage the browser has not agreed to keep** stood as a red note on the worlds page. It is built: a guest with worlds is told so, and to export a backup.

**Accessibility, and what tests had not seen**

- **The destructive red fell short of WCAG AA**: 3.5 to 3.8 to 1 as text on its tint and 4.4 under white in light, 4.39 on its tint in dark. It is the danger made for text now (`--danger-text`), on a lighter tint in dark: 5.5 to 1 in the light dialog, 5.1 in the dark one. Found by the first axe check of the account's delete dialog, which is a component of its own now, checked in both themes with its keyboard path.
- The QR code's white plate was a raw color: a token, `--scan-plate`.
- The menu on a world's card, and the one beside a person in the share dialog, took their button's width and wrapped each item over two lines. They are as wide as their longest item.
- **The push hook would have failed**: two tests written this day did not type-check. Found by running the hook's own command, which the commits had not.

**Tidying:** the version history mock's switch is named for what it is, and what was left of the mock account is gone; an email's few styles and a year's seconds are named.

**Left as they are.** Supabase's advisor warns of each function a signed-in person may call that runs with its owner's rights (21): every one asks who is calling, which is the design. A socket may be opened to a room for any id before it says who it is (rate limits for visitors are in DEFERRED already).

**Logged in DEFERRED:** the picture a pasted public link shows, moved from M5's list to M6b with D101; providers' photos served from MapKiln's own address (D54); getting back in when the authenticator app is lost; presence the room vouches for.

**Tests:** 10 new pgTAP (what a first factor alone is refused, six, and a day's invites, four), 4 new in the Workers runtime (an outage at the handshake, the provider coming back by itself, everyone sent back when the roles cannot be read, a refused token tried once more), 22 new in the app (the delete dialog as a component, in both themes and from the keyboard; each way a world could not be opened; a name fitted; refusals told apart; the room waited for; the storage asked without asking for it; a guest alone told where worlds are saved; the trash's days against Postgres; a one-line subject; two notices), and 2 new end-to-end, on demand: a world moved to the trash and restored, and someone signed out offered to sign in and brought back to the world.

## M5 close-out (2026-12-02)

**Exit criteria.** Two browsers co-edit live, each seeing the other, and a viewer cannot write. A guest's world survives sign-up intact and opens from the account in another browser. A public link opens the world read-only in a private window, and stops when the world goes private. Each is an end-to-end test in the built app, against the local Supabase and the room under `wrangler dev` (`ACCOUNTS=1 pnpm --filter web test:e2e`), run from a clean copy after the review's fixes. The world size limit (16 MB) and `IDLE_DISCONNECT_MS` (30 minutes) are set from measurements and written into D87 and D89 ("The measurements").

**Against PLAN's list.** Built: accounts and the access rules; the worlds page with its second set and the trash; the room with roles, presence, migrations and the size limit; idle tabs that send nothing and let go; refused edits kept and told; guests' worlds claimed and their storage asked for; invites by link and by email; public links; thumbnails in R2; every way of signing in, with two-factor and Last used; the account menu; Turnstile; the email sender; the version handshake; export and account deletion; billing alerts. Moved to M6b: the picture a pasted public link shows, with D101. Waiting on Supabase: the bot check before a provider's first sign-in (DEFERRED).

**The preview**, deployed 2026-12-02 with the review's fixes: twelve migrations on the hosted project, both Workers on workers.dev with R2 and the 16 MB limit, passkeys and Turnstile on, sign-in codes through the send-email hook. Checked there: the migrations and the trash's nightly job; Vault's two secrets, by Postgres's word reaching the room (204); what a signed-out request is refused (a thumbnail, an invite, a purge without its secret); a code refused without the bot check's token; and Supabase's security advisor, left with what is so by design (functions that ask who is calling, tables read only through them, `public_world` open to anyone). Not checked there: a signed-in walk. The hosted project holds one account and no world yet, so making a world, editing together, sharing, a thumbnail and a deletion on the preview rest on the local runs.

**Reviewed.** All of M5 ("M5 review").

**Tests:** 1,759 unit, property and component tests across the packages and the app (the app's 747 and the room's 28 among them), 128 pgTAP, and 43 end-to-end tests: 31 that need no account, and 12 on demand against the local Supabase (accounts, cloud worlds, sharing).

## Next up

1. **M6:** maps, export and polish (PLAN §8).
2. **Friends testing it** (PLAN §8): Nico's friends try the tool, in place of formal checkpoints.
3. **Catalogued for later** (DEFERRED, the owner's ideas of 2026-11-25): a globe to place and size the map on, fog of war, and the world's edges made clean, with handles to resize them. And of 2026-11-28: plateaus as a class of relief.

## Known notes

- `runed` 0.35 (pinned by bits-ui 2.22) declares a peer on SvelteKit 2; we're on SvelteKit 3. It works; newer runed supports 3, so this clears when bits-ui updates.
- TypeScript 7 is out, but svelte-check and SvelteKit only accept TypeScript 6 so far.
- Deploying needs a `CLOUDFLARE_API_TOKEN` secret in the `preview` and `production` GitHub Environments (and optionally a `CLOUDFLARE_ACCOUNT_ID` variable).
- Node 26: `fnm use` picks it up from `.node-version`.
- Local dev: `pnpm dev` (port 5173 by default). The engine runs in a Web Worker, so the editor route has SSR disabled.
- Running `pnpm --filter web test:e2e` builds into `.svelte-kit`, which disturbs a running dev server: restart `pnpm dev` afterwards, or run it from a copy of the repo.
- Nothing but the end-to-end suite builds the app: run it after a change to the build's configuration or to anything a worker imports.
- The end-to-end test that takes a forest's name to another forest by its label failed once in five runs of the suite on 2026-11-28, while a random walk of the engine ran beside it, and passed the other four and three times alone: the press that begins the drag did not land on the name. Its failure was not caught, so it is not changed yet.
- Two older component tests, `tool-options` (chooses an option by click) and `world-settings` (changes a setting from the keyboard), failed in two of three runs of `pnpm turbo run check test` on 2026-11-28, with every package's checks and tests at once; they passed every run alone, three times under eight busy cores, and in the third full run. If the push hook trips on them, run it again; their failures were not caught, so they are not changed yet. Later that day `tool-options` failed in two of three runs of the app's tests on their own (`pnpm --filter web test`), at d065225 as well, and passed three runs of its file alone.
- A clean copy's first `pnpm turbo run check test` failed three component tests (`find-name` twice, `peaks`) with "Frame was detached" on 2026-12-02, and passed whole on its second run, 747 of the app's tests. Run it again before reading anything into them.
- Under `pnpm turbo run check test --force`, with every package's tests at once, the app's tests end with one to three unhandled `Cannot read properties of null (reading 'aPosition')` errors from Pixi drawing a mesh whose geometry is gone, while every test passes; seen at 2307be5 too (2026-11-30, from `routes.svelte.test.ts` there and `peaks.svelte.test.ts` with this day's changes). The app's tests alone pass. Not caught yet: if the push hook trips on it, run it again.
