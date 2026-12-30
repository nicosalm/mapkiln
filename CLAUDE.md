# MapKiln — working notes

Start with the Current and Next up sections of [PROGRESS.md](docs/claude/PROGRESS.md). The planning docs are too long to read whole, so search them for what the task touches: [PLAN.md](docs/claude/PLAN.md) (architecture, numbered decisions, milestones), [DATA_MODEL.md](docs/claude/DATA_MODEL.md) (schema), [DEFERRED.md](docs/claude/DEFERRED.md) (postponed work).
Quality bar: in-depth and high quality. Cut scope by deferring (and logging the item in DEFERRED.md), never by shipping something half-done.
**Simple and agile, not enterprise:** choose the simplest design that meets the quality bar. Add process or machinery only when a measured need appears. Put quality where users see it.

## Code standards

**Modular and extensible**

- Respect package boundaries (pnpm strict dependencies + Biome `noRestrictedImports` enforce them). `engine`, `doc`, `packs`, `scene`, `shared` and `text` contain no DOM, Pixi, Svelte or vendor code. Rendering backends (`render-pixi`, `export-svg`) only consume scene lists and never touch the document. UI talks to the engine only through its typed worker API.
- **All document writes go through typed commands** (`doc/commands`). Never write Yjs directly from UI or tools.
- **Every derived item carries provenance** (its source op, feature or entity IDs).
- **The screen and export draw the same scene list.** A visual change in one backend without the other is a bug.
- Extend through **registries**, not conditionals. Tools, generators, routing profiles, cover and water treatments, and decorations each register under a class or kind ID. Adding one should not touch a central `switch`.
- No genre in core code. Fantasy, modern and military specifics live in pack data (`packages/packs`).
- Engine steps are pure functions of their inputs and seed. No hidden state, no `Date.now()`, no `Math.random()`.

**No magic numbers**

- Every tunable value is a named constant, beside the code that uses it, or comes from pack or style data. Literal `0`, `1` and `-1` are fine as identities or indexes.
- Names carry units: `grainMm`, `corridorPx`, `radiusM`, `durationMs`, `quantumM`.
- Visual values (colors, spacing, radii, type sizes, motion durations) come from design tokens only.

**Minimal comments**

- Code explains _what_ through names and structure. Comment only the non-obvious _why_: an invariant, a determinism constraint, a workaround with its reason.
- No commented-out code, no restating comments, no TODOs without a DEFERRED.md entry.

**Performant**

- Budgets (PLAN §2): one-feature edit < 16 ms, regional edit < 100 ms, otherwise progressive. 60 fps while magnifying.
- Hot paths use typed arrays and avoid per-frame allocation. Heavy work goes in the engine worker. Instanced rendering for anything drawn in numbers.
- Measure before optimizing. Add a benchmark or performance test when changing a hot path.
- Engine timings come from `pnpm --filter @map/engine perf` (stage by stage, medians). Frame cost comes from `PERF=1 pnpm --filter web test:e2e magnify`: a laptop-size canvas at two device pixels, frame cap off. A reading under the cap says nothing.
- A cache must give what a fresh computation gives, bit for bit: key it by everything the result reads, and test it against a fresh run.

**Determinism** (PLAN §1)

- Noise seeded by world position. No `Math.sin/cos/exp/pow` in noise or hash code. Integer coordinates.
- Discrete choices compare rounded scores and break ties by ID. Scatter is cell-hashed and hierarchical, with stable IDs.

## UI and UX standards

**CSS variables from day one**

- All UI styling goes through **CSS custom properties**, in two tiers:
  1. **Primitives:** the raw palette and scales (`--neutral-0…950`, `--blue-…`, `--radius-base`, `--duration-…`).
  2. **Semantic tokens** named for their role, which reference primitives: `--surface`, `--surface-sunken`, `--surface-raised`, `--surface-hover`, `--overlay`, `--fg`, `--fg-muted`, `--accent`, `--border`, `--focus-ring`, `--danger`, `--selection`, `--snap-target`, ...
- Everything lives in `apps/web/src/lib/styles/tokens.css`. `layout.css` exposes the semantic tokens to Tailwind (`bg-surface`, `text-fg-muted`, `border-border`) and maps shadcn's vocabulary (`primary`, `muted`, `popover`...) onto the same roles, so there is one source.
- Components and Tailwind utilities use **semantic tokens only**. Never raw hex/rgb values, and never primitives directly.
- **Light and dark from day one.** `mode-watcher` toggles `.dark` on `<html>`: a Dark theme button that follows the system until pressed (with accounts, System / Light / Dark in the account menu, PLAN D54). Themes only **redefine semantic tokens** under `.dark` (or future theme classes). Every UI change is checked in both modes.
- Canvas overlays (selection, snap highlights, handles, cursors drawn in Pixi) read the same tokens through the one bridge, `#lib/theme/canvas-tokens.ts`, refreshed on theme change. No colors are hard-coded in render code.
- The editor UI theme is separate from **map style packs** (`packages/packs/src/styles`). Map colors come from the style pack, not from UI tokens.

