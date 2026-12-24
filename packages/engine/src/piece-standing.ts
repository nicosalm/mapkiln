// Where the pieces stand on the page (PLAN D161). Pieces that would cover each other stand apart, each
// moved no farther than it must be, with its name under it. Only the drawing moves: a piece's own
// place is the document's. Everything here is on the page, in world meters, the ground's height
// already in it.
import type { Bounds, PieceItem } from '@map/scene';

type Look = PieceItem['look'];

/**
 * How far apart the feet of two pieces are at the least, across the page and down it, as shares of
 * a picture's side. A figure stands tall, so one behind another needs the more room to be known by
 * its head.
 */
const APART: Record<Look, { across: number; down: number }> = {
	carved: { across: 0.38, down: 0.45 },
	token: { across: 0.62, down: 0.5 },
};

/** A piece stands aside for its name by no more than this, and two names have this between them, as shares of a side. */
const NAME_ASIDE = 0.15;
const NAME_GAP = 0.03;
const NAME_ROUNDS = 8;

/** Pieces nearer than this, as a share of `APART`, stand on one spot: each sets out its own way from it. */
const ONE_SPOT = 0.04;
/** The ways they set out, east and south: the first two side by side, the rest round them. */
const WAYS = [
	[1, 0],
	[-1, 0],
	[0.5, 0.87],
	[-0.5, -0.87],
	[0.5, -0.87],
	[-0.5, 0.87],
] as const;
/** A crowd is eased apart in this many rounds at the most, and is done once no two are closer than this share. */
const ROUNDS = 40;
const CLEAR = 0.995;

/** A piece's foot on the page, moved as those round it need. */
export interface Foot {
	id: string;
	x: number;
	y: number;
}

const byId = (a: Foot, b: Foot) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const fromWest = (a: Foot, b: Foot) => a.x - b.x || byId(a, b);

/** Calls `use` with each two feet that are too close across the page to be clear of each other. */
function eachClose(feet: Foot[], across: number, use: (a: Foot, b: Foot) => void): void {
	feet.sort(fromWest);
	for (let i = 0; i < feet.length; i++) {
		const a = feet[i] as Foot;
		for (let j = i + 1; j < feet.length; j++) {
			const b = feet[j] as Foot;
			if (b.x - a.x >= across) break;
			use(a, b);
		}
	}
}

/** Eases apart the feet that are too close, each two by as much as they lack, half to each. */
function ease(feet: Foot[], { across, down }: { across: number; down: number }): void {
	const onSpot = new Map<Foot, number>();
	eachClose(feet, across, (a, b) => {
		if (Math.abs(b.x - a.x) > ONE_SPOT * across || Math.abs(b.y - a.y) > ONE_SPOT * down) return;
		onSpot.set(b, (onSpot.get(b) ?? 0) + 1);
	});
	for (const [foot, before] of onSpot) {
		const [east, south] = WAYS[(before - 1) % WAYS.length] ?? WAYS[0];
		const far = ONE_SPOT * Math.ceil(before / WAYS.length);
		foot.x += east * far * across;
		foot.y += south * far * down;
	}
	for (let round = 0; round < ROUNDS; round++) {
		let moved = false;
		eachClose(feet, across, (a, b) => {
			const east = (b.x - a.x) / across;
			const south = (b.y - a.y) / down;
			const away = Math.sqrt(east * east + south * south);
			if (away >= CLEAR) return;
			moved = true;
			const lacks = (1 - away) / 2;
			const [towardEast, towardSouth] = away > 0 ? [east / away, south / away] : [1, 0];
			a.x -= towardEast * lacks * across;
			a.y -= towardSouth * lacks * down;
			b.x += towardEast * lacks * across;
			b.y += towardSouth * lacks * down;
		});
		if (!moved) return;
	}
}

/** What a name covers of the page about its piece's foot. */
export type NameBox = Bounds;

/**
 * Eases apart, across the page, pieces whose names would run into each other side by side: enough
 * for two that nearly clear each other to read as two, and never far, so that where a piece was put
 * is still where it stands. Names that need more room than that lie over each other.
 */
function easeNames(feet: Foot[], names: ReadonlyMap<string, NameBox>, sideM: number): void {
	const mostM = NAME_ASIDE * sideM;
	const gapM = NAME_GAP * sideM;
	const from = new Map(feet.map(({ id, x }) => [id, x]));
	const moveTo = (foot: Foot, x: number) => {
		const put = from.get(foot.id) ?? x;
		foot.x = Math.min(put + mostM, Math.max(put - mostM, x));
	};
	const widest = [...names.values()].reduce((most, { maxX }) => Math.max(most, 2 * maxX), 0);
	for (let round = 0; round < NAME_ROUNDS; round++) {
		eachClose(feet, widest + gapM, (a, b) => {
			const [left, right] = [names.get(a.id), names.get(b.id)];
			if (!left || !right) return;
			const [top, bottom] = [b.y + right.minY, b.y + right.maxY];
			if (a.y + left.minY >= bottom || a.y + left.maxY <= top) return;
			const lacks = a.x + left.maxX + gapM - (b.x + right.minX);
			if (lacks <= 0) return;
			moveTo(a, a.x - lacks / 2);
			moveTo(b, b.x + lacks / 2);
		});
	}
}

/** The feet of pieces of one look and size, eased apart where they, or their names, would cover each other. */
export function standApart(
	places: readonly { id: string; x: number; y: number; name?: NameBox }[],
	look: Look,
	sideM: number,
): Foot[] {
	const { across, down } = APART[look];
	const room = { across: across * sideM, down: down * sideM };
	const feet = places.map(({ id, x, y }): Foot => ({ id, x, y }));
	ease(feet, room);
	const names = new Map(places.flatMap(({ id, name }) => (name ? [[id, name] as const] : [])));
	if (names.size > 1) {
		easeNames(feet, names, sideM);
		ease(feet, room);
	}
	return feet;
}
