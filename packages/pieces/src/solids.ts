// The pieces as solids: how far a point lies from each one's surface, below zero inside. Figures
// are turned on a lathe, cut from a board in outline, or both, as a chess set's are. Sizes are in
// the pieces' own units; x runs east, y up and z south, toward the viewer.

type Outline = readonly (readonly [number, number])[];
type Spot = readonly [number, number, number];

/** What a point of a piece is made of: the piece's own color, the token's raised figure, or a hollow. */
export const PART = { body: 0, raised: 1, hollow: 2 } as const;
export type Part = (typeof PART)[keyof typeof PART];

export interface Hit {
	distance: number;
	part: Part;
}

const { max, min, abs, hypot, cos, sin } = Math;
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

/** Two solids run together with a fillet this wide where they meet. */
function joined(a: number, b: number, fillet: number): number {
	const share = clamp(0.5 + (0.5 * (b - a)) / fillet, 0, 1);
	return b + (a - b) * share - fillet * share * (1 - share);
}

const ball = (x: number, y: number, z: number, radius: number) => hypot(x, y, z) - radius;

function block(x: number, y: number, z: number, w: number, h: number, d: number, round = 0) {
	const qx = abs(x) - w + round;
	const qy = abs(y) - h + round;
	const qz = abs(z) - d + round;
	return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - round;
}

/** A disc lying flat, its edges rounded. */
function disc(x: number, y: number, z: number, radius: number, halfHeight: number, round: number) {
	const out = hypot(x, z) - radius + round;
	const up = abs(y) - halfHeight + round;
	return min(max(out, up), 0) + hypot(max(out, 0), max(up, 0)) - round;
}

/** An outline cut from a board of a half thickness, its edges rounded over. */
function cut(flat: number, z: number, halfDepth: number, round: number): number {
	const across = flat + round;
	const deep = abs(z) - halfDepth + round;
	return min(max(across, deep), 0) + hypot(max(across, 0), max(deep, 0)) - round;
}

/** A limb: a ball drawn from one point to another, swelling or thinning on the way. `flat` squeezes it from side to side. */
function limb(
	x: number,
	y: number,
	z: number,
	[ax, ay, az]: Spot,
	[bx, by, bz]: Spot,
	from: number,
	to: number,
	flat = 1,
): number {
	const [dx, dy, dz] = [bx - ax, by - ay, (bz - az) / flat];
	const [px, py, pz] = [x - ax, y - ay, (z - az) / flat];
	const along = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
	const away = hypot(px - dx * along, py - dy * along, pz - dz * along);
	return (away - from - (to - from) * along) * min(1, flat);
}

/** An egg about a point, its three half axes given. */
function egg(x: number, y: number, z: number, [cx, cy, cz]: Spot, [rx, ry, rz]: Spot): number {
	const [px, py, pz] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz];
	return (hypot(px, py, pz) - 1) * min(rx, ry, rz);
}

/** An outline with its corners cut twice over, so that a drawn curve needs few points. */
function eased(outline: Outline, rounds = 2): Outline {
	let points = outline;
	for (let round = 0; round < rounds; round++) {
		points = points.flatMap(([ax, ay], i) => {
			const [bx, by] = points[(i + 1) % points.length] ?? [0, 0];
			return [
				[ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25],
				[ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75],
			] as const;
		});
	}
	return points;
}

/** A turn about the upright axis. */
const turned = (x: number, z: number, by: number) =>
	[cos(by) * x + sin(by) * z, -sin(by) * x + cos(by) * z] as const;

/** A lathe's profile, given up one side from the foot to the top: mirrored, so that easing its corners leaves its axis whole. */
function profile(side: Outline): Outline {
	return eased([...side, ...side.toReversed().map(([out, up]) => [-out, up] as const)], 3);
}

