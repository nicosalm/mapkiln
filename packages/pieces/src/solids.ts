// The pieces as solids: how far a point lies from each one's surface, below zero inside. Each
// stands on a turned plinth. A turned figure keeps the corners of its profile, and a carved one is
// cut in flats that meet in edges: a board cut to an outline and planed down toward its edge, or a
// block cut by planes. Sizes are in the pieces' own units; x runs east, y up and z south, toward
// the viewer.

type Outline = readonly (readonly [number, number])[];
type Spot = readonly [number, number, number];

/** What a point of a piece is made of: the piece's own color, the token's raised figure, or a hollow. */
export const PART = { body: 0, raised: 1, hollow: 2 } as const;
export type Part = (typeof PART)[keyof typeof PART];

export interface Hit {
	distance: number;
	part: Part;
}

const { max, min, abs, hypot, cos, sin, tan, atan2, round, PI, SQRT1_2 } = Math;
const clamp = (value: number, least: number, most: number) => min(most, max(least, value));

/** The distance to a closed outline, below zero inside it. */
function toOutline(outline: Outline, x: number, y: number): number {
	let nearest = Number.POSITIVE_INFINITY;
	let inside = false;
	let [bx, by] = outline[outline.length - 1] ?? [0, 0];
	for (const [ax, ay] of outline) {
		const ex = bx - ax;
		const ey = by - ay;
		const wx = x - ax;
		const wy = y - ay;
		const along = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
		nearest = min(nearest, (wx - ex * along) ** 2 + (wy - ey * along) ** 2);
		if (ay > y !== by > y && x < (ex * wy) / ey + ax) inside = !inside;
		bx = ax;
		by = ay;
	}
	return (inside ? -1 : 1) * Math.sqrt(nearest);
}

/** A flat face of a block: the way it looks, and how far out it lies. */
type Face = readonly [x: number, y: number, z: number, reach: number];

/** The face through a point that looks a given way. */
function face([nx, ny, nz]: Spot, [px, py, pz]: Spot): Face {
	const length = hypot(nx, ny, nz);
	return [nx / length, ny / length, nz / length, (nx * px + ny * py + nz * pz) / length];
}

/** A block cut by flat faces: what lies behind them all. */
function block(faces: readonly Face[], x: number, y: number, z: number): number {
	let nearest = Number.NEGATIVE_INFINITY;
	for (const [nx, ny, nz, reach] of faces) nearest = max(nearest, nx * x + ny * y + nz * z - reach);
	return nearest;
}

/** A box about the origin, its three half sides given. */
const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
	max(abs(x) - w, abs(y) - h, abs(z) - d);

/**
 * A board cut to an outline: `flat` is how far a point lies from the outline and `deep` how far
 * past the board's face, with the edge between the two cut off this wide.
 */
function board(flat: number, deep: number, chamfer = 0): number {
	return max(flat, deep, (flat + deep + chamfer) * SQRT1_2);
}

/** How a board is planed: how thick it is in its middle and at its edge, each from its middle plane, and how steeply it rises between. */
interface Planing {
	table: number;
	edge: number;
	slope: number;
}

/** A board cut to an outline and planed down toward its edge on both faces, so that a narrow part of it comes to a ridge. */
function planed(flat: number, z: number, { table, edge, slope }: Planing): number {
	const deep = abs(z);
	return max(flat, deep - table, (deep - edge + slope * flat) / hypot(1, slope));
}

/** A turn about the upright axis. */
const turned = (x: number, z: number, by: number) =>
	[cos(by) * x + sin(by) * z, -sin(by) * x + cos(by) * z] as const;

/** A run of points with its corners cut, so that a drawn curve needs few of them. Its ends stay where they are. */
function swept(points: Outline, rounds = 2): Outline {
	let run = points;
	for (let each = 0; each < rounds; each++) {
		const cut: (readonly [number, number])[] = [];
		run.forEach(([ax, ay], i) => {
			const next = run[i + 1];
			if (!next) return;
			const [bx, by] = next;
			cut.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
			cut.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
		});
		run = [
			run[0] as readonly [number, number],
			...cut,
			run[run.length - 1] as readonly [number, number],
		];
	}
	return run;
}

