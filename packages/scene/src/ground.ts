// The ground as heights, and the tilted view of it (after mapgen4): the map is seen from
// slightly in front, so every point is drawn up the page in proportion to its height, and
// nearer (southern) ground can hide what lies behind it. Everything that asks what a page
// point shows goes through the functions here, on the same heights the backends draw.
import type { Bounds } from './index';

/** Cells along each side of a surface tile. */
export const SURFACE_TILE_CELLS = 64;
/**
 * Samples a surface tile carries beyond its own cells on every side: what shading reads,
 * including the cover around a mound standing just past the tile's edge.
 */
export const SURFACE_MARGIN = 4;
/**
 * Samples along each side of a surface tile: its cells, the first cell of the next tile (so
 * neighboring tiles meet on shared samples), and the margin all round.
 */
export const SURFACE_SAMPLES = SURFACE_TILE_CELLS + 1 + SURFACE_MARGIN * 2;
const HALF = 0.5;

/**
 * One tile of the ground. Sample (a, b) is the cell (ti * SURFACE_TILE_CELLS - SURFACE_MARGIN
 * + a, likewise b), whose center lies half a cell in from its north-west corner.
 */
export interface SurfaceTile {
	ti: number;
	tj: number;
	/** Size of a cell in meters. */
	cellM: number;
	/** Height in meters at each sample, row by row from the north-west. */
	heights: Float32Array;
	/**
	 * How far each sample lies from the shore, in cells: positive on land, negative on water,
	 * exact near the shore. The engine keeps it to a few cells inland and to as far out to sea
	 * as water is shown deepening.
	 */
	inland: Float32Array;
	/**
	 * What grows at each sample: how densely trees stand, 0 to 1, or how far it is farmland, 0 to
	 * -1, as no ground is both. Absent where there is neither.
	 */
	canopy?: Float32Array;
	/**
	 * What the ground at each sample is, for its tone: how far it lies into low ground, 0 to 1, or
	 * how far it is dunes, 0 to -1, which show over low ground. Absent where it is neither.
	 */
	flat?: Float32Array;
	/**
	 * The watercourses on and near the tile; absent where there are none. They are too fine for
	 * the tile's cells, so they are kept as exact geometry and drawn from it.
	 */
	rivers?: TileRivers;
	/**
	 * Whose land the tile's ground is, where a territory's edge comes near; absent elsewhere:
	 * nothing is drawn of a realm deeper inside it than its band reaches.
	 */
	realms?: TileRealms;
	/** The tallest height among the samples: bounds how far anything here is lifted. */
	maxHeightM: number;
}

/**
 * The part of the page a tile's ground can be drawn on, in world meters: from the center of
 * its first cell to the center of the next tile's first, and as far north of that as its
 * tallest ground is lifted. A backend may skip a tile whose bounds lie off the page it draws.
 */
export function pageBounds(
	{ ti, tj, cellM, maxHeightM }: Pick<SurfaceTile, 'ti' | 'tj' | 'cellM' | 'maxHeightM'>,
	liftPerM: number,
): Bounds {
	const west = (ti * SURFACE_TILE_CELLS + HALF) * cellM;
	const north = (tj * SURFACE_TILE_CELLS + HALF) * cellM;
	const span = SURFACE_TILE_CELLS * cellM;
	return {
		minX: west,
		minY: north - maxHeightM * liftPerM,
		maxX: west + span,
		maxY: north + span,
	};
}

/**
 * How a tile holds its watercourses: as straight stretches of water, each with its own width
 * at either end, and for every part of the tile the stretches near it. Both backends read
 * this layout.
 */
export const RIVERS = {
	/**
	 * Numbers per stretch: ax, ay, bx, by in cells from the tile's north-west corner, then half
	 * the water's width at a and at b, in cells, then 1 where the water is held by a marsh and 0
	 * where it is a river's.
	 */
	values: 7,
	/** The tile is divided into this many squares along each side... */
	buckets: 16,
	/** ...each listing up to this many stretches, nearest first... */
	slots: 16,
	/** ...among those whose banks lie within this many cells of it: room for a bank's pixel of blend when the map is seen small. */
	marginCells: 2,
	/** Fills the slots a square does not use. */
	none: -1,
} as const;