const PAWN = profile([
	[0.6, 0],
	[0.66, 0.06],
	[0.62, 0.17],
	[0.5, 0.2],
	[0.5, 0.25],
	[0.54, 0.31],
	[0.42, 0.38],
	[0.26, 0.56],
	[0.18, 0.82],
	[0.17, 0.99],
	[0.3, 1.0],
	[0.32, 1.06],
	[0.3, 1.11],
	[0.15, 1.13],
	[0.12, 1.3],
]);
const PAWN_HEAD = { up: 1.38, radius: 0.31 } as const;
/** What a head or a figure stands on. */
const FOOT = profile([
	[0.58, 0],
	[0.64, 0.06],
	[0.6, 0.17],
	[0.48, 0.2],
	[0.48, 0.25],
	[0.52, 0.31],
	[0.42, 0.37],
	[0.32, 0.44],
]);
const KING = profile([
	[0.62, 0],
	[0.68, 0.06],
	[0.64, 0.18],
	[0.52, 0.21],
	[0.52, 0.26],
	[0.56, 0.33],
	[0.44, 0.4],
	[0.29, 0.62],
	[0.21, 0.95],
	[0.2, 1.13],
	[0.36, 1.15],
	[0.38, 1.21],
	[0.36, 1.27],
	[0.2, 1.29],
	[0.23, 1.42],
	[0.33, 1.6],
	[0.36, 1.68],
	[0.24, 1.7],
]);
/** A knight's head and neck from the side, as a token shows it: two ears, a long face, a cut mane. */
const KNIGHT = eased(
	[
		[-0.36, -0.66],
		[-0.33, -0.44],
		[-0.14, -0.2],
		[-0.02, -0.02],
		[-0.16, 0.0],
		[-0.34, -0.14],
		[-0.5, -0.2],
		[-0.64, -0.1],
		[-0.64, 0.06],
		[-0.44, 0.32],
		[-0.3, 0.54],
		[-0.3, 0.8],
		[-0.16, 0.66],
		[-0.06, 0.86],
		[0.04, 0.64],
		[0.22, 0.58],
		[0.2, 0.46],
		[0.38, 0.4],
		[0.34, 0.28],
		[0.5, 0.16],
		[0.44, 0.04],
		[0.56, -0.12],
		[0.48, -0.24],
		[0.56, -0.44],
		[0.5, -0.66],
	],
	1,
);
/** A dragon's head and neck, its jaws wide, horned, with spines down its back. */
const DRAGON = eased(
	[
		[-0.3, -0.66],
		[-0.28, -0.44],
		[-0.06, -0.22],
		[0.0, -0.08],
		[-0.18, -0.12],
		[-0.46, -0.34],
		[-0.6, -0.34],
		[-0.5, -0.2],
		[-0.2, 0.08],
		[-0.36, 0.1],
		[-0.4, 0.0],
		[-0.48, 0.1],
		[-0.62, 0.08],
		[-0.66, -0.02],
		[-0.74, 0.1],
		[-0.74, 0.24],
		[-0.62, 0.3],
		[-0.42, 0.32],
		[-0.24, 0.46],
		[-0.06, 0.48],
		[0.18, 0.62],
		[0.36, 0.9],
		[0.36, 0.58],
		[0.26, 0.4],
		[0.46, 0.46],
		[0.7, 0.62],
		[0.56, 0.32],
		[0.34, 0.18],
		[0.62, 0.12],
		[0.42, -0.06],
		[0.66, -0.18],
		[0.44, -0.3],
		[0.64, -0.46],
		[0.44, -0.52],
		[0.46, -0.66],
	],
	1,
);
/** A dragon's wing, raised: its leading edge, and the webs hung between its fingers. */
const WING: Outline = [
	[0.0, 0.0],
	[0.16, 0.42],
	[0.4, 0.84],
	[0.86, 1.06],
	[0.8, 0.86],
	[0.92, 0.62],
	[0.72, 0.56],
	[0.74, 0.32],
	[0.52, 0.34],
	[0.46, 0.1],
	[0.26, 0.12],
];