/** A lathe's profile, given up one side from the foot to the top, and mirrored so that its axis lies inside. */
function profile(side: Outline): Outline {
	const mirrored = side.toReversed().filter(([out]) => out !== 0);
	return [...side, ...mirrored.map(([out, up]) => [-out, up] as const)];
}

const lathe = (outline: Outline, x: number, y: number, z: number) =>
	toOutline(outline, hypot(x, z), y);

/** The plinth every piece stands on: a low round with its upper edge cut off. */
const PLINTH = { height: 0.1, chamfer: 0.055 } as const;
const PLINTH_TOP = PLINTH.height + PLINTH.chamfer;
const plinth = (radius: number): Outline => [
	[radius, 0],
	[radius, PLINTH.height],
	[radius - PLINTH.chamfer, PLINTH_TOP],
];
/** A collar: a thin round standing out from a stem, its upper edge cut off. */
const collar = (radius: number, from: number, stem: number): Outline => [
	[radius, from + 0.03],
	[radius, from + 0.08],
	[radius - 0.075, from + 0.125],
	[stem, from + 0.125],
];

const PAWN_BODY: Outline = [
	[0.36, PLINTH_TOP],
	[0.25, 0.4],
	[0.165, 0.74],
	[0.145, 0.98],
];
const PAWN_TOP: Outline = [...collar(0.285, 0.98, 0.115), [0.115, 1.2]];
const PAWN = profile([...plinth(0.5), ...swept(PAWN_BODY), ...PAWN_TOP]);
/** A pawn that stands on a plinth it shares has none of its own. */
const COMPANION = profile([[0.36, 0], ...swept(PAWN_BODY), ...PAWN_TOP]);
const PAWN_HEAD = { up: 1.4, radius: 0.28 } as const;

const ball = (x: number, y: number, z: number, radius: number) => hypot(x, y, z) - radius;

const pawnAt = (outline: Outline, x: number, y: number, z: number) =>
	min(lathe(outline, x, y, z), ball(x, y - PAWN_HEAD.up, z, PAWN_HEAD.radius));

/** Pawns on one plinth: where each stands, and how large. */
const COMPANIONS = [
	[0, -0.26, 0.86],
	[-0.35, 0.2, 0.7],
	[0.35, 0.2, 0.7],
] as const;
const COMPANIONS_PLINTH = profile([...plinth(0.72), [0, PLINTH_TOP]]);

function companions(x: number, y: number, z: number): number {
	let nearest = lathe(COMPANIONS_PLINTH, x, y, z);
	for (const [px, pz, size] of COMPANIONS) {
		nearest = min(nearest, pawnAt(COMPANION, (x - px) / size, y / size, (z - pz) / size) * size);
	}
	return nearest;
}

const KING_BODY: Outline = [
	[0.39, PLINTH_TOP],
	[0.27, 0.5],
	[0.185, 0.94],
	[0.165, 1.3],
];
/** A crown of flat sides, each ending in a point, over a band, with a low roof inside it and a jewel on that. */
const CROWN = {
	sides: 8,
	from: 1.64,
	to: 1.86,
	/** How far out a side's middle lies where the crown begins and where its points begin. */
	narrow: 0.26,
	wide: 0.37,
	points: 0.23,
	/** The points are this thick, and the band at their foot stands this far out and is this tall. */
	wall: 0.045,
	band: { out: 0.028, half: 0.04 },
	/** Inside, its floor lies this far under the foot of the points, and a roof rises this far from it. */
	floor: 0.13,
	roof: 0.09,
	jewel: { half: 0.085, tall: 0.8 },
} as const;
const KING = profile([
	...plinth(0.53),
	...swept(KING_BODY),
	...collar(0.31, 1.3, 0.165),
	[0.165, 1.5],
	[0.27, 1.53],
	[0.27, 1.58],
	[CROWN.narrow, CROWN.from],
	[0, CROWN.from],
]);

