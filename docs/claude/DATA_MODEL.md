# DATA MODEL

Companion to [PLAN.md](PLAN.md). This document defines what is stored, where it lives, and why. Decisions are numbered in **PLAN §4** (D1 onward) and referenced here. Deferred work is tracked in [DEFERRED.md](DEFERRED.md).

The TypeScript-style types below become **Zod schemas** in `packages/doc`, which is the single source of truth for validation.

---

## 1. Where data lives

```
┌──────────── Supabase Postgres (RLS) ────────────┐
│ profiles, worlds, world_members, world_invites, │
│ map_views_index (mirror), world_versions        │
│ Owns WORLD METADATA: name, description,         │
│ visibility, thumbnail key, membership.          │
└─────────────────────────────────────────────────┘
┌──────── Cloudflare Durable Object "world:<id>" ─┐
│ The live Yjs WorldDoc (authoritative CONTENT)   │
│ SQLite: Yjs update log, periodically merged     │
│ Presence (cursors, tool, selection), not saved  │
│ Role enforcement, schema migrations             │
└─────────────────────────────────────────────────┘
┌──────── Cloudflare R2 (the only blob store) ────┐
│ thumbnails/, versions/, cards/, exports/        │
└─────────────────────────────────────────────────┘
┌──────── Browser ────────────────────────────────┐
│ IndexedDB: Yjs doc per world (y-indexeddb),     │
│   guest world list; per world, the paint fold,  │
│   the derived scene and the picture for its     │
│   card (caches only)                            │
└─────────────────────────────────────────────────┘
```

**Rules**

- **One source of truth per fact.** Postgres owns world-level metadata (name, description, visibility, membership). The Yjs document owns content (geometry, entities, views, styles). The only copy is `map_views_index` (view names for the project selector), pushed by the DO, batched every ~30 s.
- **One Yjs document per world.** Records reference each other **only by string ID**, never nested Y types, so a world can be split into several documents later (DEFERRED).
- **Derived output is never stored on the server.** Clients may cache it locally.

---

## 2. Coordinates, scale, time

### 2.1 World coordinates (D16)

- **Quantized int32s**, in a unit fixed per world at creation (`surface.quantum`, meters per unit):

  | Preset      | quantum | Range (±) | Typical world                                 |
  | ----------- | ------- | --------- | --------------------------------------------- |
  | Regional    | 1 m     | 2,147 km  | A country, an island chain, a campaign region |
  | Continental | 10 m    | 21,474 km | Continents up to Earth-sized worlds           |
- Integers make geometry deterministic and match **Clipper2**'s integer internals. The engine computes in float64 meters.
- **Centered origin** (D29): (0,0) is the world's center, so growing the world in any direction changes only `surface.width/height`, never stored geometry.
- Rendering subtracts the view or tile origin before handing coordinates to the GPU (D28). float32 is never asked to hold continental-scale absolute positions.
- Generators and noise are parameterized in **meters** (world things) or **millimeters on paper** (drawn things, §2.3), never in coordinate units.

### 2.2 Surface (D1: flat now, sphere left open)

```ts
type Surface = {
	kind: 'flat';
	width: number;
	height: number;
	quantum: number;
	originX?: number;
	originY?: number;
}; // width/height in coordinate units; origin, the world's middle in units (0 until it is resized, PLAN D133)
// meta.weather?: { minX, minY, maxX, maxY } in meters: every extent the world has had, written by each resize; its climate and rain are worked out within it, so moving an edge in only crops (PLAN D133)
// future: | { kind: 'sphere'; radius: number }
```

- The engine only reaches geometry through a `SurfaceOps` interface (distance, noise sample point, wrap, projection).
- Noise is always sampled in **3D** ((x, y, 0) now; a point on the sphere later).
- Recommended proportion **2:1**, so a world can later become a globe via an equirectangular projection.

### 2.3 Map scale: world units vs paper units (D5)

Two kinds of size exist, and the model keeps them apart:

