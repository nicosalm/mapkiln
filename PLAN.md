# PLAN — MapKiln (intelligent map maker)

A multi-user web app where people sketch rough intent (coastlines, rivers, mountain ranges, roads, borders, names) and the system augments it into a realistic, sleek, well-composed map. It does this with roughened coastlines and echo-line water, rivers that route around mountains, automatic bridges, borders that follow natural features, and labels that fit the shape of what they name.

- **Constraints:** solo developer, passion project, performant, multi-user, **minimal running cost**. Monetization is out of scope for now; license hygiene keeps selling possible later.
- **Quality bar:** in-depth and high quality. Scope is cut by _deferring_ (see [DEFERRED.md](DEFERRED.md)), never by shipping things half-done.
- **Simple and agile, not enterprise:** pick the simplest design that meets the quality bar. Add process or machinery only when a measured need appears; DEFERRED.md lists each with its trigger. Quality goes where users see it (the map, the feel), not into ceremony.
- **Genre-agnostic, regional-to-continental scale:** works as well for a modern/military campaign map as for a high-fantasy TTRPG map. Genre and look come from **content packs** and **style packs**. Tactical (street/building-level) maps are a non-goal.
- **UX priority:** snapping and intent inference where they help, but above all **smooth and intuitive**.

Companion docs: **[DATA_MODEL.md](DATA_MODEL.md)** (schema and reasoning), **[DEFERRED.md](DEFERRED.md)** (everything postponed, with the hooks already in place) and **[CLAUDE.md](CLAUDE.md)** (code and UI/UX standards: modular and registry-based, no magic numbers, minimal comments, performance budgets, consistent UI, no false affordances). **[DESIGN_REVIEW.md](DESIGN_REVIEW.md)** lists critiques a senior reviewer would raise, with our responses.

---

## 1. Guiding principles

1. **Store intent, derive everything else.** The document holds only what users did (paint strokes, line strokes, points, names, settings). Every realistic detail is a **deterministic, seeded function** of that, computed on the client.
2. **The client does the compute.** The server stores and relays small documents. It never renders or simulates.
3. **Local-first.** Worlds open instantly from IndexedDB, work offline, sync when online, and work with no account at all (guest mode).
4. **Build the magical part first.** "Draw a blob → it looks gorgeous" is the product. Accounts and servers come after.
5. **Borrow aggressively.** Proven algorithms and permissively licensed libraries. Custom code only where the look or determinism requires it.
6. **Smooth and intuitive above all.** Output appears instantly, then improves. It stays inside the corridor the user drew. Precision follows the brush and the magnification: a fine brush paints fine, faithful detail, and no stroke is thinner than the map can hold at its scale. Snaps show before they commit, and **Alt** disables them. One gesture is one undo. Users adjust output without breaking automation (DATA_MODEL §9).
7. **Snaps and names are relationships.** "This river ends at the coast", "this road ends at Holt", "this forest is the Greywood" are stored as references, so they survive edits on either side.
8. **Two geometry models only.** **Paint layers** for everything that covers area (land/water, relief, cover, countries); **features** for lines, points and overlapping zones.
9. **Maps are compositions at a scale.** Every map has a design scale. Zoom magnifies it, and a detail map adds detail. Style sizes are in paper millimeters; world shapes are in meters.
10. **No genre in the core.** The engine knows kinds, opaque class IDs and generator parameters. Fantasy, modern and military live in pack data.
11. **Intent beats physics.** When the user's drawing and the terrain disagree, the terrain adapts. A river drawn through mountains cuts a gorge, and rivers always flow downhill because valleys are carved to make it so. The user never fights the simulation.

### Why intent-only storage

- Documents stay tiny, so sync, save, restore and history are cheap.
- Context-aware updates are automatic. Paint mountains across a river and the river re-routes.
- Users adjust output without losing automation:
  - drag a bend (adds a **via**)
  - nudge or remove a generated item (a **patch**)
  - make a stretch of coast exact (per-stroke **roughness**)
  - as a last resort, **detach** a line.
- Restyling and print-resolution export are just re-running the pipeline.

### Determinism rules

- **Noise is seeded by world position**, never by vertex index or feature ID. Local edits change things only locally, and shared edges roughen identically.
- **No `Math.sin/cos/exp/pow` in noise or hash code.** These can differ across browser engines. Use integer hashing; basic arithmetic and `sqrt` are identical everywhere.
- **Discrete decisions are stable.** Routing ties and label scoring compare **rounded** scores and break ties by ID, so a 1e-16 floating-point difference can't flip a choice.
- **Integer coordinates**, in a unit fixed per world (1 m regional / 10 m continental). They match Clipper2's integer internals.
- **Stable generated IDs.** Scatter is cell-hashed and hierarchical by scale level.
- **The promise is "visually identical"** across browsers and collaborators, verified by cross-browser visual regression tests. Bit-identical output is not promised.
- **Engine versions:** each world records `engineVersion`. Small changes ship freely, held to "imperceptible" by scene goldens. A change that visibly alters existing maps is announced, and each world gets an automatic snapshot before its first open on the new version (DATA_MODEL §8).

---

## 2. Architecture