**Toasts**

- All toasts go through `notify` (`#lib/notify.ts`: success / info / warning / error with fixed durations), rendered by the single themed `<Toaster>` in the root layout. Never call `svelte-sonner` directly.
- Error messages use the wording in `#lib/failures.ts`. Say what failed ("Could not save the photo", `couldNot`), then what to do next (`TRY_AGAIN`, `CHECK_CONNECTION`, `RELOAD_TO_UPDATE`). Name the action instead of writing "That did not work". Never show an error's own message to the user.

**Imports**

- The app uses Node subpath imports (`#lib/...`), which need explicit files: `#lib/editor/tools.js` (TS modules use `.js`), `#lib/components/ui/button/index.js` (no folder indexes), `.svelte` for components. Inside `src/lib`, prefer relative imports.
- Pages are drawn in the browser (`export const ssr = false` in the root `+layout.ts`). The exception is the admin area, which renders on the server so that anyone but an admin is answered as by a page that does not exist (PLAN D43). A page's head is the server hook's to write (`lib/server/head.ts`, PLAN D116): a page adds its title in `<svelte:head>` and nothing a crawler or a link's preview is meant to read.
- What a search engine may list is one rule in `lib/server/indexing.ts` (PLAN D116). A new page of the site goes into `PUBLIC_PAGES` or is kept out on purpose, and a test fails until it is one or the other. Never add a robots tag to a page.

**Visually consistent**