/** The crown, with one of its sides toward the viewer. */
function crown(x: number, y: number, z: number): number {
	const { sides, from, to, narrow, wide, wall, points, band, floor, roof, jewel } = CROWN;
	// The round is folded into one side of the crown.
	const sector = (2 * PI) / sides;
	const angle = atan2(z, x) - PI / 2;
	const own = angle - round(angle / sector) * sector;
	const out = hypot(x, z);
	const [across, along] = [out * cos(own), out * sin(own)];
	const flare = (wide - narrow) / (to - from);
	const middle = narrow + flare * (y - from);
	const steepness = hypot(1, flare);
	const halfSide = wide * tan(sector / 2);
	const steep = points / halfSide;
	const top = (y - to - points + steep * abs(along)) / hypot(1, steep);
	const cup = max((across - middle) / steepness, top, from - y);
	const hollow = max((across - middle + wall) / steepness, to - floor - y);
	const ring = max((across - middle - band.out) / steepness, abs(y - to + band.half) - band.half);
	// The roof rises from the floor to the jewel.
	const inner = wide - wall;
	const roofSteep = roof / inner;
	const roofed = max(
		(y - to + floor - roof + roofSteep * across) / hypot(1, roofSteep),
		from - y,
		across - inner,
	);
	const up = to - floor + roof + jewel.half * 0.7;
	const stone = (abs(x) + abs(y - up) * jewel.tall + abs(z) - jewel.half) / hypot(1, jewel.tall, 1);
	return min(max(cup, -hollow), ring, roofed, stone);
}

const king = (x: number, y: number, z: number) => min(lathe(KING, x, y, z), crown(x, y, z));

/** What a carved figure stands on: the plinth and a step. */
const STEP_TOP = 0.3;
const STAND = profile([
	...plinth(0.5),
	[0.4, PLINTH_TOP],
	[0.4, STEP_TOP - 0.04],
	[0.36, STEP_TOP],
	[0, STEP_TOP],
]);

/** A figure's head and neck face a little toward the viewer, so that both its eyes' brows are seen. */
const TURN = -0.5;

/** A horse's neck and chest from the side, and its head, which lies over the neck. */
const NECK: Outline = [
	[-0.3, 0.28],
	[-0.41, 0.62],
	[-0.33, 0.86],
	[-0.16, 1.08],
	[-0.18, 1.42],
	[-0.06, 1.7],
	[0.1, 1.72],
	[0.25, 1.56],
	[0.36, 1.26],
	[0.4, 0.9],
	[0.36, 0.28],
];
const HEAD: Outline = [
	[-0.02, 1.72],
	[-0.22, 1.68],
	[-0.34, 1.6],
	[-0.72, 1.36],
	[-0.78, 1.28],
	[-0.78, 1.16],
	[-0.68, 1.08],
	[-0.38, 1.12],
	[-0.2, 1.06],
	[-0.08, 1.2],
	[-0.02, 1.45],
];
const EAR: Outline = [
	[-0.1, 1.68],
	[-0.02, 2.0],
	[0.1, 1.72],
];
/** A mane cut short, standing along the back of the neck in locks. */
const MANE: Outline = [
	[0.0, 1.76],
	[0.13, 1.81],
	[0.2, 1.7],
	[0.32, 1.66],
	[0.33, 1.52],
	[0.45, 1.4],
	[0.41, 1.26],
	[0.52, 1.1],
	[0.45, 0.98],
	[0.52, 0.8],
	[0.44, 0.7],
	[0.46, 0.54],
	[0.34, 0.54],
	[0.36, 0.94],
	[0.3, 1.26],
	[0.18, 1.5],
	[0.04, 1.64],
];
const HORSE_EYE: Outline = [
	[-0.4, 1.53],
	[-0.28, 1.59],
	[-0.26, 1.5],
];
const HORSE_MOUTH: Outline = [
	[-0.8, 1.2],
	[-0.6, 1.2],
	[-0.8, 1.165],
];
const HORSE = {
	neck: { edge: 0.07, slope: 0.9 },
	head: { edge: 0.05, slope: 1.1 },
	ear: { table: 0.04, edge: 0.012, slope: 0.8, aside: 0.1 },
	mane: { half: 0.055, chamfer: 0.03 },
	/** How far in from the middle an eye or the mouth is cut. */
	eyeFrom: 0.1,
	mouthFrom: 0.06,
} as const;