- **World sizes** (meters): coastline shape, river courses, a forest's extent, how wide a corridor is.
- **Paper sizes** (millimeters at the view's design scale): how far the coast's dark line reaches, the edge under a silhouette, the grain of tree cover, line weights, label point sizes. These come from the **style pack**.

Every map view has a **design scale**, derived from its extent and paper size (`MapView.paper`, §4.9). The editing canvas is **borderless** (PLAN D50): no sheet is drawn while editing, and the world's bounds are enforced invisibly. Zooming in the editor **magnifies** that composition, like looking at a print through a loupe. To get _more detail_, the user creates a **detail map** (a new view at a finer scale) in one click. Consequences:

- Level of detail is predictable: it is a property of the map, not of the zoom level.
- Noise octaves go down to about 0.2 mm on paper at the design scale. A detail map has a finer design scale, so its coastlines are rougher at the small end.
- Scatter is **hierarchical** (the peaks at a coarse scale are a subset of those at a finer scale), so a detail map is clearly the same mountains, with more of them.
- Terrain is sized on paper too (peak spacing, how far a slope runs, how far relief ramps in from a painted edge), because it is drawn lifted by a fixed amount on paper: its slopes then read the same at every map scale. Heights are in meters.

### 2.4 Ground and page (PLAN D57)

A style may show the terrain **tilted**: every point is drawn up the page in proportion to its height, and nearer (southern) ground hides what lies behind it. So a position can mean two things:

- its **ground position** (world x, y): where the thing is. Everything stored is a ground position: paint strokes, features, anchors, seeds, manual label positions.
- its **page position**: where the tilted view draws it. Never stored; computed when the scene is built.

Rules:

- Pointer input is mapped from the page back to the ground before any command (a pointer over a mountain means the mountain, not the plain behind it).
- Everything natural is drawn in the surface itself, which the backends lift. So are a realm's band and a border's line (PLAN D74): they lie on the ground, and nearer ground hides them as it hides the ground. Lines people add are lifted with the ground and cut where nearer ground hides them: routes are (PLAN D76). Labels are lifted with the ground they stand on and drawn whole: no ground is drawn over a name (PLAN D80, the owner's call).
- All of this goes through one module (`@map/scene` `ground.ts`), on the same heights the terrain is drawn from. A style with no tilt makes it the identity (plan view).
- The Measure tool reads the ground under each end of its line: what it says is how far apart the two places lie, however high either stands.

### 2.5 World time (D4)

```ts
type WorldTime = number; // world years; fractions allowed
type Span = { from?: WorldTime; to?: WorldTime }; // absent = always
type TimeVarying<T> = T | { base: T; keys: { at: WorldTime; value: T }[] };
```
Where time appears:

- **Paint and elevation ops** carry an optional `at`: "from year T onward, this area is X". This covers shifting borders, a forest cleared, a lake drained.
- **Features and entities** carry an optional `span`: they exist from/to. A road rerouted in year 500 is **two features** with spans, not time-varying geometry.
- **Entity names and custom field values** are `TimeVarying`. Constantinople becomes Istanbul.

Rules:

- Calendars are display configuration (`meta.calendar`).
- **Edit order** (Yjs: merging, undo) and **world time** (story chronology) are never mixed.
- R1 has no time UI. Every edit is timeless (`at`/`span` absent).

---

## 3. Geometry encoding

All geometry is a compact binary blob (`Uint8Array`) inside Yjs:

```
[u8 formatVersion][u8 kind: point|path|polygon|multipolygon]
[varint ringCount] per ring: [varint pointCount] [zigzag-varint x0,y0] [zigzag-varint dx,dy]...
```

- A typical hand-drawn stroke (~200 points) is 0.5–1 KB.
- `formatVersion` allows later changes, including sphere coordinates.
- Stored geometry is **user intent after stroke cleanup** (perfect-freehand → simplify → smooth), never noised or routed output.

---

## 4. The World document (Yjs)

```
WorldDoc (Y.Doc)
├─ meta        Y.Map                    WorldMeta
├─ settings    Y.Map<SettingId, number> what the world tunes for itself (§4.12)
├─ paint       Y.Map<Id, PaintLayer>    every AREA concept: land/water, relief, cover, political
├─ features    Y.Map<Id, Feature>       lines, points, zones, free text
├─ entities    Y.Map<Id, Entity>        named things and their data
├─ elevation   Y.Map                    ElevationLog
├─ patches     Y.Map<Id, Patch>         small tweaks to generated items
├─ views       Y.Map<Id, MapView>       maps
├─ eras        Y.Map<Id, Era>           named time spans (UI deferred)
└─ fieldDefs   Y.Map<Id, FieldDef>      custom entity fields (PLAN D139)
```

- Each record is a **nested Y.Map**, so concurrent edits to _different fields_ of a record merge. Geometry blobs are single values (last write wins). Op logs are `Y.Array`s.
- IDs: `nanoid(12)` with a type prefix (`pl_`, `f_`, `e_`, `v_`, `op_`...). World IDs are UUIDs, generated by the client so guest worlds keep their ID when claimed.
- **All writes go through typed commands** (`doc/commands`, D25): `PaintStroke`, `DrawLine`, `MoveVia`, `NameThing`, `SetLabelPlacement`, ... Each validates its input, applies one Yjs transaction tagged with the user's origin (per-user undo, D32), and is the single entry point for UI tools, shortcuts, the command palette, tests and future automation.
- **Reads are tolerant**: each record is parsed with Zod on its own. An invalid record (from a buggy or malicious client) is **quarantined**: skipped by the engine, listed in a diagnostics panel and reported to Sentry. It never crashes the editor.

**The two geometry models.** Everything is one of these:

1. **Paint layers** for anything that _covers area_: land vs water, mountains, forests, countries. Painting overwrites, so no overlaps or gaps are possible, and strokes from several people merge.
2. **Features** for anything that is a _line or a point_, plus free-form **zones** (areas that may overlap anything).

### 4.1 WorldMeta

```ts
WorldMeta {
  schemaVersion: number;      // migrations run in the DO
  engineVersion: number;      // MAJOR engine version this world renders with (§8)
  seed: number;
  surface: Surface;
  surfaceDefault: 'water' | 'land';  // background: an ocean world, or an inland regional map
  calendar?: CalendarConfig;  // display only
  units: 'km' | 'mi';         // display only
  packs: PackRef[];           // content packs, e.g. ['builtin:fantasy']
  defaultStyle: StyleRef;
  typeface?: 'sans' | 'serif' | 'hand';  // what its names are set in (PLAN D82); absent, the sans
  pieceLook?: 'carved' | 'token';       // how its pieces are made (PLAN D161); absent, carved
}
```
The world **name is not here**. It lives in Postgres (or in the guest world list in IndexedDB).

`defaultStyle` is written by one command, `setWorldStyle(ref)`, as one undo step for its author; the rest of the metadata is written only when a world is made or migrated. A new world names the default style, Atlas (PLAN D62). A reference this app does not know is kept and drawn in that default, so a world styled by a newer app still opens. The editor's Style menu writes `builtin:ink`, `builtin:atlas` or `builtin:parchment` (PLAN D62). `typeface` is written likewise by `setWorldTypeface(typeface)`, as one undo step; a value this app does not know is kept and read as the sans (PLAN D82).

### 4.2 PaintLayer: every area concept

```ts
PaintLayer {
  id: Id;
  role: 'surface' | 'relief' | 'cover' | 'political';
  name: string;                       // "Land & water", "Relief", "Vegetation", "Realms", "Provinces"
  parentLayerId?: Id;                 // political nesting: provinces inside realms
  clipTo: 'none' | 'land' | 'land-minus-water';
  snapToNatural?: { enabled: boolean; toleranceM: number };   // political borders follow rivers/ridges
  ops: Y.Array<PaintOp>;
  base: EncodedPartition | null;      // reserved for server-side compaction (DEFERRED); null in R1
}

PaintOp {
  id: Id;
  geom: EncodedPolygon;
  value: PaintValue | null;           // null = clear (back to the layer default)
  corridor: number;                   // stroke precision (coordinate units): a fraction of the brush width at draw time, capped on screen
  roughness?: number;                 // 0 = exactly as drawn (harbor walls, canals), 1 = default, >1 = wilder
  at?: WorldTime;
  by: UserId; editedAt: number;
}

type PaintValue =
  | { surface: 'land' | 'water' }                 // role 'surface'
  | { relief: ClassId }                           // role 'relief': elevation intent by class (mountains, hills...; pack)
  | { cover: ClassId }                            // role 'cover': forest, desert, swamp, farmland, urban... (pack)
  | { entityId: Id };                             // role 'political': the polity/region entity
```

Each world has **exactly one** `surface` layer, one `relief` layer and one `cover` layer, plus any number of `political` layers (one per level: empires, realms, provinces).

**Evaluating a layer at world time T:**

1. Start from the layer default (or `base` once compaction exists).
2. Take the ops with `at` absent or ≤ T, sorted stably by `(at ?? -∞)`, with array order breaking ties.
3. For each op, the op's area is **subtracted from every region** and **added to the region of its value**. Overwrite semantics: overlaps are impossible by construction.
4. Clipper2 carries each vertex's **source op** (its `Z` value), so the engine knows which op produced each edge. That gives per-op `roughness` and `corridor` along the coastline.

**Enclosure rule (PLAN D51):** after each land op, any water pocket it closes off fills in, unless water was painted there earlier. Water painted afterwards carves lakes as usual.

**Classification derived from the surface layer:**

- Water connected to the map edge (or everywhere, if `surfaceDefault` is water) is **sea**.
- Enclosed water is **lake**.
- Each connected land region is a **landmass**.
- None of this is stored, so a lake that the user connects to the sea becomes a bay automatically.

**Tool mapping** (no extra concepts for users to learn):

- Land brush = paint `{surface:'land'}`. Eraser on land = paint `{surface:'water'}`.
- Forest brush = paint `{cover:'forest'}`. Eraser = paint `null`.
- Relief brush = paint `{relief:'mountains'}`. A relief stroke is **elevation intent**, not a hard-edged area: the land rises smoothly inward from the stroke's edge, into peaks sized to the room they have, so a wide stroke makes a range of large peaks and a thin one a ridge of small ones. The layer still folds to a partition by class, which is what naming a mountain range by seed point uses (§4.4).
- A relief class may let the ground down instead of raising it: the fantasy pack's **lowland** paints `{relief:'lowland'}`, a shallow basin that runs level into any water beside it (PLAN D64).
- What a relief or cover stroke painted bounds its area, and the area's edge is roughened inward from there, as far as the stroke's `corridor` and `roughness` allow, the way a coast is roughened about painted land (PLAN D59): a fine brush paints a faithful edge and a broad one a ragged one, and a stroke of roughness 0 keeps exactly what it painted. Nothing is stored of the edge: it is found on every derive (§6).
- Border tool: a line plus a chosen side becomes a political paint op.
- **The political layer as built** (PLAN D74): a world has one, made by schema step 4 (§8), and it holds the land of every polity. A stroke's value is `{ entityId }`, the polity its ground goes to, or `null` for ground no one holds, with `corridor` and `roughness` 0: a territory is what was painted, and where its border runs is found on every derive (§6 step 6), never stored. Paint overwrites, so no two polities hold the same ground, and a stroke takes its ground from whoever held it. A stroke that names an entity which is no polity (one removed since) is kept and gives its ground to no one, so undoing the removal brings all the land back. Two commands paint the layer, one undo step each: `paintPolity` founds a polity, its entity and its first land together (§4.4), and `paintTerritory` gives one stroke's ground to a polity or to no one. Not built: nesting (`parentLayerId`), `snapToNatural` per layer (how near a watercourse a border keeps to it is the pack's, §4.11) and the border tool.

**Performance (R1):** the client folds the ops and **caches the result**: checkpoints by op prefix in memory, and the surface layer's latest fold in IndexedDB. A newly appended op is applied to the cached state. A concurrent insert recomputes from the nearest cached prefix. Area layers (relief, cover) fold again on a first open; a reopened world needs none of it to show, since its derived scene is stored too (§8). No document compaction is needed until worlds get large (DEFERRED, with trigger).

### 4.3 Features: lines, points, zones, text

```ts
FeatureBase {
  id: Id;
  kind: FeatureKind;
  class: ClassId;             // from the content pack: 'river', 'stream', 'highway', 'trail', 'rail', 'city', ...
  entityId?: Id;
  seed: number;
  span?: Span;
  viewScope?: Id[];           // absent = whole world; else local detail shown only in these views
  snap: boolean;              // default true; false = "exactly what I drew"
  mode: 'auto' | 'detached';
  detached?: EncodedGeometry; // baked output while detached; intent is kept for re-attach
  props: Y.Map<string, unknown>;
}

type FeatureKind =
  | 'watercourse' | 'route' | 'barrier' | 'utility' | 'ridge' | 'annotation-line'   // lines
  | 'settlement' | 'site' | 'symbol'                                                  // points
  | 'zone'                                                                            // overlapping area
  | 'text';                                                                           // free label
```

**Lines**

```ts
LineFeature extends FeatureBase {
  path: StrokeIntent;         // last write wins
  start?: Anchor;
  end?: Anchor;
}
StrokeIntent {
  points: EncodedPath;        // the rough stroke: defines the corridor
  corridor: number;           // allowed deviation (coordinate units)
  vias?: EncodedPath;         // points the route must pass through (added by dragging a bend)
}
```

- `watercourse`: **not stored today.** Rivers are inferred from the land and the weather (§6 step 3, PLAN D63), so there is nothing to draw. The kind is kept for hand-placed hints the inference would honor: a spring, a course to follow, a stretch to remove (DEFERRED).
- `route`: the pack class sets the **routing profile**. Rail: gentle grades, wide curves. Trail: steep grades OK. Highway: straight runs, cuts and bridges. Old road: follows valleys and passes.
- `ridge`: an optional mountain spine. It shapes relief scatter and the heightfield, and is drawn only by styles that want it.
- `annotation-line`: front lines, phase lines, march routes. Not routed.
- **As built** (PLAN D76): a route is a line feature of kind `route`. Its record holds `kind`, `class` (one of the pack's route classes, §4.11), `path` and, where an end was drawn from or to something, `start` and `end` (§4.5), each a key of its own. `path` holds `points`, the stroke as an encoded path of 2 to 2,048 points inside the world, thinned to the line the brush took, and `corridor`, in coordinate units: how far from the stroke the way may run. `vias`, the points its way must pass where its bends were dragged, are a key of the feature's own since M6 (`setRouteBends`, an encoded path in order along the way, 32 at most): the way is searched from each to the next, through the room its stroke has and a spur out to each, and passes each within its curve's reach.
- **A route may be named** (PLAN D81): `entityId` points at an entity of type `route` (§4.4), made with the link by `nameRoute`, one undo step. `renameEntity` renames it; `removeEntity` takes the name off and leaves the route as it was drawn; `removeRoute` takes the name with the route. A link that cannot be read, to a name that is not there, or to one a route read before it (by id) has already is quarantined by itself, and the route reads as one with no name; a road's name that no route holds is quarantined.
- **A route is drawn whole and removed whole.** `drawRoute` makes it in one transaction, from a stroke whose ends lie apart and hold on to two different things, if to any; `setRouteClass` makes it one of another class, a trail of a road, and leaves the rest of it as it was; `removeRoute` takes it off. Its way and its bridges are derived (§6 step 5), never stored: undoing a road removes its bridges too.
- **Reads are tolerant.** A route whose record or stroke cannot be read is quarantined. An end's anchor that cannot be read is quarantined by itself; one to a feature that is gone, to the route's own, or to a kind of thing this app does not know is kept and passed by. Either way that end lies where the stroke was drawn.

**Points**

```ts
PointFeature extends FeatureBase {
  pos: EncodedPoint;          // preferred position
  anchor?: Anchor;            // on a river / coast / road
  icon?: AssetRef;            // or symbol: 'milstd2525:<SIDC>' for military symbols
}
```

- **As built** (PLAN D75): a settlement or a site is a point feature of kind `settlement` or `site`. Its record holds `kind`, `class` (one of the pack's point classes, §4.11), `entityId`, `pos` and, where it was put on something, `anchor` (§4.5), each a key of its own. `icon` waits for what uses it: how a class is drawn is the style's (`symbols`, §4.11).
- **A point feature is put on the map for its name.** It is made together with the entity that names it, in one transaction (`placePoint`), and goes with it (`removeEntity`); `movePoint` puts it somewhere else, on something else or on nothing. It may stand anywhere inside the world, on land or at sea.
- **Reads are tolerant, and never by halves**, as a zone's are: a point feature whose entity is missing, unreadable or of another kind, an entity of type `settlement` or `site` that no feature points at, and a second feature pointing at an entity that has one are each quarantined. An anchor that cannot be read is quarantined by itself, and one to a kind of thing this app does not know is kept and passed by: either way the feature stands where it was put.

**Zones** (areas of operation, trade regions, wild lands; may overlap anything)

```ts
ZoneFeature extends FeatureBase {
  ops: Y.Array<PaintOp>;      // same machinery as paint layers, with a binary value: {in:true} | null
}
```

- **As built** (PLAN D73): zones are the first features the app writes. A zone's record holds `kind`, `class`, `entityId` and `ops`, each a key of its own; the rest of `FeatureBase` arrives with what uses it. A stroke's value is `{ in: true }` where it takes ground into the zone and `null` where it lets ground go, with `corridor` and `roughness` 0: a zone is the ground that was painted, less what was let go, inside the world's bounds, with its corners rounded and its edge ended at a shore it was painted a little past (PLAN D73). It lies over anything, another zone included, and changes nothing in the terrain.
- **A zone is painted for its name.** It is made together with the entity that names it, in one transaction (`paintZone`), and goes with it (`removeEntity`); `reshapeZone` adds one stroke. A named area ("Hyrule Field") is a zone of the pack's class `area`.
- **Reads are tolerant, and never by halves.** A zone whose entity is missing or unreadable, an entity of type `zone` that no zone points at, and a second zone pointing at an entity that has one are each quarantined. A feature of a kind this app does not know is kept and passed by.

**Text:** free-floating labels not tied to an entity ("Here be dragons").

### 4.4 Entity: the named thing

```ts
Entity {
  id: Id;
  type: EntityType;           // 'landmass'|'water-body'|'watercourse'|'relief'|'cover-area'|'zone'|'polity'
                              // |'settlement'|'route'|'site'|'unit'|'custom'
  subtype?: ClassId;          // pack-defined: 'continent', 'realm', 'bay', 'airbase', ...
  name: TimeVarying<string>;
  description?: DescriptionPart[];  // its own words, and mentions of other named things (built in M6)
  tags: string[];
  parentId?: Id;              // province → realm; city → polity
  span?: Span;
  importance: 1|2|3|4|5;      // label size and which maps show it
  color?: number;             // a polity's: its number among the realm colors a style lists, from 1
  locator: Locator;           // where its geometry comes from
  fields: Y.Map<FieldId, TimeVarying<FieldValue>>;
  label?: LabelSettings;
}

type Locator =
  | { kind: 'region'; layerId: Id; seed: EncodedPoint; reachM?: number }
      // the connected region of that layer containing `seed`:
      // landmass, lake, sea, mountain range, forest.
      // `reachM` limits open water to a local extent (bays, straits, named seas).
  | { kind: 'course'; seed: EncodedPoint }
      // the watercourse whose water lies nearest `seed`: rivers are inferred, so no feature stands for one
  | { kind: 'territory' }      // political: whatever is painted with this entity's ID
  | { kind: 'features' };      // geometry = the features that point at this entity (roads, towns)
```

- **Naming is pointing.** To name a forest, the user clicks it and types. That creates an entity with a seed inside it. Merging, splitting and erasing never break identity. The name follows the region that contains its seed.
- If the seed's region disappears, the seed re-resolves to the nearest matching region within a tolerance. If none is found, the entity is listed as **unplaced**, and nothing is silently lost.
- If two named seeds end up in one merged region, both names stay, each label placed near its seed. A named sea inside a larger ocean works this way.
- **Entities are created lazily.** Unnamed things need none.
- **Rivers have no features to point at**, since they are inferred. A river's entity holds on by a seed too (`course`): on every derive it is the course whose water lies nearest the seed, within the same tolerance, and the name is that one course's, from its source to where it joins a larger one or the sea. The seed is set on the water when the river is named.
- **As built** (PLAN D68): an entity's record holds `type`, `name` and `locator`, each a key of its own, so a rename and a new seed made at once both stand. The rest of the fields above arrive with what uses them (`label`, for the name of a zone or a polity: §4.7; `subtype` and `color`, for a polity). Four commands write the entities a seed holds, one undo step each: `nameThing`, `renameEntity`, `moveSeed`, `removeEntity`. Entities are read sorted by id, so every client lists and looks them up alike. A record of a type this app does not know is kept and passed by; a broken one is quarantined.
- **A zone's entity** (PLAN D73) has the type `zone` and the locator `features`: its geometry is the zone that points at it, so it needs no seed, and `moveSeed` refuses it. It is made with its zone (`paintZone`) and renamed and removed as any entity. Its name stands where its ground is roomiest (the point farthest from the ground's edge), unless it was put somewhere by hand (§4.7).
- **A polity's entity** (PLAN D74) has the type `polity`, the locator `territory`, its class in `subtype` (one of the pack's `polities`) and its `color`: the number, from 1, of one of the realm colors a style lists, so any style colors any world. Its land is whatever the political layer was painted with for its id (§4.2), so it needs no seed, and `moveSeed` refuses it. It is made with its first land (`paintPolity`) and renamed and removed as any entity; once removed, its strokes stay in the layer and hold nothing. Its name stands where its land is roomiest, unless it was put somewhere by hand (§4.7), and it is listed as unplaced while it holds no land. A polity with no class, or not found by `territory`, is quarantined. A color gone wrong is quarantined by itself: the polity keeps its land and its name and is read with the first color.
- **A polity's flag** (PLAN D160) is `flag` on its entity, one record written whole: `layout`, `second` and `third` (a realm color's number, `white`, `black` or `#rrggbb`) and, where it bears one, `symbol: { id, color, arrangement }`. Its first color is the entity's `color`, unless the flag has a `first` of its own. `writeDetails` writes the flag and the color, each only where it changed, and null takes the flag away. A flag that cannot be read is quarantined by itself, and the polity stands.
- **A settlement's or a site's entity** (PLAN D75) has the type `settlement` or `site` and the locator `features`: its place is the point feature that points at it (§4.3), so it needs no seed, and `moveSeed` refuses it. It is made with its feature (`placePoint`), renamed as any entity and removed with its feature. Its name stands where the feature stands (§4.5).
- **A road's entity** (PLAN D81) has the type `route` and the locator `features`: its geometry is the route that points at it (§4.3), so it needs no seed, and `moveSeed` refuses it. It is made with the link (`nameRoute`), renamed as any entity, removed by itself (the road stays) and with its route. It stands, until a scene says where its name is set, at the middle of its route's stroke.
- **A piece's entity** (PLAN D161) has the type `piece` and the locator `features`: its place is the feature of kind `piece` that points at it, with its `class` and `pos`. The two are made together (`placePiece`) and removed together; `movePiece` writes `pos` alone. The polity it belongs to is a field of its Details, the one the pack names in `pieces.belongsBy`. `tone` (`light` or `dark`) is what it is made in while it belongs to none; absent, `light`.
- **The tolerance** is 4 mm on paper. A seed brought back to a nearby thing is set just inside its nearest edge, and only as derived: the stored seed stays, so a thing that returns (an undo) has its name where it was.
- **`reachM`** (PLAN D85): left out, a name on open water reaches as far as 1.5 times its seed's distance from the shore, between 6 and 60 mm on paper, and its label is set across that water (PLAN D83). A handle on the reach's edge stores another in the locator, in world meters (`setNameReach`, one undo step; null takes it out), applied between 6 and 160 mm on paper. `moveSeed` writes a new locator without it, so a seed moved has its reach worked out again. A reach gone wrong is quarantined by itself: the name keeps its seed.
- **Descriptions, as built** (M6): a named thing's record keeps `description` as a list of runs, each its own words (`{ text }`) or a mention of another named thing (`{ mention: entityId, name }`), the name being the one that thing bore when the description was written, which stands in once the thing is gone. `describeEntity` writes it, one undo step, its runs of text joined and its ends trimmed, 2,000 characters and 100 mentions at most; an empty one takes the key away. `removeEntity` writes the name the thing bore as it went into every mention of it, in the same change, as `removeRoute` does for a road's name that goes with its road. Runs are read with the fields this app knows; a description gone wrong reads as none and is quarantined by itself.
- **Details, as built** (PLAN D139): a named thing's record keeps `fields`, a record of its own (so edits to two fields merge) of a value for each field id: `{ text }` (200 characters at most, trimmed), `{ number }`, or `{ entity, name }`, another named thing by its id with the name it bore when chosen, which stands in once that thing is gone. Values are not `TimeVarying` yet (DEFERRED: dated field values). `setEntityField` writes one, one undo step; no value, or words with nothing in them, takes it away, and an empty record goes. The fields each type has are pack data (`ContentPack.details`: `common` and `byType`, each a `DetailField` of `id`, `label`, `type`, the types a field that names a thing may name, and the heading the things it names list it under, as Constituents lists what is Part of a settlement). The fields a world defines for itself are the root map `fieldDefs`: by id, a `label`, a `type` (`text` or `number`) and a `scope`, one thing (`{ entity }`), every thing of a class (`{ type, classId }`) or every thing of a type (`{ type }`), 50 at most; `defineField` and `removeField` (which takes every value written in it along) are one undo step each, and `fieldDefs` is in the undo manager's scope. A value or a field gone wrong reads as none and is quarantined by itself. The editor's Save writes a thing's fields and its description at once with `writeDetails`, one undo step, everything checked before anything is written. Removing a thing takes the fields asked of it alone, and sets the name a field keeps of it to the one it bore as it went. A description's words are kept tidy (`keptDescription`: one kind of line break, nothing at a line's end, at most one blank line between paragraphs, trimmed ends) and read as a small part of Markdown, stored as typed: paragraphs, line breaks, headings (`#` to `###`, all one level), bulleted and numbered lists, `**bold**` and `*italic*` or `_italic_`, a backslash keeping a mark as itself. No links, images or HTML; the page draws the tree `readDescription` gives as elements, never as markup.

### 4.5 Anchor: snapping stored as a relationship

```ts
type Anchor =
	| { to: 'feature'; featureId: Id; hintT?: number; side?: 'left' | 'right' }
	| { to: 'course' } // the nearest watercourse: rivers are inferred, so no feature stands for one
	| { to: 'coast' }
	| { to: 'free' };
```

- Anchors are **re-resolved every evaluation**: the nearest point on the target to the anchoring stroke's endpoint. `hintT` only breaks ties, so a tributary stays joined wherever the main river is re-routed.
- If the target is deleted, the anchor falls back to `free` at the last resolved position.
- **As built, for routes** (PLAN D76): `start` and `end` are `{ to: 'feature', featureId }`, where the feature is a settlement, a site or another route, and absent on an end that holds on to nothing. On every derive an end that holds on to a point feature lies where that stands, and one that holds on to a route lies on that route's way, at the point of it nearest where the end was drawn: a branch stays joined wherever the road it joins is routed. With the feature gone the end lies where it was drawn, and takes the feature up again when it is back. Routes that hold on to one another in a ring are found in the order they are read, and the first of them is left open where the ring would close.
- **As built, for point features** (PLAN D75): `anchor` is `{ to: 'course' }` or `{ to: 'coast' }`, and absent on one that holds on to nothing (`free` is never written). On every derive a point feature stands on the nearest water of any watercourse, in mid-stream, or just inland of the nearest shore (0.3 mm on paper; just inside the shore of a spit too narrow for that), within 4 mm on paper of `pos`, where it was put. With nothing of that kind so near it stands at `pos`. A derive never rewrites `pos`: a river the land moves takes its towns along, and one that is gone leaves them where they were put and takes them up again when it is back. The pack sets the two distances (`PointGenerator`, §4.11).

| Snap                         | Stored as                                                       |
| ---------------------------- | --------------------------------------------------------------- |
| River mouth → sea            | `end: { to: 'coast' }`                                          |
| River → lake or river        | `end: { to: 'feature', ... }`, or `{ to: 'coast' }` of the lake |
| Road ↔ town, road ↔ road     | `start/end: { to: 'feature', featureId }` (as built)            |
| Town on river / coast / road | `anchor` to `course` or `coast` (as built); a road is DEFERRED  |
| Bridge                       | Derived (road × watercourse crossing; as built)                 |
| Border along river or ridge  | Derived (§6 step 6); along rivers as built, ridges DEFERRED     |

The two river rows apply once hand-placed river hints exist (DEFERRED). A town on an inferred river refers to it much as a name does (§4.4): by the point it was put at, which finds the nearest course again on every derive (PLAN D75). A border refers to nothing (PLAN D74): it runs along whichever watercourse its territory was painted near, found again on every derive.

### 4.6 Patch: small tweaks to generated items

```ts
Patch {                      // one record to each part of a patch, under the key `${target}/${action}`
  target: DerivedRef;        // "peak/15:-37:-10": a peak, by the level and cell of its scatter point
  action: 'remove' | 'offset' | 'scale' | 'shape';
  value?: unknown;           // true | {x, y} world meters | 0.5 to 16 | a registered shape's id
  by: UserId; editedAt: number;
}
```

- Generated items have **stable IDs**: scatter is cell-hashed and hierarchical, keyed by `(level, cell)` in world space. Never use order-dependent sampling (e.g. Bridson Poisson-disk).
- **As built (PLAN D102), peaks alone are patched.** A patch is a record to each part, keyed by its target and part, so two people setting different parts of one peak at once both stand, and two setting the same part keep the later. **remove** takes the peak off the map; **offset** moves it, in whole world units; **scale** sets its reach and its height alike, up to twice the largest peak a range makes (no peak stands taller than the tallest); **shape** makes it in a registered shape instead of its own (the volcano). Parts are read one by one: one gone wrong is quarantined and costs its peak only that part, and a patch of a target or part this app does not know is kept and passed by.
- **Peaks are scatter points that shape the heightfield** (§6 step 2), so a peak patch changes the terrain itself, and rivers and routes respond. Peak patches are applied in step 2, not with the other scatter in step 7. Every class of relief scatters its peaks from one seed, so one id names one summit across them. A peak changed by hand stands on its own: made where it first stood, as the highest class that makes it does, then set where it now stands, its whole cone rising wherever it reaches on land; grown past its own size, it buries the smaller peaks under it as far as its foot has grown. A tile's fingerprint takes the patches whose peaks reached or reach it.
- A patch whose target no longer exists does nothing and is kept. It reapplies if the target returns, which happens often with undo. Patches are deleted with their feature or layer.
- **Dragging a road bend is not a patch.** It adds a `via`.
- **Detach** bakes a line feature's current output into `detached` for free editing. **Re-attach** discards it.

### 4.7 Labels

Labels are **derived from entity names**. Storage holds only settings and overrides:

```ts
LabelSettings {
  hidden?: boolean;
  role?: LabelRole;          // overrides the role inferred from entity type
  sizeScale?: number;
  letterSpacing?: number;
  placement:
    | 'auto'
    | { manual: { pos: EncodedPoint; rotation?: number; curve?: EncodedPath } }
    | { manual: { place: number } }                  // a mark's name: a place round the mark, 0–7
    | { manual: { offsetMm: { x: number; y: number } } }; // a mark's name: its middle, from the mark, on paper
  perView?: Record<Id, Partial<LabelSettings>>;
}
```

- Sizes are in **points on paper**, from the style pack.
- Placement is **spatially local** and deterministic: priority by importance, then entity ID. An edit only moves labels near it.
- **As built for settlements and sites** (PLAN D80): a point feature's label is its entity's name, set beside its mark with nothing stored: no placement, no settings yet. A world's names are part of every derive's input (§6, step 10), so a rename derives the labels again and nothing else.
- **As built for rivers and roads** (PLAN D81): a river's label is the name of the watercourse its seed holds, set along that course where it runs over land; a road's is the name of its entity, set along its line where it is drawn over land. Nothing is stored for either: no placement, no settings yet.
- **As built** (PLAN D73, D74): only `placement` is stored, and only for the name of ground painted for it: a zone's, and a polity's, whose ground is its territory. `label` is a record of its own in the entity's, so that settings to come merge field by field; it holds `placement: { manual: { pos } }` once the name has been dragged (`setLabelPlacement`; `null` lets the name place itself again). The name stands at that point while it is on that ground, and where the ground is roomiest otherwise. The stored point stays, so ground that returns (an undo) has its name where it was put. A label gone wrong is quarantined by itself: its name is read as one left to itself.
- **As built for areas** (PLAN D83): an area's label is its entity's name set across the ground it names: the region its seed holds (a land, a lake, a range, a forest), the water within a sea's reach, or the part of a zone's or a polity's ground its name stands on. It runs as near where the name stands as that ground lets it: the seed, or the point stored above, or the roomiest. Nothing more is stored: dragging an area's name moves its seed, or stores where a zone's or a polity's name was put.
- **As built for overrides** (PLAN D85): the label record holds three parts, each read on its own, so one gone wrong costs the label only that part. `placement` is a zone's or a polity's `{ manual: { pos } }` as above, or a river's or a road's (`setLabelPlacement`: the point of its line nearest `pos` is where its name is set), or a settlement's or a site's `{ manual: { place } }` (one of the eight places round its mark, 0 to 7, by rank) or `{ manual: { offsetMm } }` (the middle of what its name covers, that far from its mark on paper, in steps of 0.05 mm and within 100 mm: `setNameBeside`). `hidden` is `true` or absent (`setLabelHidden`); `sizeScale` a share from 0.5 to 2, absent at 1 (`setLabelSize`). Each command is one undo step, and a part set as it is adds none. The record is made with every entity, so parts two people set at once both stand; an entity named before it was (2026-11-28) gets its record with its first part (DEFERRED). The engine is given the parts as `labels` (DATA_MODEL §6, step 10) by entity id: a name put by hand round its mark or along its line is set first, where it was put. `rotation`, `curve`, `role`, `letterSpacing` and `perView` are not built (DEFERRED).

### 4.8 Elevation

```ts
ElevationLog {
  ops: Y.Array<ElevationOp>;
  base: EncodedRaster | null;        // reserved for compaction (DEFERRED)
}
ElevationOp {
  id: Id;
  op: 'raise' | 'lower' | 'flatten' | 'set' | 'smooth';
  geom: EncodedPath | EncodedPolygon;
  amountM?: number; radiusM: number; falloff: 'smooth' | 'linear' | 'sharp';
  at?: WorldTime; by: UserId; editedAt: number;
}
```

- R1 derives elevation entirely (§6). The brush UI arrives in M7. The schema is ready now.

### 4.9 MapView: a map

```ts
MapView {
  id: Id; name: string;
  parentViewId?: Id;         // set for detail maps
  extent: { x: number; y: number; w: number; h: number };   // world units
  paper: { widthMm: number; heightMm: number };               // design scale = extent / paper
  style: StyleRef;
  time?: WorldTime;
  minImportance: 1|2|3|4|5;
  labelDensity: number;
  hidden: { paintLayers: Id[]; kinds: FeatureKind[]; classes: ClassId[] };
  decorations: {
    frame?: ...; compass?: ...; scaleBar?: ...; cartouche?: ...; legend?: ...;
    grid?: { system: 'alnum' | 'mgrs-like'; spacingM: number; labels: boolean };
  };
}
```

- A **detail map** is a child view with a smaller extent and the same paper size, so a finer design scale. It automatically gets finer noise, denser hierarchical scatter, smaller rivers (via `minImportance`) and any `viewScope` features.
- **As built for decorations** (M6): the world's one map keeps what its sheet shows in the metadata, `meta.sheet = { parts }` (the frame, the title, the north arrow and the scale bar, in that order; a part this app does not know is passed by), set by `setSheetParts`. The title is the world's name and the scale's units the world's own. The sheet lies round the world's extent: its line along the world's edge, its paper outside. With its frame the map is cut at that edge, and what is painted up to the edge goes on past it (derived, never stored).
- **Not built:** a world has one map, its own, at the scale every world is made at. Detail maps were built and taken out on 2026-12-02 (DEFERRED), and nothing writes `views`.

### 4.10 Era, FieldDef

```ts
Era      { id; name; span: Span; color?: string }
FieldDef { id; name; type: 'text'|'number'|'bool'|'enum'|'entity'|'worldTime';
           appliesTo: EntityType[]; options?: string[]; drives?: 'settlementTier'|'labelSize'|... }
```

### 4.11 Packs (D17)

```ts
type PackRef = `builtin:${string}` | `pack:${string}`;   // built-in packs version together with the engine
type StyleRef = `builtin:${string}` | `style:${string}`;
type AssetRef = `builtin:${string}` | `asset:${string}`;

ContentPack {                 // WHAT exists
  id; name;                   // 'fantasy', 'modern', 'military'
  relief: ReliefClass[];      // id, label, regionNoun, level (0..1 intent); basinM for a class that lets the ground down, tableM for one that lifts it level (PLAN D145), holdsWater for a marsh (PLAN D146)
  cover: CoverClass[];        // id, label, regionNoun, maxHeightM (thins out and stops as the land climbs)
  watercourses: ...;          // what a river is called
  zones: ZoneClass[];         // id, label, noun: the kinds of zone people paint over the map (an area; PLAN D73)
  polities: PolityClass[];    // id, label, noun, plural: the kinds of polity whose land people paint (a realm; PLAN D74)
  points: PointClasses;       // what the tool that puts point features is called, and their classes: id, label, noun, kind
                              // (`settlement` or `site`): a village, a town, a city, a capital; a landmark (PLAN D75)
  routes: RouteClasses;       // what the tool that draws routes is called, what several are called, and their classes: id, label,
                              // noun and the routing profile each finds its way by: a road, a trail (PLAN D76)
  starter?: StarterClasses;   // the classes a starter continent is painted in: its ranges, hills, forest, and where the pack has
                              // them lighter cover and low ground (PLAN D119); a pack with none offers no starter
  entitySubtypes: ...;
  symbols: ...;               // glyph set ids, or an external standard (milsymbol)
  defaultFieldDefs: ...;
}

TerrainGenerator {            // how intent becomes ground and sea floor (PLAN D55, D60, D64); distances on paper, heights in meters
  cellMm;                     // heightfield resolution
  landRiseM; landRiseMm; lowlandNoiseM; lowlandWavelengthMm;
  bankM; bankMm;              // the shore's bank: a short, steep step, lit as the coast
  offshoreMm;                 // how far out the distance from the shore is tracked exactly
  seaDepthM; seaReachMm; seaVariation; seaWavelengthMm;   // the sea floor
  coarseCells;                // slow fields (sea floor, relief's room, river nodes) are this much coarser
  basinFloor;                 // low ground keeps this share of the land's rise from the shore
  hillM; hillWavelengthMm;    // rolling ground under partial intent
  peakM; peakSpacingMm;       // the tallest peaks and the spacing of the largest
  peakSizes; peakSizeStep; peakHeightStep;                // the range of sizes, and how height follows size
  peakSizeOfRoom; peakSizeAtEdge;                         // each peak is sized by how wide the relief is around it
  peakSizeVariation; peakSizeWavelengthMm;                // larger here, smaller there
  foothillWay;                                            // how far into a range its low outer belt reaches
  edgeRampMm; peakStartOfRamp;                            // how the ground rises from a painted edge
  outlineWanderMm; outlineWavelengthMm;                   // how a range's edge wanders inward
  peakReachOfSpacing; peakHollow;                         // how far a peak's slopes run, and how hollow they are
  peakVariation; massifVariation; massifOfSpacing;
  peakFacet; peakFacesMost; foldOfSpacing; foldWavelengthOfSpacing;
}

ClimateGenerator {            // where on its planet the map lies, and how warm that makes it (PLAN D66)
  latitudeDeg; spanDeg;       // the latitude of the map's middle (a world setting), and the degrees from its north edge to its south (the pack's)
  coolingPerKm;               // warmth lost per kilometer of height: what puts snow on peaks
  seaIce;                     // 1 or 0: whether cold water freezes over (a world setting, shown as a switch)
  variation; variationMm;     // swells in warmth, so no line of equal warmth is ruled
}

WatercourseGenerator {        // how rivers come to be (PLAN D63); distances on paper, heights in meters
  windFromDeg; raininess; rainShadow; evaporation;        // the weather: where rain falls
  rainBelts; inlandDrying;                                // rain by latitude, and lost to the air over land (PLAN D66)
  parchedRain; soakingRain; moistureBlendMm;              // rain as how wet the land reads, for biome tone (PLAN D62)
  moisturePatchiness; moisturePatchMm;                    // patches of wetter and drier ground, by the world's seed (PLAN D65)
  flowOfRain; highlandFlow; sourceFlow;                   // rain becomes flow; a river shows where enough has gathered
  widthOfRootFlow; widestMm; widthVariation; widthWavelengthMm;
  spotsTried; jitter; tiltMPerMm; lieM; lieWavelengthMm;  // the nodes flow runs between, and the lie of the land it follows
  meanderMm; meanderWavelengthMm; meanderBends;           // bends on open ground...
  meanderConfined; plainM; highlandM;                     // ...fewer where high ground confines a course
  wiggleMm; seekMm; smoothM; ruggedM;                     // small turns on smooth ground, the valley floor on rugged ground
  stepMm;                                                 // spacing of the points along a course
  depthM; bankMm;                                         // the bed and its banks
  valleyDropM; valleyMm; valleyNarrowest;                 // the valley a course lies in
  gorgeM; valleyFlowShare;                                // its gorge through high ground; dry valleys above a source
  clearMm;                                                // how far cover keeps from the banks
}

PoliticalGenerator {          // how painted territories become borders (PLAN D74); distances on paper
  snapMm;                     // a territory's edge painted within this far of a watercourse runs along it
  easeMm;                     // one painted within this much farther is drawn toward it, the less the farther it lies
}

PointGenerator {              // how point features hold on to the map (PLAN D75); distances on paper
  holdMm;                     // one put on a watercourse or a shore stands on it while one lies within this far of where it was put
  shoreInsetMm;               // one that stands on a shore stands this far inland of it
}

StarterGenerator {            // how a starter continent is laid out (PLAN D119); lengths as shares of the world's shorter side
  marginOfSide;               // nothing is painted nearer the world's edge than this
  corridorOfBrush; corridorMostOfSide;   // a stroke's precision, as a share of its brush, and the most it may be
  spine; lobe; neckBrushOfSide;          // the mainland: a broad stroke at each turn of a spine, and one from each to the next
  peninsulas; bays; lake; islands;       // what runs out from it, what water is painted into it, and what lies off its coast
  range; spur; hills; upland; basin;     // relief: along the spine, toward the coast, past the range's ends, elsewhere, by the lake
  forests; groves;            // cover: to the windward of the high ground, and in its lee
  reliefInsetOfSide; coverInsetOfSide;   // how far inside the coast relief and cover keep
}                             // its strokes are written as ordinary paint ops (§4.2): nothing of it is a record of its own

RouteGenerator {              // how routes find their way (PLAN D76); distances on paper
  stepMm;                     // the spacing of the points a way is searched through
  leastCorridorMm;            // a way has at least this far to either side of its stroke to find itself in
  straightenWithin;           // a stretch is drawn straight where that costs no more than this share of its length above the way as found
  roundMm; roundPoints;       // a corner is rounded from this far before it to this far after, through this many points
  profiles: Record<string, {  // what each kind of route finds easy, by the id a route class names; one that runs over water (a sea lane, PLAN D144) has costs of its own
    easyGrade;                // the grade at which a stretch costs twice its length; cost grows with the square of the grade
    steepestCost;             // however steep, a stretch costs no more than this many times its length: a way is always found
    bridgeMm; bridgeOfWidth;  // a crossing costs this much level road, and this many times the water's width besides
    waterCost;                // a stretch over a lake or the sea costs this many times its length
  }>;
}

StylePack {                   // HOW it looks; every size in paper mm / pt
  id; name;                   // 'atlas', 'ink', 'parchment' (Ink's surface in other tones), 'canvas' (inked); later 'topographic'
  palette;                    // per scheme (light, dark): a color for every role the look names
  terrain: {                  // the look of the surface (PLAN D56 to D60); tones are a palette role and an opacity
    liftMmPerKm;              // the tilt; 0 = plan view
    light;                    // the one light: the bearing it comes from, and how high it stands
    shading;                  // how strongly slopes catch the light
    hardness;                 // 0 shades in proportion, 1 deepens the half-shades so faces read as planes (PLAN D65)
    shadow; highlight;        // slopes turned from and to the light
    wet;                      // biome tone: a tone that deepens with how wet the land is, thinning with height (PLAN D62)
    ground;                   // the ground in a cold and a hot climate, dry and wet, and the warmths at which it is cold, mild and hot (PLAN D66)
    snow;                     // a tone, the warmth below which it lies, the band over which it thins, and how steep ground sheds it
    ice;                      // ice on cold water: a tone, and the warmth below which it lies
    tint;                     // bare rock, in the climate's color: deepens with height, and shows on steep ground
    edge;                     // the dark edge under a silhouette, and how far it runs
    canopy;                   // tree cover: a tone from `dry` to its own color by how wet the land is, the mounds' size on paper, how strongly they catch the light
    flat;                     // low ground (lowland): a tone from `dry` to its own color by how wet the land is
    coverEdgeMm; coverWanderMm; coverWanderWavelengthMm; coverSteepest;
    water;                    // shallow (and in a cold and a hot climate) and deep roles, the depth at which water shows fully deep, and its bands: how many, and how far and how long their edges wander
    coast;                    // the dark line where the bank meets the water: tone, reach, share kept on lit shores
    grain;                    // the print's grain on land and water: its strength, and the size of its coarsest specks (PLAN D65)
    realm;                    // the land polities hold (PLAN D74): the band of a realm's color inside its edge (how strong, how far in, and a level strip at the edge), the line on an overland border, and the roles a realm's color may be
    inked?;                   // the surface as an illustration in ink and paint (PLAN D129): the light's steps, the outline of shadow, hatching,
                              // the lines of forests and crowns, a level realm band, and brush strokes with warm and cool paint (`paint-warm`,
                              // `paint-cool`); bearings in degrees. Without it the surface is shaded smoothly, as a print
  };
  cover: Record<ClassId, CoverTreatment>;  // per cover class: { density }, how closely its trees stand in the surface's grain
  symbols: Record<ClassId, SymbolShape[]>; // per class of point feature, its mark (PLAN D75): discs, rings and filled outlines
                                           // laid one over another, the first lowest, each a size on paper and a palette role
  routes: Record<ClassId, LineStyle>;      // per class of route, its line (PLAN D76): a width, a palette role, a rim of paper under it,
                                           // its dashes, and the dashes of the stretches that run over open water
  bridge: BridgeStyle;                     // a parapet along each edge of the road and a post at its ends: how thick, how far past the water, how clear of the road's ends
  labels: LabelStyle;                      // how names are set (PLAN D80, D81, D82): per class of point feature, and of line (a river,
                                           // a road), the style of the world's typeface it is set in, its size in points, ink and halo
                                           // roles and rank, and for a line how it is spaced and on which side; how near two may come
  // as they arrive: decorationDefaults
}
```

- The engine sees kinds, opaque class IDs and generator parameters. **No genre names in engine code.**
- Packs are data. Any style renders any content.

### 4.12 World settings (PLAN D61)

```ts
settings: Y.Map<SettingId, number>   // a root map: 'weather.rain' → 1.2

WorldSetting {                // one entry in the packs' registry (`WORLD_SETTINGS`), not stored
  id: SettingId;              // stored in documents: never reused for another meaning
  group: 'relief' | 'weather' | 'climate' | 'rivers' | 'light';
  label; hint;                // what the panel shows
  min; max; step; suffix?;
  read(config): number;       // where the value lives in the world's configuration...
  write(config, value): config;   // ...and the configuration with it changed
}
```

- The packs give every value. A world stores only what it changed: the generators and the style, with the world's values written in, are the **configuration** a world is derived with (`worldConfig`). The engine reads the configuration and never a setting.
- One command, `setWorldSetting(id, value | null)`. `null` goes back to the packs' value, and so does setting a value equal to it. One undo step each.
- **Reads are tolerant.** An id this app does not know is kept and ignored, so a world tuned by a newer app still opens. A value outside its range is clamped where it is applied, not rejected. A value that is not a finite number is quarantined.
- It is a root map, which every client has without creating it, so two clients can never each make their own.
- Settings so far (19; `climate.latitude` and `climate.seaIce`, a switch, joined with PLAN D66; a setting may be a `toggle`: on or off, stored as its number): `relief.peakHeight`, `.peakSize`, `.sharpness`, `.ruggedness`, `.folds`, `.foothills`, `.hillHeight`, `.tilt`; `weather.windFrom`, `.rain`, `.rainShadow`, `.evaporation`; `rivers.threshold`, `.width`, `.meander`, `.valleyDepth`; `light.from`.

---

## 5. Postgres schema (R1)

```sql
create type world_role as enum ('owner','editor','viewer');   -- 'commenter' added with comments (DEFERRED)

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,                     -- at most 50 characters (PLAN D125)
  username text not null unique,         -- [a-z0-9_]{3,15}, given at sign-up, may change (PLAN D125)
  photo_key text,                        -- the uploaded photo in R2, avatars/<id>/<name>.webp; none for the identicon (PLAN D54)
  photo_shown boolean not null default false,  -- the photo, rather than the identicon, is on the avatar
  created_at timestamptz default now()
);

create table worlds (
  id uuid primary key,                   -- client-generated (guest worlds keep their ID when claimed)
  owner_id uuid not null references profiles,
  name text not null,
  description text,
  thumbnail_key text,                    -- R2 key
  doc_bytes integer,
  visibility text not null default 'private' check (visibility in ('private','link','listed')),
  public_token text unique,              -- the public link's token (PLAN D41); a new one stops the old
  listed_at timestamptz,                 -- when it first entered the gallery (PLAN D86), kept on listing again, so listing again cannot bump it
  vote_count int not null default 0,     -- cache of world_votes, written only by its trigger
  takedown_reason text,                  -- a takedown (PLAN D92): private while set, cleared by a counter-notice or an admin
  card_drawn_at timestamptz,             -- when the card drawn on the server was asked for (PLAN D101); a change after it leaves it out of date
  card_asked_at timestamptz,             -- when one was last asked for, so a draw that failed is asked for again only later
  card_misses smallint not null default 0, -- how many in a row were asked for and never came
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz                 -- trash
);

create table world_members (
  world_id uuid references worlds on delete cascade,
  user_id uuid references profiles on delete cascade,
  role world_role not null,
  invited_by uuid references profiles,
  created_at timestamptz default now(),
  primary key (world_id, user_id)
);

create table world_invites (             -- the invite link, for editing; a new one stops the old (viewer rows are from before D156)
  world_id uuid references worlds on delete cascade,
  role world_role not null check (role <> 'owner'),
  token text not null unique,            -- kept, not hashed, so the owner can copy the link again
  created_by uuid references profiles on delete set null,
  created_at timestamptz default now(),
  primary key (world_id, role)
);

create table world_email_invites (       -- an invite link bound to one address (PLAN D15, D93)
  world_id uuid references worlds on delete cascade,
  email text not null,                   -- lower case; taken only by someone signed in with it
  role world_role not null check (role <> 'owner'),
  token text not null unique,
  invited_by uuid references profiles on delete set null,
  created_at timestamptz default now(),
  primary key (world_id, email)          -- at most 50 waiting per world; taken, it is gone
);

create table email_invite_sends (        -- a day's invites by email, counted for the account that sent them
  user_id uuid primary key references profiles on delete cascade,
  sent_on date not null,                 -- the UTC day it last sent on
  count integer not null                 -- how many that day: at most 50, and cancelling gives none back
);

create table map_views_index (           -- copied from the doc by the DO
  world_id uuid references worlds on delete cascade,
  view_id text, name text, parent_view_id text, thumbnail_key text, updated_at timestamptz,
  primary key (world_id, view_id)
);

create table world_versions (            -- version history; each state in R2 at versions/<world id>/<id>
  id uuid primary key,                    -- made by whoever writes the state, before the row lists it
  world_id uuid not null references worlds on delete cascade,
  kind text not null,                     -- 'daily', 'migration' (the room's); 'named', 'restore' (someone's)
  name text,                              -- a version kept by name has one, and only it
  doc_bytes int not null, schema_version int not null,
  created_by uuid references profiles on delete set null,
  created_at timestamptz not null default now()   -- history past the owner's tier is hidden by date, never deleted (PLAN D99)
);
```

**Gallery** (PLAN D86, D92, D101)

```sql
create table world_votes (               -- one upvote per person per listed world
  world_id uuid references worlds on delete cascade,
  user_id uuid references profiles on delete cascade,   -- indexed, for the cascade
  created_at timestamptz default now(),
  primary key (world_id, user_id)
);

create table reports (                  -- the admin area's queue (PLAN D86, D92): a flag, or a copyright notice from anyone
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references worlds on delete cascade,
  kind text not null check (kind in ('spam','offensive','copyright','other')),
  reporter_id uuid references profiles on delete set null,  -- null for a copyright notice, which is no account's flag
  details jsonb,                         -- a flag's `note`; a `notice`: the work, what infringes it, who says so, how to reach them, their signature
  status text not null default 'open' check (status in ('open','dismissed','taken_down','countered','restored')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by uuid,  -- an admin's id, from config
  takedown_id uuid references takedowns on delete set null  -- the takedown that closed it, so a counter-notice finds whose notice it answers
);
create unique index one_report_per_person on reports (world_id, reporter_id) where reporter_id is not null;

create table takedowns (                 -- an admin's action, audited first; a standing copyright one is a strike
  id uuid primary key default gen_random_uuid(),
  world_id uuid references worlds on delete set null,  -- none once the world is deleted: a strike outlives its world
  owner_id uuid not null references profiles on delete cascade,  -- the owner at the time, whom the strike counts against
  kind text not null check (kind in ('copyright','policy')),
  reason text not null,
  taken_at timestamptz not null default now(), taken_by uuid not null,  -- an admin's id, from config
  countered_at timestamptz, restored_at timestamptz,
  counter jsonb,                         -- the owner's counter-notice: name, postal address, telephone number, signature
  counter_sent_at timestamptz            -- when staff sent it on to whoever sent the notice
);

create table card_tokens (               -- one card asked of the realtime Worker (PLAN D101): it opens the world, keeps one card
  token text primary key,
  world_id uuid not null references worlds on delete cascade,
  asked_at timestamptz not null,         -- the card is of the world as it stood then
  expires_at timestamptz not null        -- 10 minutes after it was asked for
);

create view private.gallery_cards as     -- every world in the gallery, with what its card shows; read only by functions
  select w.id, w.name, w.description, w.listed_at, w.vote_count as votes, w.owner_id,
         p.display_name as owner_name, w.card_drawn_at
  from worlds w join profiles p on p.id = w.owner_id
  where w.visibility = 'listed' and w.deleted_at is null and p.suspended_at is null;
```

- The votes are the truth and `vote_count` their cache: a trigger on `world_votes` keeps it, column privileges keep every other writer off it, and a pgTAP test holds it to `count(*)` after a random run of votes and unvotes.
- The gallery is read through functions, never a view in an exposed schema: `gallery(order, limit, offset)` (`latest` or `score`, a page at most 60) and `gallery_card(world)` give anyone the cards, each with whether the caller voted for it and whether they are in it; `vote_for_world(world, up)` gives or takes back a vote, the world's votes after it; `my_karma()` sums the votes on the caller's listed worlds, so karma moves with ownership and drops on unlisting, trashing or deleting, and is shown in the caller's own menu and on their profile. A profile's `bio` (one line, at most 160 characters, no control characters) and `website` (an http or https address with a dotted host, at most 200) are its owner's to update, checked by constraints. Staff clear either through `admin_clear_profile(user, 'bio' | 'website')`, service role only. `profile(username, cards)` gives anyone a profile (PLAN D135) as one JSON value: display name, username, shown photo, bio, website, what earns its badges (`listedCount`, `bestVotes`, and `coeditors`: other owners and editors of its worlds not in the trash), when the profile was made, karma, whether a Supporter row runs now, and the owner's listed worlds as gallery rows, most voted and latest, `cards` of each; none for a username no one holds or a suspended account. Hot is `votes / (hoursListed + 2)^1.8`, computed in the query with named constants (`private.hot_offset_hours()`, `private.hot_gravity()`). A stored score waits until that query is slow.
- A listed world opens to anyone at its own address: `public_world` answers for the world's own id while it is in the gallery, as for a public link's token, so the room lets its visitors in as it does a link's (§7), and turns them away once it is unlisted, trashed, taken down or its owner suspended.
- Avatars on cards show the owner's photo, served from MapKiln's own address (`/api/avatars/<id>/<name>.webp`), or the identicon drawn from their id, which needs nothing from a server. A card carries its owner's id and name and no `avatar_url`.
- Staff are the profiles in `ADMIN_USER_IDS` (PLAN D44, D91). Postgres cannot read that config, so server code adds the staff mark to what it sends with an avatar, the gallery's cards included; the list itself never reaches the browser.
- `world_marks(world)` gives someone in a world the accounts it shows an avatar for, its members and whoever kept a version of it; the app's server marks those who are staff (`/api/worlds/<id>/marks`), for the share settings, the editor's bar and the version history. The founder mark, and the founder flag the cards carried, went 2026-12-18 (PLAN D91).
- **Search** (PLAN D116). `sitemap_worlds(limit, offset)` gives anyone the worlds a sitemap names, those listed in the gallery and no other, each with when it last changed, the latest listed first, at most 1,000 at a time (`private.sitemap_page_max()`). `world_head(world)` gives anyone what a world's page says of it in its head: of a listed world its name, description, owner's name and when its card was drawn, as the gallery shows them, and of a world open to its link its name and when its card was drawn, no more, since a link's token is never sent to a server and so cannot be asked for. It gives nothing of a private world, one in the trash, or a listed one whose owner is suspended. The app's server asks both as no one, so the answer is the same whoever asks and no session is touched.
- **Cards** (PLAN D101). A world that is linked or listed has its card drawn on the server from its document: as it goes public (a trigger on `visibility`), and every minute for those changed since their card was asked for (`private.ask_for_cards()`, by pg_cron, 5 at a time, each world every 10 minutes at most). One asked for that never comes is asked for again after 10 minutes, and twice as long after each miss (`card_misses`); after 6 in a row, not until the world changes. `private.ask_for_card(world)` makes a `card_tokens` row and posts it to the realtime Worker through pg_net, with the room-refresh secret. The Worker hands it to the world's room and answers, and the room's alarm has Browser Run open the app's render page (`/render/card/<world>#view=<token>`), which opens the world by the token (`public_world` answers for it while it lasts and the world is public), derives it, draws its picture in both color schemes as a card on the worlds page is drawn, and posts it to the app with the token. The app asks `card_asked(token)` which world and time it is for, writes R2 `cards/<world>/<asked at, ms>/<scheme>.webp`, then spends the token with `keep_card(token)`, which sets `card_drawn_at` unless a card of a later state was kept meanwhile, and removes the card it replaced. `public_card(world)` says when the card shown was drawn, for anyone while the world is public, and the app serves it from R2 at an address named by that time.
- **The gallery's rules** (PLAN D130). An account lists a world (`set_visibility`) `private.listing_account_days()` after it signs up and votes `private.voting_account_days()` after, by `profiles.created_at`, and flags at most `private.flags_per_day()` worlds a UTC day, counted in `private.rate_counts` as other limits are. Each refusal is `program_limit_exceeded` with a hint naming it: `listingAge`, `votingAge`, `flags`.
- **Flags and takedowns** (PLAN D86, D92). `flag_world(world, kind, note)` files a report, once a person and only on a world in the gallery, and answers whether it is the world's first waiting for review; `my_flag(world)` says what the caller flagged it as. The admin area reads the queue with `admin_reports()` and the worlds taken down with `admin_takedowns()`, and acts through `admin_dismiss_reports`, `admin_take_down` (a takedown row; the world made private, `takedown_reason` set and its open reports closed; it gives the owner's address for the email saying why) and `admin_lift_takedown`. While `takedown_reason` is set, `set_visibility` refuses anything but private, its hint `takedown`, and `world_sharing` gives the reason, which the share settings show. **Copyright notices** (PLAN D92). `file_copyright_notice(world, work, infringing, name, email, address, phone, signature)` files one for anyone, signed in or not, on any world not in the trash: a report of kind `copyright` whose `details` hold the notice and which names no account. Its parts are held to `private.notice_text_max_length()` and `private.notice_line_max_length()`, and a world holds at most `private.open_notices_per_world()` waiting. The app's server holds each address to a few a minute before it asks (`NOTICE_LIMIT`); a direct call passes that by (DEFERRED). `admin_take_down` takes a kind: a takedown for copyright that stands is a strike against the owner at the time (`private.standing_strikes`), and it answers with how many now stand and whether they reach `private.strikes_to_close()`, at which the app's server suspends the account, audited as a suspension. It refuses a world already taken down, so one claim is never two strikes, and ties the reports it closes to the takedown. The owner reads their standing copyright takedowns with `my_copyright_takedowns()` and answers one, once, with `file_counter_notice(world, name, address, phone, signature)`; `world_sharing` says what a takedown was for. The admin area reads the answer and the addresses of those whose notices it answers with `admin_counter_notice(world)`, emails them a copy and marks it sent (`admin_mark_counter_sent`). `admin_lift_takedown` ends the strike and marks the notices restored; lifting 10 to 14 business days after the answer is the admin's to do (DEFERRED).