export interface TileRivers {
	/** `RIVERS.values` numbers per stretch. */
	stretches: Float32Array;
	/**
	 * For each square of the tile, row by row from the north-west, `RIVERS.slots` stretches as
	 * indexes into `stretches`, nearest first, then `RIVERS.none`.
	 */
	near: Int16Array;
}

/**
 * How a tile says whose land its ground is: for each sample, who holds it, and how far the
 * nearest edge of any territory lies. Between samples the two are read together (see
 * `realmBetween`), so a border is as crisp as the shore at any magnification.
 */
export interface TileRealms {
	/**
	 * Who holds each sample: a realm's number among those on this tile, counted from 1; 0 where
	 * no one does. The numbers are the tile's own, so a realm founded elsewhere changes nothing
	 * here.
	 */
	holders: Uint8Array;
	/**
	 * The color of each realm on the tile: for the holder numbered n, `colors[n - 1]` is its
	 * color's number in the look's list, counted from 1.
	 */
	colors: Uint8Array;
	/**
	 * How far each sample lies from the nearest edge of any territory, in cells: measured from
	 * the edge itself, and kept to `REALMS.farCells` beyond where a band has faded out.
	 */
	edges: Float32Array;
	/**
	 * How much farther from each sample the nearest edge that runs overland lies than its nearest
	 * edge of all, in cells: 0 where that edge runs overland itself, and `REALMS.noBorderCells`
	 * where none that does is near. A line is drawn on such an edge. Being a distance, this can be
	 * read between samples, so the line ends cleanly where it meets a shore or a river.
	 */
	toBorder: Float32Array;
}

export const REALMS = {
	/** Past a band's reach a tile says no more than "this far at least": this many cells on. */
	farCells: 2,
	/**
	 * A look's realm colors are drawn up to this many: the screen holds each as a value of its
	 * own, and what one backend cannot draw none draws. A realm of a color past it has no band.
	 */
	mostColors: 8,
	/** Where no edge that runs overland is near a sample, one is said to lie this many cells farther than its nearest: far past any line's width. */
	noBorderCells: 64,
} as const;

/** Whose land a point is, and how far inside it. */
export interface RealmReading {
	/** The realm that holds the point: its number on the tile, from 1; 0 where no one does. */
	holder: number;
	/** That realm's color: its number in the look's list, from 1; 0 where no one holds the point. */
	color: number;
	/** How far inside that holder's ground the point lies from the nearest territory's edge, in cells. */
	inside: number;
	/** How far the nearest edge that runs overland lies from the point, in cells. */
	border: number;
}

/** The nearest stretch of a watercourse to a point. */
export interface RiverReading {
	/** How far the point lies from the stretch's axis, in cells. */
	axis: number;
	/** Half the water's width there, in cells. */
	half: number;
	/** Unit vector from the axis toward the point: the way to the nearer bank. */
	awayX: number;
	awayY: number;
	/** Whether the water is held by a marsh: one of its ponds or channels. */
	marsh: boolean;
}

/**
 * A coarse world-anchored grid over the whole map, for what varies slowly: cell (i, j) is
 * centered at ((originI + i + 0.5) * cellM, (originJ + j + 0.5) * cellM). A field on it is
 * read between cell centers, and beyond the grid it is as at the grid's edge.
 */
export interface CoarseGrid {
	cellM: number;
	originI: number;
	originJ: number;
	width: number;
	height: number;
	/** Content fingerprint: equal keys mean the same field. */
	key: string;
}

/**
 * How deep the water is over the whole map. The sea floor is smooth, so it is kept far
 * coarser than the land.
 */
export interface SeaField extends CoarseGrid {
	/** Depth in meters at each cell center, row by row from the north-west; zero on land. */
	depths: Float32Array;
}