/** A horse's head and arched neck, cut in flats, its mane in short locks. */
function knight(px: number, y: number, pz: number): Hit {
	const stand = lathe(STAND, px, y, pz);
	const [x, z] = turned(px, pz, TURN);
	const neck = planed(toOutline(NECK, x, y), z, { table: 0.305 - 0.115 * y, ...HORSE.neck });
	const head = planed(toOutline(HEAD, x, y), z, { table: 0.227 + 0.17 * x, ...HORSE.head });
	const ears = planed(toOutline(EAR, x, y), abs(z) - HORSE.ear.aside, HORSE.ear);
	const mane = board(toOutline(MANE, x, y), abs(z) - HORSE.mane.half, HORSE.mane.chamfer);
	const eye = max(toOutline(HORSE_EYE, x, y), HORSE.eyeFrom - abs(z));
	const mouth = max(toOutline(HORSE_MOUTH, x, y), HORSE.mouthFrom - abs(z));
	return hollowed(min(stand, neck, head, ears, mane), min(eye, mouth));
}

/** A ship's hull from the side: a keel that rises to a pointed post at either end. */
const HULL: Outline = [
	[-1.04, 1.36],
	[-0.9, 1.22],
	[-0.76, 0.84],
	[-0.4, 0.7],
	[0.4, 0.7],
	[0.74, 0.82],
	[0.88, 1.14],
	[1.0, 1.3],
	[0.94, 0.86],
	[0.84, 0.56],
	[0.56, 0.32],
	[0.3, 0.26],
	[-0.3, 0.26],
	[-0.56, 0.32],
	[-0.86, 0.58],
	[-0.96, 0.9],
];
const SAIL: Outline = [
	[-0.52, 1.7],
	[0.52, 1.7],
	[0.62, 1.32],
	[0.56, 0.94],
	[0.2, 1.0],
	[-0.2, 1.0],
	[-0.56, 0.94],
	[-0.62, 1.32],
];
const PENNANT: Outline = [
	[0.03, 1.98],
	[0.36, 1.91],
	[0.03, 1.84],
];
const SHIP = {
	turn: -0.38,
	/** Half the hull's width at its keel and at its rail, amidships, and the heights of the two. */
	keel: { half: 0.08, up: 0.26 },
	rail: { half: 0.27, up: 0.7 },
	/** The rail rises toward the ends by this much at a hull's half length. */
	sheer: 0.12,
	/** The hull narrows to its ends over this much of its length, to a post this thick. */
	length: 1,
	taper: 0.56,
	post: 0.035,
	/** The inside is cut out down to this height and this far along, leaving a wall this thick. */
	floor: 0.54,
	open: 0.74,
	wall: 0.05,
	/** Its planks lap: each stands this far out over the one below it, and is this tall. */
	plank: { lap: 0.022, tall: 0.15 },
	shields: { each: 0.2, most: 2, radius: 0.095, thick: 0.032 },
	mast: { half: 0.035, from: 0.54, to: 1.92 },
	yard: { up: 1.72, half: 0.62, thick: 0.028 },
	sail: { belly: 0.07, panel: 0.28, half: 0.02, stripe: 0.2, raised: 0.012, before: 0.05 },
} as const;
const SHIP_STAND = profile([...plinth(0.5), [0.3, PLINTH_TOP], [0.18, 0.3], [0, 0.3]]);