**Administration & entitlements** (PLAN D43–D49)

```sql
alter table profiles add column last_seen_at timestamptz;     -- noted as a signed-in session opens the app, hourly at most
alter table profiles add column suspended_at timestamptz;     -- mirrors the Supabase Auth ban for display/filtering

create table entitlement_config (          -- one row: the free tier's limits, each tier's grants, the fair-use number
  id boolean primary key default true check (id),
  config jsonb not null,                   -- {"free": {...}, "tiers": {"supporter": {...}}, "fairUseWorlds": 1000}
  updated_by uuid, updated_at timestamptz not null default now()
);

create table entitlements (                -- what a user may do; the app never checks plan names
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  source text not null check (source in ('grant','purchase','promo')),  -- defaults are config, not rows
  source_ref text,                         -- the subscription's Stripe id (sub_...), or the promo code's id
  tier text check (tier = 'supporter'),    -- resolved through config, so a tier's later features reach it (PLAN D87)
  grants jsonb,                            -- e.g. {"maxWorlds": 50, "features": ["exportSvg"]}
  reason text,                             -- required when source = 'grant'
  granted_by uuid,                         -- an admin's id, from config: no reference, so an admin may leave
  starts_at timestamptz not null default now(),
  ends_at timestamptz,                     -- null = no expiry
  created_at timestamptz default now(),
  check (source <> 'grant' or (reason is not null and granted_by is not null)),
  check (tier is not null or grants is not null),
  unique (user_id, source, source_ref)     -- one row per purchase and per code, so a webhook applied twice adds nothing
);
-- effective entitlements = defaults (config) merged with every active row, each row's tier from config, then its grants:
-- the most generous value wins per key and features combine, so no row can lower another (a code never lowers a purchase).

create table promo_codes (                 -- grant codes (PLAN D88); discount codes are Stripe promotion codes
  id uuid primary key default gen_random_uuid(),
  code text not null,                      -- as shown: an optional prefix, then 12 random characters in groups of 4 (BETA-RKBP-5FZJ-MTDZ)
  tier text not null check (tier = 'supporter'),
  days int,                                -- null = for good
  expires_at timestamptz,
  batch text not null,                     -- what the batch is for (testers, a school)
  max_uses int not null default 1,         -- how many accounts may redeem it, each once (PLAN D88)
  uses int not null default 0,             -- how many have; who and when is each redemption's entitlement row
  redeemed_by uuid references profiles on delete set null,  -- no longer written (20261219010000); dropped later
  redeemed_at timestamptz,
  created_by uuid not null,                -- an admin's id, from config; the creation is audited
  created_at timestamptz not null default now()
);

create table admin_audit_log (             -- append-only: triggers reject UPDATE and DELETE
  id bigint generated always as identity primary key,
  actor_id uuid not null,                  -- admin user id (from config, verified at action time)
  action text not null,                    -- 'user.suspend', 'world.view_content', 'entitlement.grant', ...
  target_type text not null, target_id text not null,
  reason text,                             -- required for content views and destructive actions
  metadata jsonb,
  created_at timestamptz not null default now()
);
```