/**
 * The land's climate over the whole map: how wet it is, from the rain that falls on it, and
 * how warm, from where on its planet it lies. A style tones the ground by both, together with
 * its height. Both are given over water too, so a shore reads them without a seam.
 */
export interface ClimateField extends CoarseGrid {
	/** Wetness at each cell center, row by row from the north-west: 0 is parched, 1 soaked. */
	wetness: Float32Array;
	/** Warmth at sea level at each cell center: 0 as at a pole, 1 as at the equator. */
	warmth: Float32Array;
	/** Warmth lost for every meter the ground stands above the sea. */
	coolingPerM: number;
}

/** How warm land is taken to be where nothing says: neither cold nor hot. */
export const TEMPERATE = 0.5;

/** The ground as a function of position. */
export interface HeightSource {
	readonly cellM: number;
	/** No height anywhere exceeds this. */
	readonly maxHeightM: number;
	/** Height in meters at a world point; zero on water. */
	heightAt(x: number, y: number): number;
	/** How far a world point lies from the shore, in cells; negative on water. */
	inlandAt(x: number, y: number): number;
	/** How densely trees stand at a world point, 0 to 1. */
	canopyAt(x: number, y: number): number;
	/** How far a world point is farmland, 0 to 1. */
	fieldsAt(x: number, y: number): number;
	/** How far a world point lies into low ground, 0 to 1. */
	flatAt(x: number, y: number): number;
	/** How far a world point is dunes, 0 to 1. */
	sandAt(x: number, y: number): number;
	/** How deep the water is at a world point, in meters. */
	depthAt(x: number, y: number): number;
	/** How wet the land is at a world point, 0 to 1. */
	wetnessAt(x: number, y: number): number;
	/**
	 * How warm it is at a world point where the ground stands this high: 1 as at the equator
	 * by the sea, 0 as at a pole, and colder yet on high ground.
	 */
	warmthAt(x: number, y: number, heightM: number): number;
	/** The nearest stretch of a watercourse to a world point, if any runs near it. */
	riverAt(x: number, y: number): RiverReading | undefined;
	/** Whose land a world point is, where a territory's edge is near enough to show. */
	realmAt(x: number, y: number): RealmReading | undefined;
	/** No height a walk reaching `reachM` south of the point can meet exceeds this. */
	ceilingNear(x: number, y: number, reachM: number): number;
}

const T = SURFACE_TILE_CELLS;
const S = SURFACE_SAMPLES;
const LAST_CELL = T - 1;
/** Tile indexes fit in 20 bits on any world, so (ti, tj) packs into one exact number. */
const INDEX_OFFSET = 2 ** 19;
const INDEX_STRIDE = 2 ** 20;
/** Where no tile holds a point, it is open water: farther from land than any tile tracks. */
const OPEN_WATER_CELLS = Number.NEGATIVE_INFINITY;

function tileKey(ti: number, tj: number): number {
	return (ti + INDEX_OFFSET) * INDEX_STRIDE + (tj + INDEX_OFFSET);
}

/** A coarse field at a world point: read between cell centers, and as at the edge beyond the grid. */
function coarseAt(grid: CoarseGrid, values: Float32Array, x: number, y: number): number {
	const gx = Math.min(grid.width - 1, Math.max(0, x / grid.cellM - HALF - grid.originI));
	const gy = Math.min(grid.height - 1, Math.max(0, y / grid.cellM - HALF - grid.originJ));
	const i = Math.max(0, Math.min(grid.width - 2, Math.floor(gx)));
	const j = Math.max(0, Math.min(grid.height - 2, Math.floor(gy)));
	const fx = gx - i;
	const fy = gy - j;
	const at = (di: number, dj: number) =>
		values[Math.min(grid.height - 1, j + dj) * grid.width + Math.min(grid.width - 1, i + di)] ?? 0;
	const north = at(0, 0) * (1 - fx) + at(1, 0) * fx;
	const south = at(0, 1) * (1 - fx) + at(1, 1) * fx;
	return north * (1 - fy) + south * fy;
}