/** A longship under sail: flat round shields along its rail, and a striped square sail. */
function ship(x: number, y: number, z: number): number {
	const { keel, rail, length, taper, post, floor, open, wall, plank, shields, mast, yard, sail } =
		SHIP;
	const stand = lathe(SHIP_STAND, x, y, z);
	const [tx, tz] = turned(x, z, SHIP.turn);
	const side = abs(tz);
	const flare = (rail.half - keel.half) / (rail.up - keel.up);
	const lapped = (up: number) => plank.lap * min(0, Math.floor((up - rail.up) / plank.tall) + 1);
	const beamAt = (along: number, up: number) =>
		max(
			post,
			(keel.half + flare * (up - keel.up) + lapped(up)) *
				clamp((length - abs(along)) / taper, 0, 1),
		);
	const steep = hypot(1, flare, rail.half / taper);
	const beam = beamAt(tx, y);
	const shell = max(toOutline(HULL, tx, y), (side - beam) / steep);
	const inside = max((side - beam + wall) / steep, floor - y, abs(tx) - open);
	const hull = max(shell, -inside);
	// Shields hang flat outside the rail, half of each above it.
	const at = clamp(round(tx / shields.each), -shields.most, shields.most) * shields.each;
	const railAt = rail.up + SHIP.sheer * (at / length) ** 2;
	const shield = max(
		hypot(tx - at, y - railAt) - shields.radius,
		abs(side - beamAt(at, railAt) - shields.thick / 2) - shields.thick / 2,
	);
	const pole = box(
		tx,
		y - (mast.from + mast.to) / 2,
		tz,
		mast.half,
		(mast.to - mast.from) / 2,
		mast.half,
	);
	const spar = box(tx, y - yard.up, tz - sail.before, yard.half, yard.thick, yard.thick);
	// The sail bellies toward the viewer in three flat panels, every other stripe of it raised.
	const bellied = sail.belly * min(1, (0.62 - abs(tx)) / sail.panel);
	const stripe = round(tx / sail.stripe) % 2 === 0 ? sail.raised : 0;
	const cloth =
		board(toOutline(SAIL, tx, y), abs(tz - sail.before - bellied) - sail.half - stripe, 0) /
		hypot(1, sail.belly / sail.panel);
	const pennant = board(toOutline(PENNANT, tx, y), abs(tz) - 0.014);
	return min(stand, hull, shield, pole, spar, cloth * 0.9, pennant);
}

export type Solid = (x: number, y: number, z: number) => Hit;
const body = (distance: number): Hit => ({ distance, part: PART.body });
/** A solid with a hollow cut from it, whose wall is told apart. */
const hollowed = (solid: number, hollow: number): Hit =>
	-hollow > solid ? { distance: -hollow, part: PART.hollow } : body(solid);

/** The faces of a dome: those of a ball stretched to three half axes about a middle, one for each way given. */
function domed(middle: Spot, [rx, ry, rz]: Spot, ways: readonly Spot[]): Face[] {
	return ways.map(([wx, wy, wz]) => {
		const length = hypot(wx, wy, wz);
		const [nx, ny, nz] = [wx / length, wy / length, wz / length];
		const reach = hypot(rx * nx, ry * ny, rz * nz);
		return face(
			[nx, ny, nz],
			[middle[0] + nx * reach, middle[1] + ny * reach, middle[2] + nz * reach],
		);
	});
}

/** A skull's eye socket and its nose, from the front. */
const SOCKET: Outline = [
	[0.07, 1.33],
	[0.31, 1.4],
	[0.35, 1.2],
	[0.22, 1.06],
	[0.08, 1.13],
];
const NOSE: Outline = [
	[0, 1.1],
	[0.075, 0.94],
	[0, 0.985],
	[-0.075, 0.94],
];
const SKULL = {
	turn: -0.22,
	/** The head is tipped back, to look up at whoever looks down on it. */
	tip: 0.42,
	tipAbout: 1,
	/** How much larger it stands than it is cut, about a point this high, and how far it is let down. */
	size: 1.14,
	sizeAbout: 1.1,
	down: 0.1,
	post: { radius: 0.16, up: 0.52, half: 0.24 },
	socketFrom: 0.2,
	noseFrom: 0.28,
	teeth: { each: 0.085, half: 0.011, most: 0.19, from: 0.79, to: 0.975, deep: 0.37 },
} as const;
/** The skull's three blocks, each given for its right half: the brain case, the cheeks and the jaw. */
const CRANIUM: readonly Face[] = [
	...domed(
		[0, 1.38, -0.04],
		[0.43, 0.36, 0.47],
		[
			[0, 1, 0],
			[0, 1, 1],
			[1, 1.2, 1],
			[1, 1, 0],
			[1, 1.2, -1],
			[0, 1, -1],
			[0, 0, 1],
			[1, 0, 1],
			[1, -0.15, 0],
			[1, 0, -1],
			[0, 0, -1],
			[0, -1, -1],
		],
	),
	face([0, -1, 0], [0, 1.1, 0]),
];
const CHEEKS: readonly Face[] = [
	face([0, 0, 1], [0, 1, 0.43]),
	face([1, -0.4, 0.3], [0.345, 1.12, 0.3]),
	face([0, -1, 0], [0, 0.9, 0]),
	face([0.25, 1, 0], [0.3, 1.2, 0]),
	face([0, 0, -1], [0, 1, -0.15]),
];
const JAW: readonly Face[] = [
	face([0, -0.1, 1], [0, 0.8, 0.41]),
	face([1, -0.5, 0.2], [0.26, 0.86, 0.3]),
	face([0, -1, 0], [0, 0.66, 0]),
	face([0, 1, 0], [0, 0.868, 0]),
	face([0, 0, -1], [0, 0.8, -0.12]),
	face([0, -1, 1], [0, 0.66, 0.34]),
];