const HULL = eased([
	[-0.98, 1.2],
	[-0.93, 0.92],
	[-0.8, 0.66],
	[-0.58, 0.48],
	[-0.3, 0.4],
	[0.3, 0.4],
	[0.58, 0.48],
	[0.78, 0.66],
	[0.9, 0.96],
	[0.93, 1.3],
	[0.8, 1.26],
	[0.7, 0.98],
	[0.5, 0.82],
	[0.2, 0.76],
	[-0.2, 0.76],
	[-0.5, 0.82],
	[-0.72, 0.96],
	[-0.86, 1.16],
]);
const SAIL: Outline = [
	[-0.5, 0.98],
	[-0.53, 1.2],
	[-0.5, 1.42],
	[-0.42, 1.66],
	[0.42, 1.66],
	[0.5, 1.42],
	[0.53, 1.2],
	[0.5, 0.98],
	[0.25, 1.04],
	[0, 1.06],
	[-0.25, 1.04],
];
/** What a ship stands on: a smaller foot than a figure's, so that its hull is what is seen. */
const STAND = profile([
	[0.52, 0],
	[0.58, 0.05],
	[0.52, 0.15],
	[0.32, 0.2],
	[0.18, 0.3],
	[0.18, 0.4],
	[0.3, 0.5],
]);

const pawnAt = (x: number, y: number, z: number) =>
	joined(lathe(PAWN, x, y, z), ball(x, y - PAWN_HEAD.up, z, PAWN_HEAD.radius), 0.03);

const lathe = (outline: Outline, x: number, y: number, z: number) =>
	toOutline(outline, hypot(x, z), y);

/** Pawns on one foot: where each stands, and how large. */
const COMPANIONS = [
	[0, -0.3, 0.86],
	[-0.38, 0.2, 0.7],
	[0.38, 0.2, 0.7],
] as const;

type Solid = (x: number, y: number, z: number) => Hit;
const body = (distance: number): Hit => ({ distance, part: PART.body });
/** A solid with a hollow cut from it, whose wall is told apart. */
const hollowed = (solid: number, hollow: number): Hit =>
	-hollow > solid ? { distance: -hollow, part: PART.hollow } : body(solid);

function companions(x: number, y: number, z: number): number {
	let nearest = disc(x, y - 0.09, z, 0.78, 0.09, 0.04);
	for (const [px, pz, size] of COMPANIONS) {
		const own = pawnAt((x - px) / size, (y - 0.12) / size, (z - pz) / size) * size;
		nearest = min(nearest, own);
	}
	return nearest;
}

const CROWN_POINTS = 8;
function king(x: number, y: number, z: number): number {
	const turnedBody = lathe(KING, x, y, z);
	// Points round the rim, each a bead on a stem, by folding the round into a slice with one in it.
	const turnBy = (2 * Math.PI) / CROWN_POINTS;
	const angle = Math.atan2(z, x);
	const own = angle - Math.round(angle / turnBy) * turnBy;
	const out = hypot(x, z);
	const [px, pz] = [out * cos(own), out * sin(own)];
	const point = limb(px, y, pz, [0.31, 1.52, 0], [0.4, 1.79, 0], 0.125, 0.05);
	const bead = ball(px - 0.41, y - 1.83, pz, 0.062);
	const dome = egg(x, y, z, [0, 1.68, 0], [0.28, 0.22, 0.28]);
	const orb = ball(x, y - 1.93, z, 0.075);
	const upright = limb(x, y, z, [0, 1.96, 0], [0, 2.22, 0], 0.046, 0.066, 0.9);
	const arm = limb(abs(x), y, z, [0, 2.11, 0], [0.12, 2.11, 0], 0.044, 0.062, 0.9);
	const coronet = joined(joined(turnedBody, point, 0.05), dome, 0.02);
	return min(joined(coronet, bead, 0.02), joined(orb, min(upright, arm), 0.02));
}