```
┌────────────────────────────── Browser ──────────────────────────────┐
│  SvelteKit UI ──gestures──▶ WorldDoc (Yjs) ◀──▶ y-indexeddb         │
│                                 │                                   │
│                                 ▼                                   │
│   Engine (Web Worker via Comlink; pure TS, WASM later if needed)    │
│   surface → h0 → watercourses → h1 (carved) → routes/bridges        │
│     → political (shared-boundary graph, snapping) → scatter         │
│     → settlements → labels                                          │
│   memoized by hash(inputs, seed, engine), invalidated by bbox       │
│                                 │                                   │
│                                 ▼                                   │
│   Scene: backend-agnostic display list (every item has provenance)  │
│     → Pixi backend (screen, magnified view) | SVG backend (export)  │
└─────────────────────────────────┬───────────────────────────────────┘
        HTTPS (SvelteKit routes)  │            │ WebSocket (Yjs) + JWT / public token
┌─────────────────────────────────▼──┐  ┌──────▼─────────────────────────────┐
│ Supabase                           │  │ Cloudflare                         │
│  Auth (JWT)                        │  │  SvelteKit app (Workers)           │
│  Postgres + RLS: profiles, worlds, │◀─┤  WorldRoom Durable Object / world: │
│   world_members, world_invites,    │  │   Yjs + SQLite log, presence,      │
│   map_views_index, world_snapshots │  │   roles, migrations, size limits   │
│                                    │  │  R2: thumbnails, snapshots, exports│
└────────────────────────────────────┘  └────────────────────────────────────┘
```

### The engine as a build system

- Nodes follow the derivation order in DATA_MODEL §6. Each declares its dependencies and is memoized by a hash of its inputs, the seed and the engine version.
- An edit invalidates nodes whose bounding box overlaps the change, then everything downstream.
- Spatial indexes (`rbush`/`flatbush`) for invalidation, anchors, snapping and label collision.
- **Budgets:** one-feature edit **< 16 ms**, regional edit **< 100 ms**, otherwise progressive. Cold open of the heavy reference continent (D39): first complete render **< 3 s** on a mid-range laptop.
- **Folding:** start simple, with a whole-layer fold plus an op-prefix cache in IndexedDB. Move to **tile-local folding** (per spatial tile, only the ops that touch it) when the heavy continent misses its budget. The engine's interfaces are tile-shaped from the start, so the switch is internal.
- **Output is a scene list** (D27): typed draw items (paths, glyph instances, text runs, fills) with paper-unit styling and provenance. Backends only draw it.

---

## 3. Stack

### Client