- The admin area's lists come a page at a time (at most `private.admin_page_max()` rows), each with its total: `admin_accounts`, `admin_account_worlds`, `admin_flagged` (each world's newest `private.flags_shown()` flags and how many are open), `admin_taken_down`, `admin_batches` and `admin_batch_redemptions` (who redeemed a batch's codes, the newest first). `admin_stats` also gives the largest worlds and the accounts with the most karma (`private.stats_list_length()` each).
- Stats are plain SQL over `profiles`, `worlds` and `world_versions`, run on demand by `admin_stats` (the service role's alone). `note_seen()` writes `last_seen_at` for the caller, at most once an hour, as the app opens signed in; the first week's return counts the accounts made 7 to 14 days ago that were seen a week or more after signing up. A rollup table is DEFERRED until those queries get slow.
- None of these tables is readable or writable by normal users through RLS (except reading your own `entitlements`). `/admin` server code accesses them **with the service role**, after checking the `ADMIN_USER_IDS` config and `aal2`. Two functions, executable by the service role alone, give the admin area what it shows: `admin_find_accounts` (by email, name or id, reading `auth.users`) and `admin_account` (who an account is, the worlds it owns, its rows and its effective entitlements). The server writes each request's row of `admin_audit_log` before the request runs: a search, an account opened, a tier granted, a grant ended. The actions are functions of the service role's too: `admin_end_grant` (by Postgres's clock), `admin_mark_suspended` (beside Supabase's ban, which keeps the account out), `admin_delete_account` (as `delete_my_account`), `admin_transfer_world` (the old owner stays on as an editor) and `admin_restore_world`.
- The free tier's limits and each tier's grants live in **one config row** (`entitlement_config`), never a row per account, so the functions that hold the limits read them and a change needs no migration (PLAN D48). A quota is a whole number or null for no limit (`maxWorlds`, `maxEditors`, `historyDays`, `exportPngPx`), and features are named in a list (`exportSvg`, `commercialUse`). Once Supporter is sold, Stripe's price IDs are the app's config and the amounts live in Stripe (PLAN D87).
- **Limits** are held where the browser cannot go round them. `create_world` refuses a new world once the account owns as many outside the trash as `maxWorlds`; `claim_world` (a guest's worlds at sign-up) and `restore_world` go past it up to the fair-use number (PLAN D90, D100). `accept_invite`, `set_member_role` and `invite_by_email` refuse an editor past the owner's `maxEditors`, counting those asked by email and not yet in. A refusal at a limit names it in its hint, so the app says which; `my_entitlements()` gives the signed-in account's, for the app to show beforehand. What a world may be exported as is the one limit the browser holds, since the map is drawn there (PLAN D48, D87): `world_entitlements(world)` gives anyone in a world its owner's entitlements, since only an owner pays, and `free_entitlements()` gives anyone the free tier's, for a guest's own world and for a visitor to a world. The export dialog holds an image to `exportPngPx` and SVG to the `exportSvg` feature; where no plan can be read, it holds nothing back.
- Redeeming a code is one `security definer` function that writes the entitlement row in the same transaction as the claim; recording a subscription is one too (`record_subscription`).
- **Redeeming** claims one of the code's uses in the step that checks it (`update promo_codes set uses = uses + 1 where … and uses < max_uses and (expires_at is null or expires_at > now()) returning …`, in `redeem_code`, which holds the row's lock to the end, so a code never redeems more often than it was made for), and an account that already redeemed it is refused by the entitlements' unique row for the account and the code (`23505`), after the app's server has held tries to 5 a minute for each account and each address with Cloudflare's rate limiter. A code is compared by its letters and digits alone, in upper case (`private.normalized_code`, which a unique index holds), so it may be typed in any case, with or without its dashes. Its random part is drawn from letters and digits that are not read for one another (no 0, O, 1, I or L). The admin area makes a batch with `admin_make_codes` (up to 1,000 codes at once, each for up to `private.code_uses_max()` uses), lists them with `admin_batches` and `admin_batch_codes`, and who redeemed them with `admin_batch_redemptions` (each redemption's entitlement row, `source_ref` the code's id, with the account's name, username and email), and deletes one with `admin_delete_codes`, which deletes its codes never redeemed and ends the rest now, so the redeemed stay listed and nothing in the batch redeems again; all the service role's alone.
- **Supporter is sold from launch** (PLAN D87, 2026-12-19), by subscription (`20261219030000_supporter_subscriptions.sql`). `billing_customers (user_id primary key references profiles on delete cascade, customer_id text unique)` keeps each account's Stripe customer, closed to everyone but the functions. Stripe's webhook writes each subscription through `record_subscription(user, customer, subscription, starts, ends)`, the service role's alone: one `purchase` row named by the subscription's id, written over with its start and end as Stripe holds them now, `no_account` where the account went in between. A charge refunded in full, or taken back by the buyer's bank (`charge.dispute.funds_withdrawn`), names no subscription: the webhook finds it through the charge's invoice, ends it in Stripe and writes it as any other (2026-12-25). `my_billing()` gives the account signed in its customer and whether a subscription runs now, for the checkout (which sells no second) and the portal. `delete_my_account` and `admin_delete_account` refuse, hint `subscribed`, while a subscription has no end. The founder lifetime's offer, checkout and webhook, and the `product` and `payment_ref` columns, were removed 2026-12-18 (`20261218010000_supporter_tier.sql`), Regular becoming `supporter` and Ultimate folding into it.
- `my_holdings()` gives an account its own rows, each with whether it runs now by Postgres's clock. The plan the account page shows reads it, never a device's or a server's clock, which may not have reached a row's start.

- **RLS:** one `security definer` helper, `world_role_of(world_id)`, used by every policy. Members read a world's `id`, `name` and `description` from its row and no other column (column privileges, 2026-12-08): the rest reaches each through the functions that decide who is given what (`my_worlds`; `world_sharing`, its owner's alone), so the public link's token is never read by a member, and a column added later is given to no one until it is granted. Editors and owners update `name` and `description`, and only those columns (column privileges). Only owners manage members, invites, visibility and deletion, through functions: `set_visibility` refuses while `takedown_reason` is set and sets `listed_at` only when it is null, and an invite refuses past the owner's editor limit. Every other column of `worlds` (`owner_id`, `doc_bytes`, `vote_count`, `listed_at`, `takedown_reason`) is written only by functions, triggers and the mirror. pgTAP tests for every policy and every column privilege.
- **Profiles:** a person reads their own row and writes only `display_name` and `username` (column privileges), each held to its length; the photo changes only through `set_photo`, `show_photo` and `remove_photo` (PLAN D54), `set_photo` counted toward a few a day by `count_toward` and the key held to the account's own prefix by a check. When the key changes or the profile goes, a trigger has the room delete every other photo under the prefix (`/account/<id>/photos`), so only the newest is kept. A trigger refuses a name using a reserved word (PLAN D91: staff, admin, moderator, MapKiln, `private.reserved_name_words()`), read with case, accents and look-alike letters folded, as one of its words or two run together, its hint `reserved`; a name a sign-in provider gives that uses one is left out. Each account has a unique `username` (PLAN D125), which it also writes: lower-case letters, digits and underscores, 3 to 30 of them (`profiles_username_format`), the reserved words and a few kept for the product refused (`private.reserved_username()`, hint `reserved`, held to both names by the one trigger, `hold_reserved_name`), another account's refused by the unique constraint. One is given at sign-up by `private.free_username()` from the first of the provider's username and the name that reads as one (a name in another script reads as nothing), else `mapmaker`, never from the email, numbered from 2 to 9 where taken and then given random digits. `world_people` and the admin area's account reads carry the username, and the admin search finds it. Rates are counted by `private.count_toward()` in `private.rate_counts`, one row for each account and kind, begun again in each new window: invites sent by email by the UTC day, at most `private.email_invites_per_day()`, hint `emailInvites`; a person's own changes to the display name or the username by the UTC day, at most `private.name_changes_per_day()`, hint `nameChanges`, and the worlds `create_world` makes by the UTC hour, at most `private.new_worlds_per_hour()`, hint `newWorlds`; a claim at sign-up is neither counted nor refused. `last_seen_at` and `suspended_at` are written only by functions and the mirror. The avatar is chosen through `choose_avatar`, which sets `avatar_source` and `avatar_hidden` from the person's own ways of signing in. A photo its owner hid is given to no one else: `world_people` and `world_history` leave its address out (2026-12-08).
- **Two-factor** (PLAN D53): an account with a verified second factor reaches nothing until its session has given it (`private.second_factor_satisfied()`: an `aal2` session, or no verified factor). The membership helpers behind every policy on worlds ask it, a restrictive policy on `profiles` asks it, and so do the functions that need no membership: making and joining a world, leaving one, choosing an avatar, setting a thumbnail and deleting the account.
- **Functions and writers:** every `security definer` function revokes execute from `public` and grants it only to the role that calls it. Writers outside a person's session use the service-role key in three server-only modules: `/admin`, the Stripe webhook, and the DO's mirror and purge job. It never reaches shared code or the browser.
- **Gallery RLS** (PLAN D86): `world_votes`, `reports`, `takedowns` and `card_tokens` are closed to `anon` and `authenticated`; everything goes through the functions above. Anyone, signed in or not, reads the cards. A signed-in person adds or removes only their own vote, only on a listed world they have no role in, and files only their own report; no one reads reports or takedowns but `/admin`. The copyright form files a report as `anon` through `submit_report`, after Turnstile and a limit per address.
- Claiming or creating a world is a single RPC that inserts `worlds` + the owner's `world_members` row in one transaction.