function skull(x: number, y: number, z: number): Hit {
	const foot = lathe(FOOT, x, y, z);
	const neck = max(hypot(x, z) - 0.21, abs(y - 0.55) - 0.3);
	const [tx, tz] = turned(x, z, -0.22);
	// The head is tipped back, to look up at whoever looks down on it.
	const ty = y - 1;
	const hy = 1 + cos(0.42) * ty - sin(0.42) * tz;
	const hz = sin(0.42) * ty + cos(0.42) * tz;
	const side = abs(tx);
	const cranium = egg(tx, hy, hz, [0, 1.32, -0.06], [0.49, 0.45, 0.52]);
	const brow = limb(side, hy, hz, [0, 1.27, 0.4], [0.3, 1.31, 0.3], 0.08, 0.07);
	const cheek = limb(side, hy, hz, [0.2, 1.0, 0.36], [0.4, 1.1, 0.08], 0.1, 0.07);
	const upper = egg(tx, hy, hz, [0, 0.95, 0.2], [0.27, 0.2, 0.26]);
	const jaw = joined(
		egg(tx, hy, hz, [0, 0.72, 0.22], [0.25, 0.13, 0.22]),
		limb(side, hy, hz, [0.2, 0.74, 0.16], [0.3, 1.02, -0.02], 0.07, 0.06),
		0.06,
	);
	const face = joined(joined(cranium, brow, 0.07), joined(cheek, upper, 0.08), 0.08);
	const head = joined(face, jaw, 0.03);
	// Eyes that slant down toward the nose, a nose, and a gap between the teeth.
	const eyes = egg(side, hy + (side - 0.19) * -0.35, hz, [0.19, 1.13, 0.42], [0.125, 0.115, 0.2]);
	const nose = egg(side, hy + side * 1.1, hz, [0.03, 1.0, 0.46], [0.045, 0.085, 0.14]);
	const bite = max(abs(hy - 0.815) - 0.014, side - 0.21, 0.24 - hz);
	const teeth = max(
		abs(((((tx + 0.04) % 0.08) + 0.08) % 0.08) - 0.04) - 0.009,
		abs(hy - 0.82) - 0.1,
		0.33 - hz,
		side - 0.17,
	);
	const carved = hollowed(head, min(eyes, nose, bite, teeth));
	const stand = min(foot, neck);
	return stand < carved.distance ? body(stand) : carved;
}

function ship(x: number, y: number, z: number): number {
	const foot = lathe(STAND, x, y, z);
	const [tx, tz] = turned(x, z, -0.38);
	// A hull is widest amidships, narrows to its ends, and flares toward its rail.
	const halfBeam =
		0.34 * (1 - (tx / 1.12) ** 2) * (0.62 + 0.38 * clamp((y - 0.4) / 0.4, 0, 1)) + 0.03;
	const hull = cut(toOutline(HULL, tx, y), tz, halfBeam, 0.05);
	const deck = max(block(tx, y - 0.86, tz, 0.62, 0.16, halfBeam - 0.09), -(y - 0.7));
	const mast = max(hypot(tx, tz) - 0.035, abs(y - 1.3) - 0.62);
	// The sail bellies forward, toward the viewer.
	const belly = 0.26 * max(0, 1 - (tx / 0.56) ** 2) * max(0, 1 - ((y - 1.28) / 0.46) ** 2);
	// Seams run down the sail and strakes along the hull, and shields hang at the rail.
	const seam = 0.014 * (1 - clamp(abs(((((tx + 0.1) % 0.2) + 0.2) % 0.2) - 0.1) / 0.022, 0, 1));
	const sail = (cut(toOutline(SAIL, tx, y), tz - 0.05 - belly, 0.035, 0.03) + seam) * 0.7;
	const strake = 0.012 * (1 - clamp(abs((((y % 0.11) + 0.11) % 0.11) - 0.055) / 0.016, 0, 1));
	const shieldAt = Math.round(clamp(tx, -0.42, 0.42) / 0.21) * 0.21;
	const rail = 0.8 + 0.12 * (shieldAt / 0.5) ** 2;
	const beamThere = 0.34 * (1 - (shieldAt / 1.12) ** 2) + 0.03;
	const shield = egg(
		tx - shieldAt,
		y - rail,
		abs(tz) - beamThere,
		[0, 0, 0],
		[0.092, 0.092, 0.045],
	);
	const yard = max(hypot(y - 1.67, tz - 0.04) - 0.035, abs(tx) - 0.5);
	const pennant = max(
		abs(y - 1.86) - 0.08 * (1 - clamp(tx / 0.4, 0, 1)),
		abs(tx - 0.2) - 0.2,
		abs(tz) - 0.02,
	);
	return min(foot, max(hull + strake, -deck) * 0.85, shield * 0.8, mast, sail, yard, pennant);
}