class TileSource implements HeightSource {
	readonly cellM: number;
	readonly maxHeightM: number;
	private readonly tiles = new Map<number, SurfaceTile>();
	private readonly ceilings = new Map<number, { rows: number; ceiling: number }>();

	constructor(
		tiles: Iterable<SurfaceTile>,
		private readonly sea: SeaField | undefined,
		private readonly climate: ClimateField | undefined,
	) {
		let cellM = 1;
		let maxHeightM = 0;
		for (const tile of tiles) {
			this.tiles.set(tileKey(tile.ti, tile.tj), tile);
			cellM = tile.cellM;
			maxHeightM = Math.max(maxHeightM, tile.maxHeightM);
		}
		this.cellM = cellM;
		this.maxHeightM = maxHeightM;
	}

	heightAt(x: number, y: number): number {
		return this.sample(x, y, 'heights', 0);
	}

	inlandAt(x: number, y: number): number {
		return this.sample(x, y, 'inland', OPEN_WATER_CELLS);
	}

	canopyAt(x: number, y: number): number {
		return Math.max(0, this.sample(x, y, 'canopy', 0));
	}

	fieldsAt(x: number, y: number): number {
		return Math.max(0, -this.sample(x, y, 'canopy', 0));
	}

	flatAt(x: number, y: number): number {
		return Math.max(0, this.sample(x, y, 'flat', 0));
	}

	sandAt(x: number, y: number): number {
		return Math.max(0, -this.sample(x, y, 'flat', 0));
	}

	depthAt(x: number, y: number): number {
		const { sea } = this;
		return sea ? coarseAt(sea, sea.depths, x, y) : Number.POSITIVE_INFINITY;
	}

	wetnessAt(x: number, y: number): number {
		const { climate } = this;
		return climate ? coarseAt(climate, climate.wetness, x, y) : 0;
	}

	warmthAt(x: number, y: number, heightM: number): number {
		const { climate } = this;
		return climate
			? coarseAt(climate, climate.warmth, x, y) - climate.coolingPerM * heightM
			: TEMPERATE;
	}

	riverAt(x: number, y: number): RiverReading | undefined {
		const cellX = x / this.cellM;
		const cellY = y / this.cellM;
		const ti = Math.floor(cellX / T);
		const tj = Math.floor(cellY / T);
		const rivers = this.tiles.get(tileKey(ti, tj))?.rivers;
		return rivers ? nearestStretch(rivers, cellX - ti * T, cellY - tj * T) : undefined;
	}

	realmAt(x: number, y: number): RealmReading | undefined {
		const gx = x / this.cellM - HALF;
		const gy = y / this.cellM - HALF;
		const i = Math.floor(gx);
		const j = Math.floor(gy);
		const tile = this.tileFor(i, j);
		if (!tile?.realms) return undefined;
		const k = (j - tile.tj * T + SURFACE_MARGIN) * S + (i - tile.ti * T + SURFACE_MARGIN);
		return realmBetween(tile.realms, k, gx - i, gy - j);
	}

	/** The tallest height over the tiles a walk from the point can meet. */
	ceilingNear(x: number, y: number, reachM: number): number {
		const ti = Math.floor(Math.floor(x / this.cellM - HALF) / T);
		const tj = Math.floor(Math.floor(y / this.cellM - HALF) / T);
		const lastTj = Math.floor((Math.floor((y + reachM) / this.cellM - HALF) + 1) / T);
		const rows = lastTj - tj;
		const key = tileKey(ti, tj);
		const known = this.ceilings.get(key);
		if (known && known.rows >= rows) return known.ceiling;
		// Bilinear lookups near a tile's side read the next tile over, so its neighbors count.
		let ceiling = 0;
		for (let dj = 0; dj <= rows; dj++) {
			for (let di = -1; di <= 1; di++) {
				ceiling = Math.max(ceiling, this.tiles.get(tileKey(ti + di, tj + dj))?.maxHeightM ?? 0);
			}
		}
		this.ceilings.set(key, { rows, ceiling });
		return ceiling;
	}