/** A skull cut in flats, its sockets slanted. */
function skull(x: number, y: number, z: number): Hit {
	const { post, teeth } = SKULL;
	const stand = min(
		lathe(STAND, x, y, z),
		max(hypot(x, z) - post.radius, abs(y - post.up) - post.half),
	);
	const { size, sizeAbout, down } = SKULL;
	const [ux, uz] = turned(x, z, SKULL.turn);
	const [tx, tz] = [ux / size, uz / size];
	const ty = (y + down - sizeAbout) / size + sizeAbout - SKULL.tipAbout;
	const hy = SKULL.tipAbout + cos(SKULL.tip) * ty - sin(SKULL.tip) * tz;
	const hz = sin(SKULL.tip) * ty + cos(SKULL.tip) * tz;
	const side = abs(tx);
	const head = min(
		block(CRANIUM, side, hy, hz),
		block(CHEEKS, side, hy, hz),
		block(JAW, side, hy, hz),
	);
	const socket = max(toOutline(SOCKET, side, hy), SKULL.socketFrom - hz);
	const nose = max(toOutline(NOSE, tx, hy), SKULL.noseFrom - hz);
	const between = abs(tx - (round(tx / teeth.each - 0.5) + 0.5) * teeth.each);
	const cut = max(
		between - teeth.half,
		teeth.from - hy,
		hy - teeth.to,
		teeth.deep - hz,
		side - teeth.most,
	);
	const carved = hollowed(head * size, min(socket, nose, cut) * size);
	return stand < carved.distance ? body(stand) : carved;
}

/** A dragon's neck and breast from the side, its head, and its lower jaw, which hangs open. */
const DRAGON_NECK: Outline = [
	[-0.24, 0.28],
	[-0.34, 0.58],
	[-0.1, 0.96],
	[-0.06, 1.28],
	[-0.1, 1.44],
	[0.06, 1.74],
	[0.24, 1.6],
	[0.4, 1.22],
	[0.44, 0.8],
	[0.36, 0.28],
];
const DRAGON_HEAD: Outline = [
	[0.12, 1.76],
	[-0.2, 1.74],
	[-0.38, 1.63],
	[-0.76, 1.52],
	[-0.84, 1.43],
	[-0.78, 1.36],
	[-0.7, 1.38],
	[-0.66, 1.27],
	[-0.62, 1.385],
	[-0.2, 1.4],
	[0.0, 1.36],
	[0.18, 1.5],
];
const DRAGON_JAW: Outline = [
	[0.0, 1.44],
	[-0.66, 1.2],
	[-0.69, 1.13],
	[-0.6, 1.09],
	[-0.06, 1.25],
	[0.06, 1.36],
];
const HORN: Outline = [
	[-0.02, 1.7],
	[0.44, 1.94],
	[0.2, 1.62],
];
/** Spines down the back of its neck, as far as its wings. */
const SPINES: Outline = [
	[0.22, 1.62],
	[0.46, 1.6],
	[0.36, 1.34],
	[0.56, 1.28],
	[0.42, 1.04],
	[0.3, 1.04],
	[0.28, 1.3],
	[0.14, 1.56],
];
/** A wing raised behind its back: from its root over the wrist to the tip, and back along the points of its fingers. */
const WING: Outline = [
	[0.14, 0.72],
	[0.3, 1.16],
	[0.48, 1.6],
	[0.95, 1.82],
	[0.83, 1.5],
	[1.0, 1.33],
	[0.8, 1.1],
	[0.88, 0.9],
	[0.54, 0.84],
	[0.36, 0.52],
];
const DRAGON_EYE: Outline = [
	[-0.36, 1.6],
	[-0.2, 1.64],
	[-0.22, 1.56],
];
const DRAGON = {
	neck: { edge: 0.06, slope: 0.9 },
	head: { edge: 0.04, slope: 1.1 },
	jaw: { edge: 0.03, slope: 1 },
	horn: { table: 0.05, edge: 0.012, slope: 0.7, aside: 0.12 },
	spines: { half: 0.04, chamfer: 0.02 },
	/** A wing stands this far to either side at its root, and leans out by this much for each unit along it. */
	wing: { table: 0.05, edge: 0.014, slope: 0.4, aside: 0.11, lean: 0.07 },
	eyeFrom: 0.1,
} as const;