/** A figure's head and neck face a little toward the viewer, so that both its eyes' brows are seen. */
const TURN = -0.5;
/** How much larger the horse stands than it is modelled, and how many locks its mane has. */
const HORSE = 1.12;
const MANE_LOCKS = 6;

/** A horse's head and arched neck, its mane cut in locks down the back. */
function knight(px: number, py: number, pz: number): Hit {
	const foot = lathe(FOOT, px, py, pz);
	const [ux, uz] = turned(px, pz, TURN);
	// Modelled a size smaller than it stands on its foot.
	const [x, y, z] = [ux / HORSE - 0.03, (py - 0.34) / HORSE + 0.34, uz / HORSE];
	const side = abs(z);
	const lower = limb(x, y, z, [0.1, 0.4, 0], [0.2, 0.86, 0], 0.33, 0.27, 0.8);
	const upper = limb(x, y, z, [0.2, 0.86, 0], [0.06, 1.38, 0], 0.27, 0.2, 0.78);
	const chest = egg(x, y, z, [-0.07, 0.6, 0], [0.23, 0.32, 0.22]);
	const neck = joined(joined(lower, upper, 0.1), chest, 0.14);
	const skullBone = limb(x, y, z, [0.0, 1.42, 0], [-0.46, 1.13, 0], 0.2, 0.11, 0.8);
	const cheek = egg(x, y, side, [-0.05, 1.27, 0.09], [0.19, 0.2, 0.11]);
	const muzzle = egg(x, y, z, [-0.54, 1.075, 0], [0.13, 0.125, 0.115]);
	const jaw = limb(x, y, z, [-0.08, 1.18, 0], [-0.46, 0.985, 0], 0.12, 0.068, 0.8);
	const brow = egg(x, y, side, [-0.16, 1.445, 0.125], [0.1, 0.045, 0.05]);
	const bone = joined(joined(skullBone, muzzle, 0.06), joined(cheek, jaw, 0.05), 0.04);
	const head = joined(bone, brow, 0.03);
	const ear = limb(x, y, side, [0.07, 1.54, 0.1], [0.04, 1.82, 0.125], 0.09, 0.022);
	// Locks lie one over the next from between the ears to the withers, each curling back at its end.
	let mane = limb(x, y, z, [0.0, 1.66, 0], [-0.2, 1.56, 0], 0.075, 0.03, 0.8);
	for (let lock = 0; lock < MANE_LOCKS; lock++) {
		const down = lock / (MANE_LOCKS - 1);
		const cx = 0.2 + 0.3 * Math.sqrt(down) - 0.04 * down * down;
		const cy = 1.63 - 0.94 * down;
		const root = limb(
			x,
			y,
			z,
			[cx - 0.12, cy + 0.03, 0],
			[cx + 0.04, cy - 0.03, 0],
			0.1,
			0.085,
			0.8,
		);
		const curl = limb(
			x,
			y,
			z,
			[cx + 0.04, cy - 0.03, 0],
			[cx + 0.1, cy - 0.15, 0],
			0.085,
			0.022,
			0.8,
		);
		mane = min(mane, root, curl);
	}
	const horse = joined(joined(neck, head, 0.09), min(ear, mane), 0.02);
	const eye = egg(x, y, side, [-0.2, 1.375, 0.165], [0.05, 0.038, 0.045]);
	const nostril = egg(x, y, side, [-0.62, 1.11, 0.085], [0.036, 0.028, 0.032]);
	const mouth = limb(x, y, 0, [-0.72, 0.99, 0], [-0.4, 1.055, 0], 0.017, 0.01);
	const whole = joined(horse * HORSE, foot, 0.05);
	return hollowed(whole, min(eye, nostril, mouth) * HORSE);
}