	/**
	 * The tile whose samples hold cells (i, j) to (i + 1, j + 1). A tile of open water is not
	 * kept; its last column and row are still read from the tile beyond, where one may be.
	 */
	private tileFor(i: number, j: number): SurfaceTile | undefined {
		const ti = Math.floor(i / T);
		const tj = Math.floor(j / T);
		const own = this.tiles.get(tileKey(ti, tj));
		if (own) return own;
		const east = i - ti * T === LAST_CELL ? 1 : 0;
		const south = j - tj * T === LAST_CELL ? 1 : 0;
		if (east === 0 && south === 0) return undefined;
		return (
			(east === 1 ? this.tiles.get(tileKey(ti + 1, tj)) : undefined) ??
			(south === 1 ? this.tiles.get(tileKey(ti, tj + 1)) : undefined) ??
			(east === 1 && south === 1 ? this.tiles.get(tileKey(ti + 1, tj + 1)) : undefined)
		);
	}

	private sample(
		x: number,
		y: number,
		field: 'heights' | 'inland' | 'canopy' | 'flat',
		empty: number,
	): number {
		const gx = x / this.cellM - HALF;
		const gy = y / this.cellM - HALF;
		const i = Math.floor(gx);
		const j = Math.floor(gy);
		const tile = this.tileFor(i, j);
		if (!tile) return empty;
		const values = tile[field];
		if (!values) return empty;
		const k = (j - tile.tj * T + SURFACE_MARGIN) * S + (i - tile.ti * T + SURFACE_MARGIN);
		const fx = gx - i;
		const fy = gy - j;
		const north = (values[k] ?? 0) * (1 - fx) + (values[k + 1] ?? 0) * fx;
		const south = (values[k + S] ?? 0) * (1 - fx) + (values[k + S + 1] ?? 0) * fx;
		return north * (1 - fy) + south * fy;
	}
}

/** The four samples round a point, as steps from the first: across a row, then down one. */
const AROUND = [0, 1, S, S + 1] as const;

/**
 * Whose land a point between four samples is: `first` is the sample to its north-west, and
 * (fx, fy) how far east and south of it the point lies, in cells. For each holder among the
 * four, the point's depth inside that holder's ground is read between the samples, a sample
 * of another holder counting as that far outside: across a straight edge that is exact, so
 * the edge is drawn where it lies and not where the samples are. The point is the holder's
 * in whose ground it lies deepest; of equals, the first in the order of `AROUND`. Both backends
 * follow this.
 */
export function realmBetween(
	{ holders, colors, edges, toBorder }: TileRealms,
	first: number,
	fx: number,
	fy: number,
): RealmReading {
	const weights = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
	let holder = 0;
	let inside = Number.NEGATIVE_INFINITY;
	let farther = 0;
	for (let c = 0; c < AROUND.length; c++) {
		farther += (weights[c] ?? 0) * (toBorder[first + (AROUND[c] ?? 0)] ?? 0);
		const candidate = holders[first + (AROUND[c] ?? 0)] ?? 0;
		let depth = 0;
		for (let d = 0; d < AROUND.length; d++) {
			const at = first + (AROUND[d] ?? 0);
			const edge = edges[at] ?? 0;
			depth += (weights[d] ?? 0) * ((holders[at] ?? 0) === candidate ? edge : -edge);
		}
		if (depth > inside) {
			inside = depth;
			holder = candidate;
		}
	}
	return {
		holder,
		color: holder > 0 ? (colors[holder - 1] ?? 0) : 0,
		inside,
		border: Math.max(0, inside) + farther,
	};
}

/**
 * The stretch of water nearest a point of a tile (in cells from its north-west corner): the
 * one whose bank is nearest, so a wide river beats a thin stream the same way off.
 */