- One token set (color, spacing, type scale, radius, elevation, motion) for both themes. Build UI from shadcn-svelte/bits-ui components; no one-off styled controls.
- The interface is fired tile (PLAN D128). What answers a press is a tile on a foot (a button's variants, `shadow-foot`); a field, and whatever is chosen or current, is let in (`inset-shadow-field`, `HELD`). A card over the map is `FLOAT_CARD`, a readout `READOUT`, a card on a page `PAGE_CARD`, a native radio `RADIO` (`styles/surfaces.ts`): never spell a border and a shadow out again, and never `shadow-sm` or `shadow-md` on the interface.
- What opens (a menu, a tooltip, a dialog) opens at once: no fade, zoom or slide. A control answers the pointer in `--duration-press`. Nothing else moves unless it says work is under way.
- The interface is set in Kiln Sans, in its larger cut (`font-sans`, PLAN D108); a control carries `font-sans` itself, so it is the same on a page of the site.
- One icon set (Lucide), one tooltip style, one way to show shortcuts, consistent placement of panels and toolbars.
- The same action has the same name, icon and shortcut everywhere.
- One bar stands over every page but the editor (`site-header.svelte`), and a page to work in opens with `page-head.svelte`: its name, and what acts on the whole page at the row's other end (PLAN D115). A page's own actions go in its head, never in the bar, and a page with more than one view ends its head in `page-tabs.svelte`, each view with an address of its own. A policy is written in `policy-page.svelte`, each of its sections a `policy-section.svelte`.
- Something being done right now is named inside `<Busy>` (`components/busy.svelte`), its ellipsis still and a dot beside it pulsing: Saving, Exporting. An ellipsis that says a dialog follows is written as text.
- A page under the site's bar scrolls with the window, which keeps room for its scroll bar (`site-frame.svelte`, PLAN D121). Never give a page a scroller of its own: the bar moved aside, pages opened part way down and the window scrolled as well.
- A scale (the zoom, a name's or a peak's size) is shown as times, always to one decimal place so its width holds: 1.0×, 1.2×, 16.0×. Never as a percent (`timesOf`).
- A key the editor answers to is bound from `shortcuts.ts`, `tools.ts` or `stages.ts` and listed in `key-list.ts`, which the keys dialog and Help show (PLAN D123). A test fails until a new key is listed.
- A key named in a sentence (a tool's hint) is written with `keyCap` and shown as a key cap, called what the keyboard in use calls it (`#lib/editor/shortcuts.ts`, `keyed-text.svelte`): Option on an Apple keyboard, Alt on any other. Never spell a key out in the words.

**Copy** (PLAN D96, D97)

- Professional, plain and specific: complete sentences and exact terms, neither casual nor enterprise. Say what the product does and show it with a real render.
- A label, heading or option uses the standard term for the thing (Members, Visibility, Preview), never a conversational paraphrase of it ("Who else can see it"). A sentence the reader cannot act on is cut ("Only the people in it can open it.").
- Write full, everyday sentences about what people do and what they get ("Close a shape, and it will be filled automatically."). Do not describe mechanisms, and do not clip a sentence into a rule ("Closed shapes fill automatically.") or a fragment ("No account required."). It should still be well written, so read it aloud.
- An ellipsis is three periods (`...`), never the `…` character; `ellipsis.test.ts` fails on it.
- No hype or filler (unleash, elevate, seamless, effortless, magical, supercharge, empower, journey, embark, next-level, game-changer, cutting-edge, revolutionary), no "Whether you're a … or a …", no lists of three for rhythm, no emoji bullets. `voice.test.ts` fails on the words.
- No generative AI anywhere: no generated images, names, lore or copy. Images are maps made in MapKiln.
- Draft factual copy only; the owner writes the copy that carries the voice and approves every public word.

**Accessibility**

- WCAG 2.2 AA for the app UI: everything keyboard-operable, visible focus, labeled controls, `prefers-reduced-motion` respected. Map content is reachable through the outline panel.

**Intuitive**

- Smooth first: instant feedback, then refinement. Snaps are previewed before they commit, and Alt disables snapping. One gesture is one undo.
- Direct manipulation over dialogs. Naming is pointing: click a thing and type.
- Cursors and hover states describe exactly what a click or drag will do in the current tool.

**No false affordances**

- Anything that looks interactive is interactive; anything interactive looks it.
- No controls for features that don't exist yet: no "coming soon" buttons, no dead menu items.
- Disabled controls say why (a tooltip with the reason and how to enable it). Such a control keeps `aria-disabled` and the `UNAVAILABLE` look (`styles/surfaces.ts`), never `disabled` inside a wrapper: it stays one stop of the Tab key, so the keyboard can read why (PLAN D123).
- Handles appear only where dragging works. Snap highlights appear only when releasing will actually snap. Previews match the committed result.
- What answers a press shows the hand, as a link does (`layout.css`, PLAN D127). Never give such a thing `cursor-default`, which components from shadcn arrive with.

## Tests

- Every change ships with tests for what can break. Every bug fix starts with a failing regression test.
- Keep the suite fast enough to run on every push. Time a slow file run alone (`vitest run <file> --reporter=verbose`): run with the others, every test looks slower than it is. A cost repeated in every test of a file is setup; fix it once rather than merging or deleting tests.
- Engine and doc invariants get **property tests** (fast-check), not just examples.
- New UI components get component tests with axe checks and keyboard paths.
- Rendering changes update scene goldens deliberately (review the diff), never blindly.
- **No database teardown.** Never truncate, reset or roll back shared test databases. Create data through factories with unique IDs and assert only on your own data (never on table counts). Tests must pass on a database full of other tests' data, and in parallel. A test that truly needs a clean precondition uses a separate instance, cleaned **before** the test, never after.

## Admin & entitlements

- Admins come only from the `ADMIN_USER_IDS` environment config (validated, fail closed). Never hard-code user IDs or emails.
- Every admin action writes to `admin_audit_log` **before** it runs. Content views need a reason. No impersonation.
- The service-role key is used only in three server-only modules: `/admin` (loaders and actions), the Stripe webhook, and the DO's mirror and purge job. Never in shared modules or the browser.
- Feature and quota checks ask for **entitlements** (`can(entitlements, 'exportSvg')`, `quota(entitlements, 'maxWorlds')`), never plan names.

## Tooling & workflow

- Format and lint with **Biome** (`pnpm format`). Husky runs it on staged files at commit and runs `check` + `test` before push.
- **Commits (owner's preference):** few, large commits that batch similar work. One-line messages in plain wording: **start with a lowercase letter** (proper nouns inside the message keep their capitals), **no colons**, no `feat:`/`fix:` style prefixes, and **no Co-Authored-By or other trailers**. Don't spam many small commits. Example: `tune ink style with water lining and cleaner coasts`.
- Update [PROGRESS.md](docs/claude/PROGRESS.md) at each milestone (and when a milestone's scope changes).
- **Branches:** work on `dev`: a push is tested, then deployed to preview. `main` is production and moves only by a pull request from `dev`, merged once its browser tests pass and Nico has signed it off; the merge deploys. Never push to `main`, and never merge into it without Nico's word.
- Database migrations are additive first (removals in a later PR), with pgTAP tests for every RLS policy. After one is applied locally, `pnpm gen:types` regenerates the client's types (`lib/supabase/database.types.ts`); a function argument Postgres takes as null is listed in `lib/supabase/types.ts`.

## Process

- **Docs:** `docs/` is written for people and `docs/claude/` for AI tools. Nobody should need `docs/claude/` to run, understand or release MapKiln: when a change alters any of that, update the page in `docs/`, and keep it short and current. No audits, handoffs or session notes in the repo.
- Update PLAN/DATA_MODEL when a decision changes. Log anything postponed in DEFERRED.md.
- Judge rendering as sleek, professional cartography.