/** A dragon rearing: horns swept back, jaws open, a crest of spines and its wings raised behind it. */
function dragon(x: number, y: number, z: number): Hit {
	const foot = lathe(FOOT, x, y, z);
	const [tx, tz] = turned(x, z, TURN);
	const side = abs(tz);
	const lower = limb(tx, y, tz, [0.04, 0.36, 0], [0.22, 0.86, 0], 0.32, 0.2, 0.88);
	const upper = limb(tx, y, tz, [0.22, 0.86, 0], [0.04, 1.38, 0], 0.2, 0.15, 0.88);
	const smoothNeck = joined(lower, upper, 0.16);
	// Plates cross its throat, from the jaw to the breast.
	const plates = 0.012 * clamp((0.12 - tx) / 0.1, 0, 1) * abs(sin(y * 21));
	const neck = smoothNeck + plates;
	const head = joined(
		egg(tx, y, tz, [-0.06, 1.42, 0], [0.24, 0.16, 0.17]),
		limb(tx, y, tz, [-0.16, 1.4, 0], [-0.62, 1.32, 0], 0.13, 0.075, 0.95),
		0.08,
	);
	const snout = egg(tx, y, tz, [-0.64, 1.36, 0], [0.09, 0.075, 0.095]);
	const jaw = limb(tx, y, tz, [-0.08, 1.28, 0], [-0.54, 1.06, 0], 0.095, 0.045, 1);
	const brow = limb(tx, y, side, [-0.28, 1.5, 0.12], [0.02, 1.58, 0.13], 0.035, 0.05);
	const horn = min(
		limb(tx, y, side, [0.04, 1.54, 0.11], [0.32, 1.76, 0.17], 0.065, 0.045),
		limb(tx, y, side, [0.32, 1.76, 0.17], [0.52, 2.02, 0.16], 0.045, 0.008),
	);
	const frill = limb(tx, y, side, [0.06, 1.36, 0.13], [0.32, 1.42, 0.27], 0.055, 0.01);
	let spines = Number.POSITIVE_INFINITY;
	for (let spine = 0; spine < 5; spine++) {
		const down = spine / 4;
		const cx = 0.16 + 0.28 * Math.sqrt(down);
		const cy = 1.42 - 0.72 * down;
		spines = min(spines, limb(tx, y, tz, [cx, cy, 0], [cx + 0.2, cy + 0.07, 0], 0.075, 0.008, 0.6));
	}
	const fang = limb(tx, y, side, [-0.55, 1.29, 0.05], [-0.56, 1.19, 0.05], 0.026, 0.004);
	const beast = joined(
		joined(neck, joined(joined(head, snout, 0.05), brow, 0.03), 0.09),
		min(jaw, horn, frill, spines, fang),
		0.03,
	);
	// The wings stand up behind, one to each side, their webs thin between the fingers.
	const wx = abs(x + 0.02) - 0.1;
	const wz = z + 0.2 + abs(x) * 0.16;
	const web = toOutline(WING, wx, y - 0.62);
	const fingers = min(
		limb(wx, y - 0.62, wz, [0, 0, 0], [0.4, 0.84, 0], 0.055, 0.045),
		limb(wx, y - 0.62, wz, [0.4, 0.84, 0], [0.86, 1.06, 0], 0.045, 0.012),
		limb(wx, y - 0.62, wz, [0.4, 0.84, 0], [0.92, 0.62, 0], 0.035, 0.01),
		limb(wx, y - 0.62, wz, [0.4, 0.84, 0], [0.74, 0.32, 0], 0.035, 0.01),
		limb(wx, y - 0.62, wz, [0.4, 0.84, 0], [0.46, 0.1, 0], 0.035, 0.01),
	);
	const wings = joined(cut(web, wz, 0.022, 0.012), fingers, 0.02);
	const eye = egg(tx, y, side, [-0.24, 1.43, 0.145], [0.055, 0.03, 0.05]);
	const nostril = ball(tx + 0.68, y - 1.405, side - 0.05, 0.022);
	return hollowed(min(joined(beast, foot, 0.06), wings * 0.8), min(eye, nostril));
}

/** A pawn that stands alone is as tall as it looks right beside a king. */
const LONE = 0.98;

/** What each piece is as a figure, by its shape's id. */
export const FIGURES: Readonly<Record<string, Solid>> = {
	pawn: (x, y, z) => body(pawnAt(x / LONE, y / LONE, z / LONE) * LONE),
	companions: (x, y, z) => body(companions(x, y, z)),
	king: (x, y, z) => body(king(x, y, z)),
	knight,
	ship: (x, y, z) => body(ship(x, y, z)),
	skull,
	dragon,
};