export function nearestStretch(
	{ stretches, near }: TileRivers,
	x: number,
	y: number,
): RiverReading | undefined {
	const last = RIVERS.buckets - 1;
	const bucketCells = T / RIVERS.buckets;
	const bi = Math.min(last, Math.max(0, Math.floor(x / bucketCells)));
	const bj = Math.min(last, Math.max(0, Math.floor(y / bucketCells)));
	const from = (bj * RIVERS.buckets + bi) * RIVERS.slots;
	if (near[from] === RIVERS.none) return undefined;
	let nearest = Number.POSITIVE_INFINITY;
	const reading: RiverReading = {
		axis: Number.POSITIVE_INFINITY,
		half: 0,
		awayX: 0,
		awayY: 0,
		marsh: false,
	};
	for (let slot = 0; slot < RIVERS.slots; slot++) {
		const index = near[from + slot] ?? RIVERS.none;
		if (index === RIVERS.none) break;
		const k = index * RIVERS.values;
		const ax = stretches[k] ?? 0;
		const ay = stretches[k + 1] ?? 0;
		const dx = (stretches[k + 2] ?? 0) - ax;
		const dy = (stretches[k + 3] ?? 0) - ay;
		const lengthSquared = dx * dx + dy * dy;
		const along =
			lengthSquared > 0
				? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
				: 0;
		const offX = x - ax - dx * along;
		const offY = y - ay - dy * along;
		const axis = Math.sqrt(offX * offX + offY * offY);
		const halfA = stretches[k + 4] ?? 0;
		const half = halfA + ((stretches[k + 5] ?? 0) - halfA) * along;
		if (axis - half >= nearest) continue;
		nearest = axis - half;
		reading.axis = axis;
		reading.half = half;
		reading.marsh = (stretches[k + 6] ?? 0) > 0;
		// Beside a stretch the bank lies straight across it, to the side the point is on; past
		// an end it curves round it. On the axis itself both banks are as near, and the offset
		// gives no direction: there the answer is straight across, either way.
		const length = Math.sqrt(lengthSquared);
		const straightX = length > 0 ? -dy / length : 0;
		const straightY = length > 0 ? dx / length : 0;
		if ((along > 0 && along < 1) || axis <= 0) {
			const side = offX * straightX + offY * straightY >= 0 ? 1 : -1;
			reading.awayX = side * straightX;
			reading.awayY = side * straightY;
		} else {
			reading.awayX = offX / axis;
			reading.awayY = offY / axis;
		}
	}
	return reading;
}

/**
 * The ground the given tiles describe, over the given sea and in the given climate: open
 * water wherever there is no tile, the deepest sea where there is no sea floor to read, and
 * parched, temperate land where nothing says how wet or how warm it is.
 */
export function groundSource(
	tiles: Iterable<SurfaceTile>,
	sea?: SeaField,
	climate?: ClimateField,
): HeightSource {
	return new TileSource(tiles, sea, climate);
}

/**
 * World y of the ground seen at a point on the page: the nearest ground drawn there. A pointer
 * over a mountain means the mountain, not the plain behind it.
 *
 * Going north along a column, the ground runs straight between cell centers, and so does
 * where it is drawn. Checking each center therefore finds every place the surface crosses the
 * page point, and the crossing itself is exact.
 */
export function seenGroundY(
	source: HeightSource,
	x: number,
	pageY: number,
	liftPerM: number,
): number {
	const farthest = source.maxHeightM * liftPerM;
	if (farthest <= 0) return pageY;
	const reach = source.ceilingNear(x, pageY, farthest) * liftPerM;
	if (reach <= 0) return pageY;
	const cell = source.cellM;
	/** Positive while the ground at y is drawn below the page point. */
	const below = (y: number) => y - source.heightAt(x, y) * liftPerM - pageY;
	let south = pageY + reach;
	let belowSouth = below(south);
	for (let j = Math.ceil(south / cell - HALF) - 1; south > pageY; j--) {
		const north = Math.max(pageY, (j + HALF) * cell);
		const belowNorth = below(north);
		if (belowNorth <= 0) {
			const span = belowSouth - belowNorth;
			return span > 0 ? north + ((south - north) * -belowNorth) / span : north;
		}
		south = north;
		belowSouth = belowNorth;
	}
	return pageY;
}