---

## 6. Derivation order (the engine DAG)

The order is explicit, so nothing depends on itself:

1. **Surface**: fold the surface layer → land/water regions → landmass / sea / lake classification → the natural coastline. Then the **area layers** (PLAN D59): fold relief and cover → roughen each class's edge inward, class nested in class → cut to the land. Everything after reads these areas: the ground, the cover, what a name holds on to and is set across.
2. **Base heightfield h0** (PLAN D55, D60): land rises from the coast, with a short bank at the shore → each tile also carries the **signed distance to the shore**, measured from the coastline itself near it → the **sea floor**, a coarse depth field over the whole region, deepening away from land → the relief layer becomes a smooth **elevation intent** (each class a level; a step for each level, ramped inward from the edge of everything painted at least that high, so higher classes rise out of lower ones) → **peaks** from the hierarchical scatter (stable IDs, peak patches applied) as faceted cones, each sized by how wide the relief is around it (a coarse field over the whole region, so every tile agrees), the ground taking the tallest → rolling ground blended into peaks by intent squared → a range's outer belt as foothills (peaks low and round until partway in) → classes that lift the ground to a flat top raise it wherever they were painted, also under hills and mountains painted over them later, and hills run up to the foot of their cliff (PLAN D145) → classes that let the ground down sink a shallow basin, level with any water beside it (PLAN D64), each deeper class a step inside the shallower ones, so a marsh and a lowland that touch are one basin (PLAN D146) → ridge features and elevation ops add to the same recipe. Computed in tiles, each fingerprinted by what it reads.
3. **Watercourses** (PLAN D63): inferred, not stored. On the sea floor's coarse grid, one node to a cell: rain from the wind (humidity in from the sea and the region's edge, wrung out by rising ground) → drainage from the shore upward, lowest ground first → flow gathered downhill → a course wherever enough has gathered, from the head of its dry valley to its mouth, carrying at every point a width, a level that never rises downstream, a bed and a valley depth. Inferred whole when h0 or the weather changes. A **marsh** adds watercourses of its own (PLAN D146): creeks that take its water the cheapest way out to a river, a lake or the sea, and ponds between them. They are drawn and carved with the rivers, but no name, settlement or border holds on to them. The same rain gives the land's **moisture** (PLAN D62): at every node, how wet the ground reads from parched to soaked, evened out so wet land and dry meet without an edge, then made patchy (wet country up to a quarter wetter or drier in patches that belong to the place and the world's seed; dry country stays evenly dry). A marsh is soaked whatever its rain. Rain falls in belts by latitude and is partly lost to the air over land (PLAN D66), so moving the map on its planet infers the rivers anew. **Warmth** at sea level is kept beside it: by latitude across the map, with slow swells, the same until the grid or the climate's settings change.
4. **Carved heightfield h1**: h0 with every course's valley, banks and gorge carved in, per tile (a tile no course comes near is the same object as before), so contours always bend upstream where rivers cross them. Each tile also lists the **stretches of course near it**: water is drawn from those, since a river is finer than the heightfield's cells.
5. **Routes** (PLAN D76): worked out after the points (step 8), where an end may lie, and after the surface, which reads nothing of them, though they read its cover. Each route's stroke, with its ends where the point features or the routes they hold on to lie now (§4.5; a route is found after the routes it joins), becomes a **way**: the easiest from one end to the other within the stroke's corridor, on h1. The way is searched through a lattice of points anchored to the world, so it changes only when the ground in its reach does. A stretch costs its length; more by the square of its grade, as its class's routing profile minds a climb; a fixed length and a multiple of the water's width where it crosses a watercourse that carries water; more the denser the cover on it (PLAN D143); and many times its length over a lake or the sea, so a way keeps to the land while there is land in reach and is still found where there is none. Costs are whole meters and ties go to the point that comes first, so every browser finds the same way. The way is then drawn as straight as costs no more, and its corners rounded wide where that crosses no more water and costs no more than a straight stretch may, so no bend is rounded over the shoulder of a pass (PLAN D77). On level ground away from water it then wanders a little, by a swing of the plane anchored to the world as rivers meander: held at its ends and within a lattice step of any water's bank, and kept off slopes the swing would climb. Last, the whole way is eased over a short stretch to either side of each point, held at its ends, at its bends put by hand and afloat, and at its crossings where easing would move one to wider water. It is drawn graded over small bumps, meeting the ground at its ends; where it crosses water it is drawn level from bank to bank, and over any water but a brook a bridge stands there (PLAN D143). A wandered way crosses what the way as found crosses and runs as far afloat, or it does not wander. A way is found again when its stroke, its ends, its class, the ground within its reach (and south of it as far as ground can hide it) or the water there changes, and is kept otherwise. From the way come the **line** where it is in sight, cut where nearer ground hides it, with the stretches over open water told apart; a **bridge** at each watercourse it crosses; and how long the way is, which travels beside the scene as placements do. Cover that keeps clear of routes is DEFERRED.
6. **Political** (PLAN D74): fold the political layer: what was painted for each polity, less what later strokes took → carry each outline **onto the watercourses** it was painted near: a point within the snap distance moves to the nearest point of the course (of two courses within it, the one its outline runs nearest along over a stretch about the point, PLAN D78), between two such points the outline runs through the course's own points and no others, and a little farther off it is drawn toward the water, the less the farther it lies, so a border leaves a river in a curve. Toward a river's source the pull fades out, and past the end of a course nothing is carried. Where several watercourses draw a point, it is drawn toward the one that draws it most strongly, by as much as that one outdoes the next, so the pull falls to nothing wherever the water it is drawn toward changes: midway between two rivers an outline stays where it was painted, and nowhere is it thrown from side to side. Where a point is carried depends on where it lies and on the stretch of outline round it, never on whose outline it is: the territories either side of a border are carried alike, to the last bit (every edge is divided from the same one of its ends, and the stretches are averaged in whole coordinate units), and nothing opens between them → cut to the land: each polity's **territory**. Every edge of a territory is told apart as running along a shore, along a watercourse or **overland**. Then, for the surface's tiles near an edge: who holds each sample, how far the nearest edge lies, and whether that edge runs overland; a tile no edge comes near says nothing. It reads the coast (step 1) and the watercourses (step 3) and is worked out again on every derive, so a river the land moves takes the border with it and leaves no sliver. A territory is carried again when its paint or any watercourse changes, and cut again when the coast near it does; one that comes out as it was is the very outline it was, so nothing that reads it works again, and a tile's realms are kept while the edges near it stand. Not built: the shared-boundary graph (each territory carries its own edges, and the two sides of a border agree because they are carried alike), snapping to ridges, and nested layers (children cut to parents).
7. **Cover** (PLAN D58): each cover class becomes a field over the ground, per tile: how densely trees stand. A field fades in from the painted edge, thins toward the class's height limit and on steep ground, and keeps clear of watercourses (of routes too is DEFERRED). Classes that share a boundary meet with no gap; only the outer edge of all cover wanders.
8. **Points** (PLAN D75): each settlement and site stands where its anchor is found (§4.5): on the nearest watercourse or shore within reach of where it was put, or at that point. A standing is kept while its feature and what it holds on to stand: one on a river is found again when the watercourses change, one on a shore when the coast does, and one that holds on to nothing never. Each becomes a **mark**: where it stands, the height of the ground there, and the shapes the style gives its class at the map's scale. Nothing of the surface reads them. Settlements drawn as blocks of streets are DEFERRED.
9. **Projection** (PLAN D57, §2.4): the view's style sets the tilt. The surface is lifted where it is drawn; lines people add are lifted with it. Identity when the style has no tilt.
10. **Labels** (PLAN D80, D81, D83): local, deterministic placement on the page, where the things named are drawn. The roads and water names keep off are gathered first, once, so every name reads the same; then the names of the areas whose style says they lead (a sea's, a realm's, a land's) are set, as below, before any other, which keep clear of their glyphs. As built for settlements and sites: each name is set in its class's face with the font's kerning and stands beside its mark, in the first of eight places round it clear of every other mark and of every name set before it, a road or water across a place costing it; names are set by their class's rank, then by id, and one with no place clear is not set. Then rivers' and named roads' names, each along its line where it is drawn over land: the line walked in even steps and eased, its stretches that hold the name scored by how far they stray from straight, how steep they run and how far they lie from where the name holds on, and the name laid along the first that keeps it clear of every mark, every name set before it and its own line, and that no road or other water crosses, else the first that keeps it clear; a river's name spaced as its style says, closer where nothing holds it so; a long line's name set again further along. Each becomes a **label**: the glyphs of its face, each with where its origin lies from the point the label is drawn about and the way its baseline runs, its size, ink and halo, and what of the page it covers. The roads and water about each name and its places round its mark are kept while what they read stands, and so is a line's name while nothing near its line changes. Then the names of the other areas (PLAN D83). Each name of an area is set across the ground it names: that ground laid on a grid of cells with an exact distance transform; the corridor of room deep enough for the name along the way the ground lies longest, held to its style's steepest; a gentle arc through the corridor's middle about where the name stands, spaced out over a share of the ground and sized by how large it is; the first of the ways, spacings, slides and shifts, counted by how far each strays, that keeps it inside its ground and clear of every mark and name set before it and that no road or water runs along (inside its glyphs for more than two and a half times as long as it is tall), else the first that keeps it clear; a small area's name running on past its ends by its style's share, and one that shrinks for want of room running on at its smallest, where its line need only cross the ground at its middle and its glyphs may hang past the edge. An area's room is kept while its ground stands, and its name while nothing near where it was tried changed (marks, names, roads and water), nor the ground under it. The names set nowhere for want of room are listed by their entities' ids beside the scene (`crowdedOut`, PLAN D104). Last, the **overview** (PLAN D141): the names of lands, seas and realms set again by themselves, by the style's rules for it and each about the middle of its ground, kept as the others are. The screen shows it in place of the labels when zoomed out; export never reads it.
11. **Zones** (PLAN D73): each zone's strokes are folded on their own, in order (a stroke takes ground in or lets it go), and cut to the world's bounds: its **ground**. Nothing the land or the weather made is read, and nothing in the surface changes. A zone's ground, and the roomiest point of it, are kept while its strokes stand.
12. **Names** (PLAN D68): every entity's seed is looked up in what the steps above made (the coastline, each painted class cut to the land, the watercourses) and comes out as a **placement**: the entity's id, where its name stands, and what it names now, or nothing when its thing is gone with none of its kind near. A zone's name needs no lookup: it stands where its ground is roomiest, or where it was put by hand while that point is on its ground, and names nothing once all its ground was let go. Nor does a point feature's: it stands where the feature does (step 8), and its placement says what the feature stands on. A polity's name stands on its territory in the same way, and names nothing while it holds no land. Placements travel beside the scene, not in it: the editor reads them to say what a pointer is over and where a name is typed, and a name no label sets (step 10), for want of room, is found through the outline. Each lookup is kept while its seed and the outlines it reads are the very same; a ring with many edges keeps them in a grid, so a lookup reads the edges near its point.
13. **Scene**: everything above becomes a backend-agnostic display list for the view (D27). The surface is carried as **tiles** of land and the water near it (per tile: heights, shore distance, tree density, low-ground tone, the stretches of watercourse near it and, near a territory's edge, whose land each sample is and how far that edge lies, with provenance) plus two coarse fields over the whole map on one grid, the **sea floor** (depth) and the **climate** (wetness, warmth at sea level, and how fast high ground cools): the screen draws them with a shader, export with the same arithmetic on the CPU. The grain of tree cover is world-anchored and hashed, so both draw the same mound in the same place. The scene also carries its **look** (tilt, light and tones, from the style and the world's settings); colors are not in it: tones name palette roles, which the page resolves in the style the scene was derived in and the scheme in use, so a theme or style change uploads nothing. The engine worker sends the page only the tiles and fields that changed since the last scene. Over the surface the scene lists the **marks** of point features (step 8), in the order their features were read: each is drawn where the ground it stands on is drawn, lifted with it, as plain shapes in palette roles, by vector shapes in export and by the same shapes on screen. Under the marks it lists the **lines** of routes (step 5), in the order their routes were read: each in the stretches of it that are in sight, with the height of its ground at every point and the step of its dashes carried across whatever hides it, so a dash falls in the same place on screen and in export. Where nearer ground hides a stretch's end, the stretch carries the slant of that ground's outline (`LineRun.hidden`). Both backends cut the line there along it, with shapes from one function (`partsOf`), and round only the ends of the route itself. A route's bridges are marks, listed before those of point features: a bridge lies under the town that stands at it. Unchanged lines and marks cross from the engine worker by name, as tiles do, and the screen draws both in parts of the map, so one road drawn redraws the part it is in. Over everything the scene lists its **labels** (step 10), which cross by name as well: the screen draws each glyph from its distance field, the halos of all before the ink of any, and export writes each glyph's outline.

**Cross-cutting rules**

- **Provenance** (D26): every derived item records its sources (paint op IDs via Clipper2 Z, feature IDs, entity IDs). This powers hover, selection, patches, the outline panel and "why is this here?" explanations.
- **Intent beats physics:** rivers follow the land people shape: paint high ground across one and it finds another way on the next derive. Step 4 carves the ground to every course, a gorge where it must cross high ground, so water never runs uphill.
- **Tiles, kept by what they read:** the coast field, heights, carving, cover and the surface are worked out per world-anchored tile with overlap padding, and a tile is kept while a fingerprint of everything it reads is unchanged. One that is worked out again and comes out as it was is the very tile it was: a tile of heights, of carving or of cover is told by a digest of what it holds, and a surface item's key is such a digest. Painted masks, river courses and coarse region-wide fields are kept the same way, by their inputs. Paint folds are whole-layer, with checkpoints.
- **What still follows the world's size:** on every change to the coast the land is rasterized and the sea floor rebuilt over the whole region, and the coast's rings are put together and smoothed whole; on every change to the ground rain, moisture, drainage and flow run over the whole region. A painted class is cut to the land by the rings of the coast whose bounds meet its own, and kept while those and its paint stand: on a continent that is one ring, every class is cut again on every change to the coast. A territory is cut the same way. It is carried onto the watercourses again only when a course its outline reads has other points, or water from or to another of them. Measured in PROGRESS, next steps in DEFERRED.

Each stage keeps its results by fingerprint, not by bounding box (PLAN §2).

---

## 7. Sync, auth, permissions

0. **Handshake** (D42): the first WebSocket message carries credentials (a JWT or public token, **never in the URL**, where logs and referrers would capture it) plus the client's app and schema versions. Clients that are too old are turned away with "reload to update". The DO doesn't sync anything before a valid handshake.
1. **Members:** the client gets a Supabase JWT and connects to `wss://realtime.<domain>/world/<id>`. The DO verifies the JWT against Supabase's public signing keys and reads the role with that same token, so the access rules decide. When a world's membership, visibility, public link or trash changes, a trigger tells its room through `pg_net` (`private.refresh_room`, with the room's address and a shared secret from Vault). Like the purge of a deleted world and of replaced photos, the message is kept in `private.worker_messages` until it is answered, and told again where it is not (`private.settle_worker_messages()`, every minute); the room reads everyone's role again with the secret key, tells those whose role changed (a `role` message) and turns away those removed and visitors whose link no longer opens it. Where Supabase cannot be asked, at the handshake or when sharing changed, the room refuses no one and keeps no one on what was true before: it closes the socket to come back (`tryAgain`), and the client connects again.
2. **Presence** carries the account it comes from: the DO relays a presence only when its user id is the socket's own, so the mark on its avatar (PLAN D91) is never another's. The name beside it is still the sender's own word (DEFERRED).
3. **Editors/owners** sync fully. **Viewers** receive updates only, and the DO **drops document updates they send** and says so; the client keeps them on the device and tells the person (PLAN D100). It says so once, and refuses every later edit from that connection with it, since each builds on the one before (PLAN D113).
4. **Public link viewers** connect with the public token in the handshake as anonymous, read-only viewers (D41): their presence is neither sent nor shown to them, so members' names stay with members. The link is `/w/<id>#view=<token>` and an invite `/join#<token>`: after `#`, which a browser never sends to a server. Rate limits on anonymous viewers wait for a need (DEFERRED). When a world turns private or its link is made new, the room turns its visitors away. **Gallery viewers** connect the same way with the world's own id as the token, which `public_world` answers for while the world is in the gallery (PLAN D86). A card's token (PLAN D101) and an admin's (item 6) are let in the same way, while they last.
5. **Guests** never connect. Their worlds live in IndexedDB until claimed.
6. The DO enforces one **document size limit**, the same for every world (PLAN D87), and rejects oversized updates.
7. **Admin read-only access:** `/admin` server code takes a token that opens one world for a quarter of an hour (`admin_view_token`) after recording `world.view_content` (with reason) in `admin_audit_log`, and sends the admin to the world by it as by a public link: `public_world` answers for the token while it lasts, whatever the world's sharing, so the DO lets its holder in as a viewer, with no presence either way, as it does a public link's. Admins never get write access through the DO.
8. World-level roles mean members see the whole world. Per-entity secrets are DEFERRED; ID-only references keep that possible.

---

## 8. Lifecycle & versioning

| Event                      | What happens                                                                                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create (guest)             | Client generates the UUID, initializes the doc in IndexedDB, adds the world to the local list. A clear note says it lives only in this browser until the user signs up.                                                                                      |
| Create (signed in)         | RPC → `worlds` + owner row. The client initializes the doc and pushes it to the DO.                                                                                                                                                                          |
| Claim (guest signs up)     | Every guest world is uploaded, past the limit too, up to fair use (PLAN D90, D99). RPC creates the rows **with the existing UUID**. The client pushes its full Yjs state. Guest `by` IDs stay as they are for now (DEFERRED).                                |
| Open                       | Render from IndexedDB → connect → Yjs exchanges what's missing. A world opened before shows its stored scene at once, when this build of the app derived it from the same strokes and settings; otherwise, and always behind it, the engine derives the map. |
| Edit                       | One gesture = one Yjs transaction → DO SQLite + peers.                                                                                                                                                                                                       |
| Mirror                     | DO → `map_views_index`, `worlds.updated_at`, `doc_bytes`, batched every ~30 s.                                                                                                                                                                               |
| Thumbnail                  | Client renders → uploads through the app's server to R2 (`thumbnails/<world>/<drawn at>`), shown on its owner's worlds page only. A public world's card is drawn on the server from its document (`cards/<world>/<asked at>`, PLAN D101).                    |
| Version                    | The room keeps one a day while a world is edited (before an edit a day after its last, if it changed) and one before a migration; an editor keeps one by name or before a restore → R2 + `world_versions`.                                                   |
| Restore                    | The browser writes the version over the world as one edit its author can undo (`restoreVersion`), the world as it stood kept first. History is never rewritten.                                                                                              |
| Lost room                  | A room that holds no world, where its world has versions, brings it back from the newest before anyone joins (the restore drill, 2026-12-02).                                                                                                                |
| Export / import world file | `.world` file = Yjs state + metadata JSON (fflate). Lets guests back up, and anyone move worlds around.                                                                                                                                                      |
| Public link                | Owner toggles → new token. The preview image drawn on the server serves for unfurls (PLAN D101). Rotating the token revokes the link.                                                                                                                        |
| Admin action               | `/admin` server action (config + MFA verified) → audit row written **first** → action. If the audit write fails, the action doesn't run.                                                                                                                     |
| Transfer ownership         | An admin action (PLAN D46). The world joins what the new owner has, editable even past their limits (PLAN D99); karma moves with it.                                                                                                                         |
| Quota check                | Making a world and inviting an editor check **effective entitlements** before applying, with a clear message and no silent failure.                                                                                                                          |
| Change tier                | Subscribing applies at once; a cancellation at the period's end. Everything kept stays editable; past the limits, creating worlds and inviting editors is refused (PLAN D99).                                                                                |
| Lapse or expiry            | A timed grant ending is a lapse (PLAN D99). Nothing changes for what exists; history past 7 days is hidden by date.                                                                                                                                          |
| Takedown                   | From a notice or a review of flags (PLAN D92): audit row → private, `takedown_reason` set, live viewers closed, the owner emailed why. For copyright it is a strike, the third suspending the account. An admin sends a counter-notice on, then lifts it.    |
| Delete account             | Offer the export → delete owned worlds (cascade + DO/R2 purge job, cached photos too) → remove memberships → delete auth user.                                                                                                                               |
| Export account             | Account settings → one archive: each owned world's `.world` file and the account's records as JSON (profile, entitlements, votes, memberships). Meets data requests (PLAN D92).                                                                              |
| Delete                     | Trash (`deleted_at`). Purged from DO and R2 after 30 days.                                                                                                                                                                                                   |

**Schema migrations:** `meta.schemaVersion`. The DO migrates when a world loads, before accepting clients. Clients refuse newer documents and prompt a reload. Zod validation keeps unknown fields.

Until the DO exists each client migrates at open, so two tabs may upgrade the same world at once. Every step is therefore safe to run more than once: what it adds is either the same whoever adds it, or told apart by its id.

| Schema | Adds                                             | Safe on several clients because                                                                                                                                      |
| ------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2      | Relief and cover paint layers                    | Both layers are created under one fixed client id, so every client creates the very same maps                                                                        |
| 3      | World settings; marsh becomes lowland (PLAN D64) | Settings are a root map, with nothing to create. Each marsh stroke is painted again as lowland under an id made from its own, and a stroke id read twice counts once |
| 4      | The political paint layer (PLAN D74)             | The layer is created under one fixed client id, as those of schema 2 are, so every client creates the very same map                                                  |
| 5      | A resized world's middle and weather (PLAN D133) | Nothing changes: the step is there so a client that would place a resized world's edges about the origin refuses it and asks to reload                               |

Entities (PLAN D68) took no schema step: they live in a root map every client has from the start, and code that does not know them passes them by. Zones (PLAN D73) took none either: features live in a root map too, and the entity that names a zone is of a type older code passes by. Polities (PLAN D74) took step 4 for the layer their land is painted on; their entities needed none. Settlements and sites (PLAN D75), routes (D76), flags (D160) and pieces (D161) took none: they are features of kinds older code passes by, and the entity that names a settlement is of a type it passes by too.

**Engine versions** (kept simple):

- `meta.engineVersion` records the engine generation a world was last rendered with.
- Small changes ship freely. Scene goldens keep them imperceptible.
- A change that visibly alters existing maps bumps the version and is announced. No snapshot is taken for it (decided 2026-12-02): a world stores only intent, which an engine change leaves as it was, so a version taken before it would give back the same map drawn the new way. What can change a document as it opens is a schema migration, and the room keeps a version of a world before migrating it (version history, M6).
- Keeping old engines runnable (frozen bundles, before/after preview) is DEFERRED until users actually need pixel-stable maps.
- As built: `engineVersion` is written into every world and nothing reads it yet; the notice of a visible change waits for the first one after R1 (DEFERRED). Local caches guard themselves: a stored fold carries `FOLD_SNAPSHOT_VERSION`, held to a golden by a test, and a stored scene carries the build of the app that derived it, so neither is shown by other engine code.

**Size limit:** one for every world (PLAN D87), set in M5 from documents measured after long runs of edits (thousands, at random), so editing history alone never reaches it, with a warning at half of it. Server compaction (DEFERRED) is triggered at 10 MB.

---

## 9. Interaction principles → model consequences

1. **Instant, then better.** The stroke's own shape appears the same frame. The augmented result arrives once, when the stroke is released (PLAN D52), then full quality progressively. _Model:_ pure, memoized, incremental engine.
2. **Never surprise.** Output stays within the drawn corridor. _Model:_ `corridor` per op and per stroke.
3. **Precision follows magnification.** A loose stroke at low magnification gets a wide corridor, and a careful one zoomed in gets a tight one. _Model:_ corridor set at draw time.
4. **Show snaps before committing.** Targets highlight while drawing, and **Alt** disables snapping. _Model:_ anchors are created only from shown snaps, plus the `snap` flag.
5. **Snaps are relationships.** _Model:_ anchors (re-resolved), derived bridges, derived border snapping.
6. **One gesture, one undo.** Undoing a road removes its bridges and label too. _Model:_ derived things aren't stored.
7. **Adjust without breaking automation.** Drag a bend → `via`. Nudge a tree or drag a peak → `Patch`. Make one stretch of coast precise → per-op `roughness`. Detach is the last resort.
8. **Naming is pointing.** Click a thing and type its name. _Model:_ region locators with seeds.
9. **Maps are compositions at a scale.** Zoom magnifies, and "Detail map of this area" adds detail. _Model:_ `MapView.paper`, design scale, hierarchical scatter.
10. **Consistent everywhere.** Collaborators see visually identical maps. _Model:_ determinism rules (PLAN §1).

---

## 10. Open questions (proposed answers; decide when relevant)

| Question                                                                                            | Proposal                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| When the time UI exists: do edits made while viewing year T default to timeless or "from T onward"? | An explicit "editing era" toggle; the default stays timeless.                                                                                                                                                                                                                                          |
| Undo window                                                                                         | Per user, last 100 gestures (Y.UndoManager scoped to the user's origin).                                                                                                                                                                                                                               |
| Maximum world size                                                                                  | 40,000 × 20,000 km continental, 4,000 × 2,000 km regional.                                                                                                                                                                                                                                             |
| Can `quantum` change after creation?                                                                | No. "Re-scale world" would be an explicit migration.                                                                                                                                                                                                                                                   |
| Default surface for a new world                                                                     | Settled (PLAN D94): New world offers a blank world or a generated starter continent, made as ordinary paint ops.                                                                                                                                                                                       |
| Magnification range per view                                                                        | 1× to 16× the design scale (as built). Beyond that, prompt "create a detail map".                                                                                                                                                                                                                      |
| Rivers must be the same in every map of a world, though each map has its own scale                  | Rivers are inferred on a grid sized by the map's scale (PLAN D63), so a detail map would infer its own. Proposal: infer once, at the world's top-level map scale, and give those courses to every view; a detail map draws them finer and carves its own ground to them. Decide with detail maps (M6). |
| How a name, a town or a border holds on to an inferred river                                        | Settled. A name holds on by a seed (PLAN D68): the course whose water lies nearest within 4 mm on paper, unplaced when there is none. A border needs no seed (PLAN D74): it runs along the course it was painted near. A town keeps where it was put and stands on the nearest course so near (D75).   |
| A thin relief stroke used to raise nothing                                                          | Settled (PLAN D55, D59): peaks come in three sizes, so a thin stroke makes a ridge of small peaks and nothing extra is stored. Taller on demand still comes from peak patches and the elevation brush (M7).                                                                                            |