/** Each piece's figure as a token shows it: flat, seen from above, its middle at the origin. */
const CREST: Readonly<Record<string, (x: number, y: number) => number>> = {
	pawn: (x, y) => {
		const head = hypot(x, y - 0.34) - 0.25;
		const collar = block(x, y - 0.06, 0, 0.25, 0.055, 1, 0.05);
		const stem = max(
			abs(x) - 0.12 - 0.22 * clamp((-0.02 - y) / 0.4, 0, 1) ** 2,
			y - 0.05,
			-0.42 - y,
		);
		return min(head, collar, stem, block(x, y + 0.5, 0, 0.42, 0.1, 1, 0.05));
	},
	companions: (x, y) => {
		// Three heads and shoulders, the middle one before the others, all ending on one line.
		const one = (px: number, size: number) => {
			const ox = (x - px) / size;
			const oy = (y + 0.46) / size;
			const shoulders = max(hypot(ox, oy * 0.92) - 0.46, -oy);
			return min(hypot(ox, oy - 0.74) - 0.27, shoulders) * size;
		};
		const middle = one(0, 1);
		return min(middle, max(min(one(-0.52, 0.7), one(0.52, 0.7)), 0.07 - middle));
	},
	king: (x, y) => {
		const crown: Outline = [
			[-0.46, -0.42],
			[-0.6, 0.3],
			[-0.27, 0.02],
			[0, 0.52],
			[0.27, 0.02],
			[0.6, 0.3],
			[0.46, -0.42],
		];
		const tips = min(hypot(abs(x) - 0.6, y - 0.34) - 0.09, hypot(x, y - 0.56) - 0.1);
		return min(toOutline(crown, x, y), tips);
	},
	knight: (x, y) => toOutline(KNIGHT, x / 0.8 - 0.05, y / 0.8 + 0.08) * 0.8,
	ship: (x, y) => {
		const by = y + 1.02;
		return min(
			toOutline(HULL, x, by - 0.02),
			toOutline(SAIL, x, by) + 0.02,
			max(abs(x) - 0.035, abs(by - 1.2) - 0.55),
		);
	},
	skull: (x, y) => {
		const cranium = hypot(x, (y - 0.16) * 1.06) - 0.5;
		const jaw = max(abs(x) - 0.27, abs(y + 0.42) - 0.24);
		const eyes = hypot(abs(x) - 0.2, y - 0.08) - 0.145;
		return max(min(cranium, jaw), -eyes, -(hypot(x, y + 0.18) - 0.065));
	},
	dragon: (x, y) => toOutline(DRAGON, x / 0.8, y / 0.8 + 0.1) * 0.8,
};

const TOKEN = {
	radius: 0.94,
	halfHeight: 0.17,
	round: 0.06,
	/** A groove runs round the token's face. */
	grooveRadius: 0.82,
	grooveHalf: 0.02,
	/** How large the figure is on it, and how far it stands out. */
	crest: 0.79,
	crestHalf: 0.07,
} as const;

/** A piece as a token: a thick disc with its figure raised on it. */
export function token(shape: string): Solid {
	const crest = CREST[shape];
	if (!crest) throw new Error(`No token of a ${shape}`);
	return (x, y, z) => {
		const top = TOKEN.halfHeight * 2;
		const plate = disc(x, y - TOKEN.halfHeight, z, TOKEN.radius, TOKEN.halfHeight, TOKEN.round);
		const groove = max(abs(hypot(x, z) - TOKEN.grooveRadius) - TOKEN.grooveHalf, top - 0.035 - y);
		const face = max(plate, -groove);
		const flat = crest(x / TOKEN.crest, -z / TOKEN.crest) * TOKEN.crest;
		const raised = cut(flat, y - top, TOKEN.crestHalf, 0.018);
		return raised < face ? { distance: raised, part: PART.raised } : body(face);
	};
}

export const SHAPES = Object.keys(FIGURES);