/** A dragon rearing: jaws open, horns swept back, spines down its neck and its wings raised behind its back. */
function dragon(px: number, y: number, pz: number): Hit {
	const { wing } = DRAGON;
	const stand = lathe(STAND, px, y, pz);
	const [x, z] = turned(px, pz, TURN);
	const neck = planed(toOutline(DRAGON_NECK, x, y), z, { table: 0.29 - 0.11 * y, ...DRAGON.neck });
	const head = planed(toOutline(DRAGON_HEAD, x, y), z, { table: 0.2 + 0.14 * x, ...DRAGON.head });
	const jaw = planed(toOutline(DRAGON_JAW, x, y), z, { table: 0.15 + 0.1 * x, ...DRAGON.jaw });
	const horns = planed(toOutline(HORN, x, y), abs(z) - DRAGON.horn.aside, DRAGON.horn);
	const spines = board(toOutline(SPINES, x, y), abs(z) - DRAGON.spines.half, DRAGON.spines.chamfer);
	const wings =
		planed(toOutline(WING, x, y), abs(z) - wing.aside - wing.lean * max(0, x - 0.14), wing) /
		hypot(1, wing.lean);
	const eye = max(toOutline(DRAGON_EYE, x, y), DRAGON.eyeFrom - abs(z));
	return hollowed(min(stand, neck, head, jaw, horns, spines, wings), eye);
}

/** How much larger a figure stands than it is drawn here, so that it is slim and still seen from afar. */
export const FIGURE_SIZE = 1.08;
const sized =
	(solid: Solid): Solid =>
	(x, y, z) => {
		const hit = solid(x / FIGURE_SIZE, y / FIGURE_SIZE, z / FIGURE_SIZE);
		return { distance: hit.distance * FIGURE_SIZE, part: hit.part };
	};

/** What each piece is as a figure, by its shape's id. */
export const FIGURES: Readonly<Record<string, Solid>> = {
	pawn: sized((x, y, z) => body(pawnAt(PAWN, x, y, z))),
	companions: sized((x, y, z) => body(companions(x, y, z))),
	king: sized((x, y, z) => body(king(x, y, z))),
	knight: sized(knight),
	ship: sized((x, y, z) => body(ship(x, y, z))),
	skull: sized(skull),
	dragon: sized(dragon),
};

export type Flat = (x: number, y: number) => number;

/** A pawn from the front, standing on the origin. */
const pawnFlat = (outline: Outline, x: number, y: number) =>
	min(toOutline(outline, x, y), hypot(x, y - PAWN_HEAD.up) - PAWN_HEAD.radius);

/** Three pawns from the front, the middle one before the others. */
const TROOP = { aside: 0.4, size: 0.82, clear: 0.07 } as const;
const troopFlat: Flat = (x, y) => {
	const beside = (px: number) => pawnFlat(PAWN, (x - px) / TROOP.size, y / TROOP.size) * TROOP.size;
	const middle = pawnFlat(PAWN, x, y);
	return min(middle, max(min(beside(-TROOP.aside), beside(TROOP.aside)), TROOP.clear - middle));
};
/**
 * The figures a token's emblem is drawn from where a flag has no symbol for it: flat, seen from the
 * front, standing on the origin.
 */
export const FLAT: Readonly<Record<string, Flat>> = {
	pawn: (x, y) => pawnFlat(PAWN, x, y),
	companions: troopFlat,
};

export const SHAPES = Object.keys(FIGURES);