| Concern                          | Choice                                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language/build                   | TypeScript, Vite, pnpm workspaces                                                                                                                        |
| App framework                    | **SvelteKit + Svelte 5 (runes)**. The map canvas is imperative code outside Svelte, connected by a small store/event layer.                              |
| UI components                    | **shadcn-svelte** (on **bits-ui**) + **Tailwind v4**, `@lucide/svelte`, `mode-watcher`, `svelte-sonner`, `paneforge`, `tinykeys`                         |
| Validation / forms               | **Zod 4**; `sveltekit-superforms` + `formsnap`                                                                                                           |
| Server data                      | SvelteKit `load` + `invalidate()`. Content is in Yjs, so no SWR layer.                                                                                   |
| Document                         | **Yjs** + `y-indexeddb`; `partysocket` + `y-partyserver` provider                                                                                        |
| Engine worker                    | Web Workers + typed arrays, **Comlink**                                                                                                                  |
| Rendering                        | Scene list → **PixiJS v8** backend (WebGL2; WebGPU later) and an **SVG** backend for export                                                              |
| Text                             | **opentype.js** (metrics, kerning, outlines) + runtime SDF glyph atlas                                                                                   |
| Errors                           | **Sentry** (browser, Workers, DO), added once testers use the preview (DEFERRED)                                                                         |
| Geometry                         | **Clipper2** (booleans, offsets, **Z values** carry each vertex's source op), `d3-delaunay`, `polylabel`, `simplify-js`, `rbush`/`flatbush`, `bezier-js` |
| Input                            | Pointer Events (pen pressure, coalesced events) + `perfect-freehand`                                                                                     |
| Sampling / noise                 | Our own: hierarchical cell-hashed blue noise; seeded 3D simplex with integer hashing                                                                     |
| Contours                         | Marching squares in the worker (`d3-contour` or our own)                                                                                                 |
| Utilities                        | `culori` (colors), `fflate` (world files, snapshots), `nanoid`                                                                                           |
| Pan/zoom                         | `pixi-viewport` if it supports PixiJS v8; otherwise our own (small)                                                                                      |
| Military symbols (military pack) | `milsymbol` (verify license before adopting)                                                                                                             |

### Tooling

| Concern            | Choice                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint + format      | **Biome** for TS/JS/JSON/CSS and Svelte `<script>`/`<style>` blocks; `svelte-check` for templates and types. Check Biome's Svelte template support at setup: if template formatting is still incomplete, keep Prettier for `.svelte` markup only. |
| Package boundaries | **pnpm strict dependencies** (a package can only import what its `package.json` declares) + Biome `noRestrictedImports` per package (e.g. no `pixi.js`/`svelte` in `engine`)                                                                      |
| Monorepo tasks     | pnpm workspaces + **Turborepo** (task graph, cached builds and tests locally and in CI)                                                                                                                                                           |
| Git hooks          | **Husky**: `pre-commit` → `biome check --staged --write`; `pre-push` → typecheck + unit tests of affected packages (Turborepo filters). Fast; CI is the real gate.                                                                                |
| Versioning         | The build ID (git SHA) is the app version used in the D42 handshake (and Sentry releases, once Sentry is added). No release ceremony.                                                                                                             |
| DB                 | Supabase CLI: local stack, migrations, generated types                                                                                                                                                                                            |

### Testing strategy ("lots of tests")

Every change ships with tests. Every bug fix starts with a failing regression test.

**No database teardown** (after [Cal Paterson, "Against database teardown"](https://calpaterson.com/against-database-teardown.html)):

- Tests **never truncate, reset or roll back** shared databases. Each test creates its own data through factories (`makeUser()`, `makeWorld()`) with unique IDs, and **asserts only on that data**. Never "count == 1"; always "the row with _my_ ID exists and looks right".
- Test data accumulates on purpose. Tables get realistically large, so slow queries show up early. The factories mix in awkward values (the Big List of Naughty Strings in names and labels). Anything that "atmospheric" data turns up gets its own explicit test.
- Tests can then run **in parallel against one shared database**, with no per-worker databases.
- The rare test that needs a precondition (e.g. "no public worlds exist") runs against a separate instance that is cleaned **before** it runs, never after. Failed state stays around to inspect.
- The same rule applies to e2e tests on previews: every run signs up its own users and creates its own worlds. Nothing is ever reset.

| Layer                     | Tool                                                           | What it covers                                                                                                                                                                     | Where it runs                              |
| ------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| **Unit**                  | Vitest                                                         | Every package. Coverage is reported; no hard gate. Core packages are expected to be thoroughly covered.                                                                            | Every push (dev, main, PRs)                |
| **Property-based**        | fast-check                                                     | Determinism; locality; paint-layer invariants (no overlaps, no gaps, shared edges match); hierarchical scatter nesting; anchors stay connected; encoding and migration round-trips | Every push (dev, main, PRs)                |
| **CRDT convergence fuzz** | Vitest + Yjs                                                   | Simulated clients issuing random commands under random partitions → identical documents and scene lists, zero quarantined records                                                  | Every push (dev, main, PRs)                |
| **Scene goldens**         | Vitest                                                         | Fixture worlds → scene lists compared exactly after rounding                                                                                                                       | Every push (dev, main, PRs)                |
| **Component**             | Vitest browser mode + **axe-core**                             | UI components: states, keyboard paths, accessibility, no false affordances                                                                                                         | Every push (dev, main, PRs)                |
| **Workers / DO**          | Vitest with the Cloudflare Workers pool                        | Handshake, auth, viewers can't write, size limits, migrations                                                                                                                      | Every push (dev, main, PRs)                |
| **Database**              | **pgTAP** against a persistent local/CI Supabase (no teardown) | Every RLS policy, RPCs (create, claim, delete, admin), constraints, audit-log immutability                                                                                         | Every push (dev, main, PRs)                |
| **End-to-end**            | Playwright (Chromium)                                          | Key flows: draw coast → echo lines, river snapping, naming, guest → claim, two-browser co-editing, public link, `.world` export/import, account deletion, admin basics             | Against the preview after each `dev` push  |
| **Visual regression**     | Playwright screenshots (Chromium)                              | Fixture worlds in each style, Pixi and SVG backends                                                                                                                                | Every push (dev, main, PRs)                |
| **Performance**           | Vitest bench on the heavy continent                            | Edit budgets, cold open. Results shown in the CI summary for review, not a hard gate (CI runners are noisy).                                                                       | Every push touching `engine`/`render-pixi` |

Firefox and Safari get a manual smoke pass before notable releases (automated cross-browser runs are DEFERRED).

### Delivery pipeline

Two long-lived branches: **`dev`** (day-to-day work, auto-deploys to preview) and **`main`** (production). `main` only ever fast-forwards to a `dev` commit that has passed CI and been seen on preview (`git push origin dev:main`). Hotfixes go on `dev` first. Feature branches off `dev` are optional, for bigger experiments.

**Environments**

| Env            | Web app                                                                                  | Realtime (DO)                 | Supabase                                        | R2                | Deploys when                                     |
| -------------- | ---------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------- | ----------------- | ------------------------------------------------ |
| **Local**      | `vite dev`                                                                               | `wrangler dev` (local DO)     | `supabase start`, persistent volume (no resets) | local             | —                                                |
| **Preview**    | `mapkiln-web-preview` Worker (env `preview`; workers.dev URL until the domain is set up) | `map-realtime-preview` Worker | One persistent **preview** project (free tier)  | preview bucket    | Every push to `dev` (after CI)                   |
| **Production** | apex domain                                                                              | production Worker             | production project                              | production bucket | Every push to `main` (a fast-forward from `dev`) |

**CI on every push** (`dev`, `main`, optional feature-branch PRs) (GitHub Actions, Turborepo-cached): install → `biome ci` → `svelte-check` + `tsc` → unit, property, CRDT fuzz, scene goldens, component, Workers tests → pgTAP → build → scene goldens in Chromium, Firefox and WebKit → Playwright e2e on the production build. Then a deploy job in the `preview` (from `dev`) or `production` (from `main`) GitHub Environment builds with `CLOUDFLARE_ENV` set (the Cloudflare adapter writes the deploy config at build time) and runs `wrangler deploy`. From M5, `dev` also applies migrations to preview before deploying.

**Push to `main` → production** (only after the same commit is green on `dev`): apply migrations (`supabase db push`) → deploy realtime → deploy web (→ tag the Sentry release with the commit SHA, once Sentry is added).

**Safety rules (lightweight)**

- Migrations are **additive first** (add a column → ship code → remove the old column in a later PR), so old and new code both work during a deploy (D42).
- Workers rollback is one command (`wrangler rollback`). Database fixes go forward only.
- Production secrets exist only in the production GitHub Environment.

### Backend

| Concern             | Choice                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| App + API           | SvelteKit on Cloudflare Workers (`@sveltejs/adapter-cloudflare`)                                                                          |
| Auth                | **Supabase Auth** via `@supabase/ssr`. The DO verifies the same JWT with Supabase's public signing keys.                                  |
| Relational          | **Supabase Postgres + RLS**, migrations in `supabase/migrations`                                                                          |
| Real-time + content | **WorldRoom Durable Object per world** (SQLite, WebSocket hibernation, `y-partyserver`): roles, public read-only, migrations, size limits |
| Blobs               | **R2 only**: thumbnails, snapshots, exports. Uploads use signed URLs from SvelteKit.                                                      |

**Expected cost:** Cloudflare ~$5/mo. Supabase free tier in development (free projects pause when idle), then Pro at $25/mo with real users.

---

## 4. Decisions

Full reasoning is in DATA_MODEL. **R1** = the first public release, the end of **M6**.

| #   | Decision            | Choice                                                                                                                                                                                   | In R1?                         |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| D1  | World shape         | Flat, bounded, recommended 2:1. Sphere left open (tagged `Surface`, 3D noise, surface interface).                                                                                        | Flat                           |
| D2  | Scope               | A project is a **World** of named **entities**, shown through maps                                                                                                                       | Yes                            |
| D3  | Maps                | **Views of one shared geometry.** Detail maps are child views at a finer scale.                                                                                                          | Yes                            |
| D4  | Time                | `at` on paint/elevation ops, `span` on features/entities, time-varying names/fields. **No time-varying geometry.** UI later.                                                             | Schema only                    |
| D5  | Scale               | Each map has a **design scale** (extent ÷ paper size). Zoom magnifies it. Style sizes are in paper mm, world shapes in meters. Scatter is hierarchical.                                  | Yes                            |
| D6  | Area geometry       | **Paint layers** for every area concept: one surface (land/water), one relief, one cover, N political. Paint overwrites; op logs; cached folds. Sea, lake and landmass are derived.      | Yes                            |
| D7  | Line/point geometry | **Features**: rough stroke + corridor + vias + **anchors** (re-resolved); last write wins on the path. Zones are overlapping op-log areas.                                               | Yes                            |
| D8  | Naming              | **Naming is pointing.** Region entities attach by **seed point**, polities by painted value, lines and points by reference.                                                              | Yes                            |
| D9  | Political           | Political paint layers, nested, with a **shared-boundary graph**. Borders snap to rivers and ridges as a derived step.                                                                   | Yes                            |
| D10 | Adjusting output    | **Vias**, **patches** (stable IDs, kept while orphaned), per-op **roughness**, **detach/re-attach** for lines                                                                            | Yes                            |
| D11 | Labels              | Derived from entity names. Settings and overrides stored, sizes in points on paper, local deterministic placement.                                                                       | Yes                            |
| D12 | Entity data         | Core fields + typed custom fields (schema now)                                                                                                                                           | Core fields                    |
| D13 | Elevation           | Derived (h0 → carved h1). Brush ops in the schema.                                                                                                                                       | Derived; brush in M7           |
| D14 | Collaboration       | Real-time co-editing (Yjs, presence)                                                                                                                                                     | Yes                            |
| D15 | Roles               | owner / editor / viewer. Commenter arrives with comments.                                                                                                                                | Yes (M5)                       |
| D16 | Coordinates         | int32, unit fixed per world (1 m / 10 m), delta+varint blobs, versioned format                                                                                                           | Yes                            |
| D17 | Genre               | Genre-agnostic core + content packs + style packs (data)                                                                                                                                 | Fantasy pack + Ink + Parchment |
| D18 | Backend             | Supabase (Auth, Postgres+RLS) + Durable Object per world + **R2 only**                                                                                                                   | Yes (M5)                       |
| D19 | Source of truth     | Postgres owns world metadata (name, visibility, membership). The document owns content.                                                                                                  | Yes                            |
| D20 | Input               | Desktop-first: mouse/trackpad + pen with pressure                                                                                                                                        | Yes                            |
| D21 | Guests              | Local-first guest mode; signing up **claims** worlds with the same UUID                                                                                                                  | Yes                            |
| D22 | Public view         | Revocable public read-only links                                                                                                                                                         | Yes (M5)                       |
| D23 | Image import        | None                                                                                                                                                                                     | —                              |
| D24 | Engine versions     | `engineVersion` recorded per world. Small changes ship freely (scene goldens). Visible changes are announced, with an automatic snapshot before a world's first open on the new version. | Yes                            |

**Foundations, decided up front** (expensive to retrofit):

| #   | Decision         | Choice                                                                                                                                                                                                                      | In R1?   |
| --- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| D25 | Mutations        | Every change is a typed **command** (`doc/commands`) applied as one Yjs transaction. The UI never writes Yjs directly. One entry point for undo, shortcuts, the command palette, tests, and later scripting or LLM helpers. | Yes      |
| D26 | Provenance       | Every derived item carries its sources (op, feature and entity IDs). Used for hover, selection, patches and "why is this here?"                                                                                             | Yes      |
| D27 | Scene list       | The engine emits a **backend-agnostic display list**. Pixi (screen) and SVG (export) are two backends of the same scene, so export always matches the screen. Determinism is tested at scene level.                         | Yes      |
| D28 | Render precision | Rendering is relative to the view or tile origin, so float32 GPU precision never jitters on continental worlds                                                                                                              | Yes      |
| D29 | Origin           | World coordinates are centered on (0,0), so the world can grow in any direction without rewriting geometry                                                                                                                  | Yes      |
| D30 | Text             | opentype.js for metrics, kerning and outlines; SDF glyph atlas generated at runtime from outlines (any character the font has); SVG export uses the outlines. Latin/Greek/Cyrillic in R1; complex scripts deferred.         | Yes      |
| D31 | Packs            | Built-in packs version together with the engine (no separate pack versions). The pack format stays internal until user-made packs exist.                                                                                    | Yes      |
| D32 | Undo             | Per user: only your own changes, last 100 gestures                                                                                                                                                                          | Yes      |
| D33 | Language         | English UI; no translation catalog until other languages are planned (DEFERRED). Map labels accept any Unicode.                                                                                                             | Yes      |
| D34 | Accessibility    | WCAG 2.2 AA for the app UI, fully keyboard-operable, an **outline panel** (entities, layers) as the accessible structure of the map, reduced-motion support                                                                 | Yes      |
| D35 | Browsers         | Desktop Chrome/Edge/Firefox/Safari, latest two versions. WebGL2 required, with a clear message if missing.                                                                                                                  | Yes      |
| D36 | Local durability | `navigator.storage.persist()`, backup nudges for guests (browsers, Safari especially, can evict site data), `.world` export. (An offline-installable PWA is DEFERRED.)                                                      | Yes      |
| D37 | Observability    | Sentry (client, worker, DO) for errors, added once testers use the preview (DEFERRED). Engine timings and doc sizes reported, to know when DEFERRED triggers fire. No product analytics in R1.                              | Yes      |
| D38 | Account deletion | Owned worlds deleted after an export offer; memberships removed; DO and R2 purge job                                                                                                                                        | Yes (M5) |
| D39 | Reference worlds | Fixture corpus including a **heavy continent** that sets performance targets: 10k paint ops, 400 watercourses, 1,500 settlements, 1,000 routes, 600 labels                                                                  | From M1  |
| D40 | CI/CD            | GitHub Actions + Turborepo from M0. Biome + Husky. Lots of tests, **no database teardown** (§3 Testing strategy). `dev` deploys to preview, `main` (fast-forward only) deploys to production (§3 Delivery pipeline).        | From M0  |
| D41 | Public viewing   | Public link = live read-only view (same client engine), plus a PNG preview image for link unfurls. (Pre-rendered tile pyramids for slow devices are DEFERRED.)                                                              | Yes (M5) |
| D42 | Compatibility    | Client ↔ DO handshake with app and schema versions. The DO turns away clients that are too old (prompting a reload). Migrations are additive within a schema major.                                                         | Yes (M5) |

**Administration**

| #   | Decision           | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | In R1?         |
| --- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| D43 | Admin area         | **`/admin` routes inside `apps/web`**, using the same components and tokens. Server-only loaders and actions; the service-role key never reaches the browser.                                                                                                                                                                                                                                                                                                                                        | Yes (M6)       |
| D44 | Admin identity     | **Config, not code:** `ADMIN_USER_IDS` per environment (Supabase user IDs), stored as an environment secret and validated at startup. Missing or invalid config means no admins (fail closed).                                                                                                                                                                                                                                                                                                       | Yes            |
| D45 | Admin protection   | Config check + **MFA** required (`aal2` JWT claim) on every admin request. Cloudflare Access on the `/admin*` path as a free extra layer.                                                                                                                                                                                                                                                                                                                                                            | Yes            |
| D46 | Admin capabilities | Users: search, view profile, worlds, memberships, sizes, last active. Suspend/unsuspend, delete (the D38 flow), transfer world ownership, restore from trash or snapshot. Open a world **read-only** with a required reason. **No impersonation.**                                                                                                                                                                                                                                                   | Yes            |
| D47 | Audit log          | Every admin action (including views of world content) goes to an **append-only** `admin_audit_log` (one table; a trigger blocks updates and deletes)                                                                                                                                                                                                                                                                                                                                                 | Yes            |
| D48 | Entitlements       | The app checks **entitlements** (quotas, features), never plan names. Sources: `default` (config), `grant` (admin exemption with reason and expiry), later `stripe`. Payments are DEFERRED.                                                                                                                                                                                                                                                                                                          | Model + grants |
| D49 | Stats              | Plain SQL queries on demand (signups, active users, worlds, storage, public links), shown with simple charts. Sentry is linked for errors. A rollup table only if queries get slow (DEFERRED). No third-party tracking.                                                                                                                                                                                                                                                                              | Yes            |
| D50 | Canvas             | **Borderless editing canvas** (paper fills the screen). World bounds are enforced invisibly: painting clipped to the world, panning stops at the edge, not-allowed cursor beyond it. Always-visible **scale bar**. The print frame appears per map when composing (M6).                                                                                                                                                                                                                              | Yes            |
| D51 | Enclosed land      | A land stroke that encloses a water pocket fills it, unless water was painted there earlier; water painted later carves lakes. Multi-stroke outlines just work.                                                                                                                                                                                                                                                                                                                                      | Yes            |
| D52 | Live preview       | While drawing, the preview is the exact land the stroke will add or remove (including enclosure fill), held on screen until the engine delivers the new coast.                                                                                                                                                                                                                                                                                                                                       | Yes            |
| D53 | Sign-in            | **Google**, **GitHub**, and **email with a one-time code** (no passwords to store, reset or leak). **Passkeys** too, if Supabase Auth supports them as a sign-in method when M5 starts (otherwise DEFERRED). Optional **TOTP two-factor** in account settings; required for admins (D45). Same verified email across methods = one account. The browser remembers only **which method** last succeeded (never the email) and marks that button "Last used", without reordering or hiding the others. | Yes            |
| D54 | Account menu       | Header avatar opens the account menu (account settings, theme, sign out). Avatar: the sign-in provider's photo, else Gravatar (SHA-256 of the email; disclosed in the privacy policy), else initials. Guests see a "Sign in" button instead, never an empty avatar.                                                                                                                                                                                                                                  | Yes            |

### Flows

- **Guest:** open the site → editor works immediately → worlds listed locally → "Sign up to save to the cloud and share".
- **Login → world selector:** RLS-filtered `worlds` sorted by `updated_at`, with thumbnails, "New world" and Trash. A world opens to its maps (`map_views_index`, nested by detail map).
- **Open world:** render from IndexedDB → connect to the DO (JWT or public token) → Yjs exchanges what's missing.
- **Save:** there is no Save button. Each gesture is one Yjs transaction.
- **Claim:** RPC creates rows with the existing UUID → push the full state → rewrite guest IDs.
- **Versions:** nightly while active + "Save version as…" → R2. Restore is applied as a new edit.
- **World file:** `.world` export/import (Yjs state + metadata). Lets guests back up, and anyone move worlds around.
- **Public link:** toggle on → token. Viewers get a live read-only map, and link unfurls show the latest PNG preview. Rotating the token revokes the link.

---

## 5. Augmentation pipeline & look

| Step                              | Technique                                                                                                                                                                                                                                                                                                                                                                                                                   | Borrow from                   |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Stroke cleanup**                | Pointer Events → `perfect-freehand` → simplify → Chaikin/Catmull-Rom smoothing                                                                                                                                                                                                                                                                                                                                              | perfect-freehand, simplify-js |
| **Surface (land/water)**          | Fold the surface paint layer (Clipper2, source op carried in Z) → classify landmass / sea / lake by connectivity                                                                                                                                                                                                                                                                                                            | —                             |
| **Coastline (sea-level contour)** | After mapgen4: rasterize painted land on a world-anchored grid at design-scale resolution → exact signed distance field → add domain-warped fractal noise (fixed world-space octave ladder) scaled by each stroke's blended corridor × roughness, only in the band where it can flip the sign → marching squares at sea level → light corner cutting. Islets and inlets emerge; the coast never strays beyond the corridor. | mapgen4 (Red Blob Games)      |
| **Water treatment** (per style)   | **Echo lines** (Ink): Clipper2 offsets in **paper mm**, merged across islands, lightly noised, vector. **Shallow band** (Parchment): GPU distance field (jump flooding) → shader.                                                                                                                                                                                                                                           | O'Leary; JFA write-ups        |
| **Continent generator**           | Noise heightmap + falloff → threshold → marching squares → **surface paint ops** (fully editable, the same as hand-drawn)                                                                                                                                                                                                                                                                                                   | Azgaar FMG, mapgen4           |
| **Heightfield h0**                | Distance to coast + relief layer + ridges + elevation ops + low-frequency noise                                                                                                                                                                                                                                                                                                                                             | mapgen4                       |
| **Watercourses**                  | Lowest-cost path inside the corridor on h0, through vias, to re-resolved anchors. Meanders, flow, width downstream.                                                                                                                                                                                                                                                                                                         | O'Leary, Azgaar               |
| **Carved h1**                     | River valleys carved into h0, so contours, roads and hillshade agree with the rivers                                                                                                                                                                                                                                                                                                                                        | mapgen4 erosion ideas         |
| **Relief glyphs**                 | Hierarchical cell-hashed scatter in relief regions. Size from distance to ridge or centerline. Back-to-front. Procedural glyphs.                                                                                                                                                                                                                                                                                            | O'Leary mountains             |
| **Cover**                         | Cover regions → stipple / tree glyphs / dune strokes by style, density from distance to edge, gaps around rivers and roads                                                                                                                                                                                                                                                                                                  | —                             |
| **Routes & bridges**              | Routing profile per class on h1, avoiding water → bridges derived at crossings, sized to river width                                                                                                                                                                                                                                                                                                                        | A*/Dijkstra                   |
| **Political**                     | Fold → shared-boundary graph → snap edges to watercourses/ridges → clip children to parents → borders drawn **once** per edge                                                                                                                                                                                                                                                                                               | Azgaar states                 |
| **Settlements**                   | Dot or Voronoi cell blob by design scale and importance, at the anchor                                                                                                                                                                                                                                                                                                                                                      | Watabou-style ideas           |
| **Labels: areas**                 | Centerline (pruned Voronoi skeleton) → longest smooth path → curved, letter-spaced text                                                                                                                                                                                                                                                                                                                                     | O'Leary; MapLibre             |
| **Labels: lines**                 | Straightest stretch, upright, repeated on long lines                                                                                                                                                                                                                                                                                                                                                                        | MapLibre (BSD-3)              |
| **Labels: points**                | 8 candidates, local collision, rounded deterministic scoring                                                                                                                                                                                                                                                                                                                                                                | Classic cartography           |
| **Label polish**                  | MSDF text, soft halo in the paper color, knockout mask under text                                                                                                                                                                                                                                                                                                                                                           | PixiJS filters                |

### Rendering notes

- Each view renders at its design scale; editor zoom magnifies (0.25×–8×). Tiles cache rasterized layers per magnification band.
- Linework stays **vector** (crisp, SVG-exportable). Shaders are used only for painted effects (shallow bands, hillshade, paper texture).
- Glyphs and stipple are instanced (100k+ instances at 60 fps).

### Art direction (decided)

All styles render **the same derived geometry**, and any style can render any content pack.

**Style 1, "Ink" (default; the M0 target).** Goal: **sleek, professional cartography** in black ink: crisp line weights, a clear hierarchy (bold coast, softer water lining), smooth natural coastlines without jitter, generous white space. Inspirations include the owner's hand-drawn map ([`docs/reference/own-ink-map.jpeg`](docs/reference/own-ink-map.jpeg)) and classic engraved and atlas water-lining, but no single reference is the target; avoid overfitting to any one drawing.

| Element        | Look                                                                               | How                                                         |
| -------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Coastline      | Bold, roughened shoreline                                                          | Noised surface edges, stroked                               |
| Water          | **2–3 echo lines**, thinner and wider apart going out, **merging between islands** | Paper-mm Clipper2 offsets, merged, lightly noised           |
| Forests        | **Stippling**: dense dots, darker toward edges, clearings, lakes cut out           | Hierarchical blue-noise dots, density from distance to edge |
| Mountains      | Ink peaks hatched on one side, clustered on ridges, may sit inside forests         | Procedural glyphs above cover                               |
| Hills / marsh  | Small inverted-V marks / short horizontal dashes                                   | Glyph scatter                                               |
| Rivers         | Thin tapered lines; big rivers as double lines                                     | Width from flow                                             |
| Roads          | Dotted lines                                                                       | Dash pattern per class                                      |
| Towns / cities | Small circles / **cell-cluster blobs**                                             | Voronoi cells in a noised blob                              |
| Labels         | Small hand-lettered caps, spaced out for regions                                   | Hand-lettered OFL font or Hershey single-line fonts         |

A whimsical variant (icons, sea creatures, lollipop trees, like the jashii.com map) is a different glyph set within Ink.

**Style 2, "Painted parchment" (R1).** Reference: "The Long Rest" (newsberg.org). Teal sea, parchment land, sage forests of dense tree glyphs, ink mountains with tan fill, cliff escarpments, a darker shallow band inside the coast, straight navigation lines across the sea, compass rose, serif small-caps labels. City medallions need uploaded art (DEFERRED).

**Style 3, "Topographic" (M7).** Labeled contours + hillshade from h1, flat cover fills, road hierarchy by color and weight, grid with edge labels, condensed sans labels, military symbols via the military pack. It also proves the core is genre-neutral.

**Still to review:** the Reddit "all layers applied" reference (it couldn't be fetched automatically; needs a local copy).

### Export

- **SVG** is first-class (Ink is mostly linework), plus **PNG** (tiled offscreen render at print DPI) and the **`.world` file**.

---

## 6. Borrowed work & references

**Study first:**

- **Red Blob Games / mapgen4** (Amit Patel): noise, terrain, rivers.
- **Azgaar's Fantasy Map Generator** (open source): heightmaps, rivers, states/borders, labels.
- **Martin O'Leary**, "Generating fantasy maps" / Uncharted Atlas: erosion, mountain glyphs, label scoring.
- **MapLibre GL JS** symbol placement: curved labels, collision, upright text.
- **Jump flooding algorithm** write-ups.
- **Watabou** generators: settlement shapes (ideas only).
- **UX reference:** Inkarnate, Wonderdraft, Dungeondraft (stamp/brush tools; our gap is context-aware augmentation).

**License hygiene:**

- Techniques and ideas are always fair game.
- Verify the license before copying code: MIT/BSD/Apache are OK with attribution; no GPL/AGPL/non-commercial.
- Keep `THIRD_PARTY_NOTICES.md` from day one.
- Use only procedural, commissioned or CC0 art.

---

## 7. Repo layout

```
map/
  apps/
    web/            SvelteKit: routes, API, auth, world selector, editor UI, /admin
    realtime/       Cloudflare Worker exporting the WorldRoom Durable Object
  packages/
    doc/            Yjs schema (Zod), geometry encoding, migrations
    engine/         Pure derivation pipeline (Web Worker; portable to WASM/server)
    packs/          Built-in content + style packs (data, versioned)
    scene/          Backend-agnostic display list types + builders
    render-pixi/    Screen backend: PixiJS layers, shaders, glyph renderers
    export-svg/     SVG backend (print/export)
    shared/         Seeded hashing/noise, math, constants
  supabase/
    migrations/     Schema + RLS
    tests/          pgTAP
  fixtures/worlds/  Reference worlds (incl. the heavy continent) for tests and benchmarks
  docs/reference/   Style references (own work only; others linked)
  CLAUDE.md  PLAN.md  DATA_MODEL.md  DEFERRED.md  DESIGN_REVIEW.md  THIRD_PARTY_NOTICES.md
```
`engine`, `doc`, `packs` and `scene` contain no DOM, Pixi or vendor code. pnpm strict dependencies and Biome `noRestrictedImports` enforce the boundaries.

---

## 8. Milestones

Each milestone ends with a concrete exit criterion. Estimates are part-time and optimistic. Expect R1 in roughly **7–9 months**.

- **Usability checkpoints:** 3–5 target users (TTRPG players and GMs) try the tool at the end of **M0, M2 and M4**. Findings feed the next milestone.
- **Contingency:** if M0–M4 overrun by more than 6 weeks, R1 ships with cloud sync + read-only sharing, and live co-editing moves to R1.1 (no data model change).

### M0: Ink coastline spike (2–3 weeks)

- SvelteKit + Pixi canvas, a fixed design scale with magnification, pen-aware land brush and eraser (surface paint ops).
- CSS token layer (primitives → semantic tokens, light + dark) and the token bridge for canvas overlays, set up before any UI is built (CLAUDE.md).
- CI pipeline and package-boundary checks (D40). (Sentry moved to DEFERRED.)
- World-space noise displacement down to paper resolution. **Echo lines** that merge between islands.
- **Exit:** a hand-drawn archipelago that reads as professionally produced cartography (clean hierarchy, no jitter or artifacts), at 60 fps while magnifying.

### M1: Document & engine foundation (3 weeks)

- `packages/doc`: Zod schemas (DATA_MODEL §4), geometry encoding, migration runner. Time fields present but unused.
- Paint-layer fold with Clipper2 Z provenance, per-op roughness, IndexedDB fold cache.
- Undo/redo (one gesture = one transaction), y-indexeddb, **guest world list**, `.world` export/import.
- Engine worker with the DAG skeleton, bbox invalidation, memoization. (Tile-local folding and the seeded continent generator moved to DEFERRED.)
- **Command layer** (D25), **provenance** (D26), **scene list** with the Pixi backend (D27/D28), centered coordinates (D29).
- Outline panel skeleton (D34), `storage.persist()` + backup nudges (D36).
- Fixture corpus incl. the heavy continent (D39); scene-level golden tests.
- **Exit:** reload restores exactly. Editing one bay recomputes only that region. Visual regression passes in three browsers.

### M2: Terrain (5–6 weeks)

- Pack system skeleton; fantasy pack as the first consumer.
- Relief layer + ridge lines + hierarchical glyph scatter. Cover layer (stipple, tree glyphs).
- Naming by pointing: landmass, sea (with reach), lake, range and forest entities.
- h0 → watercourses (corridor routing, vias, re-resolved anchors, tributaries, width) → carved h1.
- Snap previews, Alt to disable, magnification-based corridor.
- **Exit:** painting mountains across a river re-routes it believably. Drawing a river feels effortless. Naming a forest survives merging it with another.

### M3: Civilization & politics (4–5 weeks)

- Settlements and sites with anchors; cell-blob settlements.
- Routes with class routing profiles; derived bridges.
- Political layers: paint + border tool, nesting, shared-boundary graph, natural snapping. Zones.
- **Exit:** road A→B threads a pass and bridges the river unaided. Moving a river moves the border along it, with no slivers.

### M4: Labels & overrides (5–6 weeks, the hardest polish)

- Area, line and point placement; local deterministic collision; text stack (D30: opentype.js metrics/kerning, runtime SDF atlas, outline export), halos, knockout.
- Manual label overrides, per-view settings. **Patches** and **detach/re-attach**.
- **Exit:** a dense map with 50+ labels reads cleanly with no nudging. Nudging one label moves nothing far away.

### M5: Accounts, cloud & collaboration (3 weeks)

- Supabase Auth, schema, RLS + pgTAP. World selector, trash, rename (Postgres-owned metadata).
- WorldRoom DO: JWT, roles (owner/editor/viewer), presence, migrations, size limits.
- Guest claim. Invites. Public read-only links + preview image (D41). Thumbnails to R2.
- Sign-in (D53): Google, GitHub, email one-time code, passkeys if supported, optional TOTP two-factor, "Last used" method remembered per browser. Account menu with avatar (D54).
- Version handshake (D42), auth in the first WebSocket message (never in URLs), account deletion (D38).
- Billing alerts on Cloudflare and Supabase.
- **Exit:** two browsers co-edit live, and a viewer can't write. A guest world survives sign-up intact. A public link opens read-only in a private window.

### M6: Maps, export & polish → **R1** (4 weeks)

- Multiple views, **detail maps** ("Detail map of this area"), view-local features, decorations (frame, compass, scale bar, cartouche).
- SVG + PNG print export. Parchment style. Version history (snapshots + restore).
- Full disaster-recovery **restore drill** (DO loss → R2 snapshot; Postgres backup restore).
- **Admin area v1** (D43–D49): config-driven admins, MFA, user management, read-only world view with reason, audit log, entitlement grants, on-demand stats.
- Engine-change flow: announcement + automatic pre-change snapshot, exercised once.
- **Exit:** an 8k print export, and a detail map clearly consistent with its parent.

### M7: Depth (R1.1)

- Elevation brush; contours + hillshade; **Topographic** style; grid systems.
- Comments + the commenter role.
- **Exit:** a topographic rendering where every river crosses contours correctly.

Everything after M7 is in **[DEFERRED.md](DEFERRED.md)**.

---

## 9. Risks

| Risk                                                     | Mitigation                                                                                                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aesthetics don't land                                    | M0 is only about the look, judged as professional cartography (not against any single reference)                                                                                                                                            |
| Label quality                                            | Its own milestone, borrowed techniques, local placement, manual overrides                                                                                                                                                                   |
| Cross-browser drift                                      | Integer hashing, rounded decisions, ID tie-breaks, three-browser visual regression                                                                                                                                                          |
| Engine changes alter maps                                | Scene goldens keep small changes imperceptible; visible changes are announced with automatic pre-change snapshots                                                                                                                           |
| Paint-layer folds get slow on big worlds                 | Per-prefix fold cache, bbox-local refolds. Server compaction is ready to add (DEFERRED trigger: doc > 10 MB or fold > 50 ms).                                                                                                               |
| Scale range (~100 km ↔ 20,000 km)                        | Fixed unit per world, meters/mm parameters, generators tested at both presets                                                                                                                                                               |
| Border snapping artifacts                                | Shared-boundary graph; snapping edits edges once; property tests for no gaps or overlaps                                                                                                                                                    |
| Region naming confusion (merges/splits)                  | Seed-based locators, "unplaced" list, both names kept on merged regions                                                                                                                                                                     |
| Fantasy assumptions in the core                          | No genre names in `engine`; Topographic + modern pack as second consumers (M7 / DEFERRED)                                                                                                                                                   |
| RLS mistakes                                             | One helper function; pgTAP for every policy                                                                                                                                                                                                 |
| Guest data loss (browser evicts storage)                 | `storage.persist()`, backup nudges, `.world` export, prominent "sign up to keep this safe"                                                                                                                                                  |
| Cold opens of big worlds                                 | The fold is stored in IndexedDB, so reopening a 1,000-stroke world takes ~0.5 s. A first open (e.g. after import) still folds every stroke; tile-local folding, pre-rendered public tiles and a shared derived cache are ready in DEFERRED. |
| Untrusted document data from a buggy or malicious editor | Tolerant per-record Zod parsing: invalid records are quarantined and reported, never crash the editor. The DO enforces size limits.                                                                                                         |
| Version skew between clients during deploys              | Handshake (D42), additive migrations, forced reload for clients that are too old                                                                                                                                                            |
| Admin account compromise                                 | Config allowlist + MFA (`aal2`) + Cloudflare Access on `/admin*`, append-only audit log, service-role key server-only, no impersonation                                                                                                     |
| Admins snooping on user content                          | World content opens read-only, only with a stated reason, always audit-logged. Disclosed in the privacy policy.                                                                                                                             |
| Solo-dev scope creep                                     | Explicit DEFERRED.md; each milestone has an exit criterion                                                                                                                                                                                  |
| Vendor lock-in                                           | `engine`/`doc`/`packs` vendor-neutral; Postgres is standard; Yjs runs anywhere                                                                                                                                                              |

---

## 10. Non-goals (won't do)

- Tactical scale: street grids, building footprints, real-terrain import (DEM/OpenStreetMap).
- Image import of any kind (trace layers, auto-tracing).
- AI image generation in the pipeline.
- Server-side rendering or simulation (beyond optional thumbnails/exports later).
- Native mobile apps.
- Admin impersonation of users (support views are read-only and audited).
- Admins defined in code (always config, D44).
