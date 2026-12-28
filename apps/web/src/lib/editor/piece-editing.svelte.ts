// Pieces in the editor (PLAN D161): which one the pointer is over, putting one down, and picking one
// up and carrying it, by this person or by another in the world. What the map draws of a piece is
// the scene's; what is drawn elsewhere for now, in a hand or where the document already has it and
// the map does not yet, is said here.
import { movePiece, type PieceRead, placePiece, type Session } from '@map/doc';
import { PIECE, type PieceLook, type Polity, pieceDrawnAs } from '@map/engine';
import type { ContentPack, PieceClass, StylePack } from '@map/packs';
import { CAMERA, COUNTER, COUNTER_MIDDLE, PICTURE } from '@map/pieces';
import type { HeldPiece } from '@map/render-pixi';
import { PIECE_BODY, type PieceItem, pieceFoot, type Ring, type Scene } from '@map/scene';
import type { RoomConnection } from '../sync/room-connection.svelte';
import { durationMs } from '../theme/duration';
import { METERS_PER_MM } from './config';
import type { Point } from './view';

/** What of the editor the pieces read and act through. */
export interface PieceHost {
	readonly session: Session;
	readonly room: RoomConnection | undefined;
	readonly canEdit: boolean;
	readonly content: ContentPack;
	readonly style: StylePack;
	readonly look: PieceLook;
	readonly pieces: readonly PieceRead[];
	readonly scene: Scene | undefined;
	readonly pixelsPerMeter: number;
	/** The piece that waits for its name, drawn where it will stand. */
	readonly waiting: WaitingPiece | undefined;
	/** The polity a new piece is put down for: the one selected, or the one the selected piece belongs to. */
	readonly allegiance: Polity | undefined;
	/** The polity a piece of this id belongs to. */
	allegianceOf(id: string): Polity | undefined;
	isInside(ground: Point): boolean;
	/** A point of the ground as the document keeps one. */
	onGrid(ground: Point): Point;
	pageOf(ground: Point): Point;
	groundPoint(page: Point): Point;
}

/** A piece that waits for its name where it was put: nothing of it is in the world until it has one. */
export interface WaitingPiece {
	entityId: string;
	classId: string;
	/** Where it stands, on the ground. */
	at: Point;
	allegiance?: Polity;
}

/** The ring round a figure's foot that shows it selected or pointed at: its half axes, as shares of its picture's side. */
const FIGURE_RING = { across: 0.225, down: 0.125 } as const;
/** The line round a token that shows the same stands this far clear of its counter, in the counter's pixels. */
const TOKEN_RING_CLEAR_PX = 1.5;
/** From the tops of a name's capitals to their middle, about. */
const HALF_CAPITAL_MM = 1;
/** What a pointer meets of a piece is at least this wide and this tall, however small it is drawn. */
const PIECE_HIT_MIN_PX = 24;
const RING_SIDES = 48;
const FULL_TURN = Math.PI * 2;
/** How strongly a piece about to be put down is drawn. */
const GHOST_ALPHA = 0.72;
/** The ghost's id, and that of a piece that waits for its name: no document's. */
const GHOST_ID = `${PIECE}/ghost`;

function ringOf(at: (turn: number) => Point): Ring {
	const ring = new Float64Array(RING_SIDES * 2);
	for (let i = 0; i < RING_SIDES; i++) {
		const { x, y } = at((i / RING_SIDES) * FULL_TURN);
		ring[i * 2] = x;
		ring[i * 2 + 1] = y;
	}
	return ring;
}

/** A ring on the ground round a figure's foot, for a picture `side` across. */
function footRing(foot: Point, side: number): Ring {
	const { across, down } = FIGURE_RING;
	return ringOf((turn) => ({
		x: foot.x + Math.cos(turn) * across * side,
		y: foot.y + Math.sin(turn) * down * side,
	}));
}

/** A line round a token's counter and the foot under it: a round whose lower half lies lower by the foot. */
function counterRing(foot: Point, side: number): Ring {
	const pixel = side / PICTURE.gridPx;
	const radius = (COUNTER.acrossPx / 2 + COUNTER.linePx + TOKEN_RING_CLEAR_PX) * pixel;
	const middle = {
		x: foot.x + (COUNTER_MIDDLE.column + 0.5) * pixel - PICTURE.footX * side,
		y: foot.y + (COUNTER_MIDDLE.row + 0.5) * pixel - CAMERA.token.footY * side,
	};
	return ringOf((turn) => ({
		x: middle.x + Math.cos(turn) * radius,
		y: middle.y + Math.sin(turn) * radius + (Math.sin(turn) > 0 ? COUNTER.footPx * pixel : 0),
	}));
}

/** Each the same object every time, so that nothing held is no change to anything that reads it. */
const HELD_NOWHERE: ReadonlyMap<string, Point> = new Map();
const NOTHING_HELD: readonly HeldPiece[] = [];

export class PieceEditing {
	/** Whether the selected piece's menu of classes is open. */
	choosingClass = $state(false);
	/** The class the tool puts down, until another is chosen: the pack's first. */
	#classId = $state<string>();
	/** Where the tool would put one down now, on the page. */
	#ghost = $state.raw<Point>();
	/** The piece in this person's hand, and where its foot is on the page. */
	#carried = $state.raw<{ id: string; page: Point }>();
	/** How far each piece is off the ground, for those on the way up, in hand or on the way down. */
	#lifts = $state.raw<ReadonlyMap<string, number>>(new Map());
	#frame: number | undefined;
	readonly #host: PieceHost;

	constructor(host: PieceHost) {
		this.#host = host;
	}

	get cls(): PieceClass | undefined {
		const { classes } = this.#host.content.pieces;
		return classes.find(({ id }) => id === this.#classId) ?? classes[0];
	}

	choose(index: number): void {
		const chosen = this.#host.content.pieces.classes[index];
		if (chosen) this.#classId = chosen.id;
	}

	/** The id of the piece in this person's hand. */
	get carriedId(): string | undefined {
		return this.#carried?.id;
	}

	/** Whether the tool shows where it would put a piece down. */
	get aiming(): boolean {
		return this.#ghost !== undefined;
	}

	/** Each piece the map draws, by the entity it is named by. */
	readonly #drawn = $derived.by(
		() => new Map(this.#host.scene?.pieces?.map((item) => [item.provenance[0] ?? '', item])),
	);

	/** What others hold, and where, by what is held. */
	readonly #elsewhere = $derived.by(() => {
		const held = new Map<string, Point>();
		for (const { holding } of this.#host.room?.others.values() ?? []) {
			if (holding) held.set(holding.id, { x: holding.x, y: holding.y });
		}
		return held.size > 0 ? held : HELD_NOWHERE;
	});

	/** The pieces that are in a hand now: what is lifted, or on its way up. */
	readonly inHand: ReadonlySet<string> = $derived.by(() => {
		const known = new Set(this.#host.pieces.map(({ id }) => id));
		const ids = [this.#carried?.id, ...this.#elsewhere.keys()];
		return new Set(ids.filter((id) => id !== undefined && known.has(id)) as string[]);
	});

	/** Whether a piece is away from where the map has it: in a hand, or put where the map has yet to draw it. */
	#isAway({ id, x, y }: Pick<PieceRead, 'id' | 'x' | 'y'>): boolean {
		const item = this.#drawn.get(id);
		return !item || item.x !== x || item.y !== y || this.inHand.has(id);
	}

	/** Where a piece's foot is on the page now: in a hand, where it stands, or where the document has it. */
	#footOf({ id, x, y }: PieceRead): Point {
		if (this.#carried?.id === id) return this.#carried.page;
		const elsewhere = this.#elsewhere.get(id);
		if (elsewhere) return this.#host.pageOf(elsewhere);
		const item = this.#drawn.get(id);
		const { scene } = this.#host;
		return item && scene && !this.#isAway({ id, x, y })
			? pieceFoot(item, scene.terrain.liftPerM)
			: this.#host.pageOf({ x, y });
	}

	/** One as it is drawn before the map draws it. */
	#like(
		piece: Pick<PieceRead, 'classId' | 'tone'>,
		id: string,
		color?: number,
	): PieceItem | undefined {
		const { content, style, look } = this.#host;
		const drawnAs = pieceDrawnAs(
			{ ...piece, ...(color === undefined ? {} : { color }) },
			{ classes: content.pieces.classes, style, look, metersPerMm: METERS_PER_MM },
		);
		return (
			drawnAs && {
				id,
				provenance: [],
				key: '',
				x: 0,
				y: 0,
				heightM: 0,
				aside: { x: 0, y: 0 },
				...drawnAs,
			}
		);
	}

	/** What is drawn apart from the scene: pieces in hand, ones the map has yet to catch up with, and the tool's ghost. */
	readonly held: readonly HeldPiece[] = $derived.by(() => {
		const held: HeldPiece[] = [];
		for (const piece of this.#host.pieces) {
			const { id } = piece;
			const item = this.#drawn.get(id);
			const lift = this.#lifts.get(id) ?? 0;
			const away = this.#isAway(piece);
			if (!away && lift === 0) continue;
			const like = item ?? this.#like(piece, `${PIECE}/${id}`, this.#host.allegianceOf(id)?.color);
			if (like) held.push({ item: like, ...this.#footOf(piece), lift });
		}
		const { waiting } = this.#host;
		const cls = this.cls;
		if (waiting) {
			const item = this.#like(waiting, GHOST_ID, waiting.allegiance?.color);
			if (item) held.push({ item, ...this.#host.pageOf(waiting.at), lift: 0 });
		} else if (this.#ghost && cls) {
			const item = this.#like({ classId: cls.id }, GHOST_ID, this.#host.allegiance?.color);
			if (item) held.push({ item, ...this.#ghost, lift: 0, alpha: GHOST_ALPHA });
		}
		return held.length > 0 ? held.sort((a, b) => a.y - b.y) : NOTHING_HELD;
	});

	/** The piece a point of the page is on, by its figure or its name: of several, the one drawn over the rest. */
	at(page: Point): string | undefined {
		let met: { id: string; y: number } | undefined;
		for (const piece of this.#host.pieces) {
			const item = this.#drawn.get(piece.id);
			if (!item) continue;
			const foot = this.#footOf(piece);
			if (met && foot.y < met.y) continue;
			if (this.#meets(item, foot, page)) met = { id: piece.id, y: foot.y };
		}
		return met?.id;
	}

	#meets(item: PieceItem, foot: Point, page: Point): boolean {
		const { sizeM: side, label } = item;
		const { halfWidth, above, below } = PIECE_BODY[item.look];
		const [dx, dy] = [page.x - foot.x, page.y - foot.y];
		const least = PIECE_HIT_MIN_PX / this.#host.pixelsPerMeter;
		const down = below * side;
		const up = Math.max(above * side, least - down);
		if (Math.abs(dx) <= Math.max(halfWidth * side, least / 2) && dy >= -up && dy <= down)
			return true;
		if (!label) return false;
		const { bounds } = label;
		return dx >= bounds.minX && dx <= bounds.maxX && dy >= bounds.minY && dy <= bounds.maxY;
	}

	/** A piece as something found on the map, if there is one of that name. */
	found(id: string | undefined): { classId: string; ground: Point } | undefined {
		const piece = this.#host.pieces.find((each) => each.id === id);
		return piece && { classId: piece.classId, ground: { x: piece.x, y: piece.y } };
	}

	/** The line that shows a piece selected or pointed at, on the page: round a figure's foot, and round a token. */
	ringOf(id: string): Ring[] {
		const piece = this.#host.pieces.find((each) => each.id === id);
		const item = piece && this.#drawn.get(id);
		if (!item) return [];
		const foot = this.#footOf(piece);
		return [item.look === 'token' ? counterRing(foot, item.sizeM) : footRing(foot, item.sizeM)];
	}

	/** What a piece covers of the page, its name with it: what a bar over it stands clear of. */
	extentOf(id: string): { x: number; top: number; bottom: number } | undefined {
		const piece = this.#host.pieces.find((each) => each.id === id);
		const item = piece && this.#drawn.get(id);
		if (!item) return undefined;
		const side = item.sizeM;
		const foot = this.#footOf(piece);
		const named = item.label?.bounds.maxY ?? 0;
		const { above, below } = PIECE_BODY[item.look];
		return {
			x: foot.x,
			top: foot.y - above * side,
			bottom: foot.y + Math.max(named, below * side),
		};
	}

	/** Where a piece's name is typed: under its foot, where the name is or will be read. */
	nameAt(classId: string, foot: Point, id?: string): Point {
		const item = this.#drawn.get(id ?? '') ?? this.#like({ classId }, GHOST_ID);
		if (!item) return foot;
		const { sizeMm, label: rule } = this.#host.style.pieces;
		const label = item.label?.bounds;
		const down = label
			? (label.minY + label.maxY) / 2
			: (rule.gap[item.look] * sizeMm + HALF_CAPITAL_MM) * METERS_PER_MM;
		return { x: foot.x, y: foot.y + down };
	}

	/** Where a piece stands on the page, by the entity it is named by. */
	footAt(id: string): Point | undefined {
		const piece = this.#host.pieces.find((each) => each.id === id);
		return piece && this.#footOf(piece);
	}

	/** Shows where the tool would put a piece down; no point shows nothing, nor does one on a piece already there. */
	aim(page: Point | undefined): void {
		const able =
			page !== undefined &&
			this.#host.canEdit &&
			this.#host.isInside(this.#host.groundPoint(page)) &&
			this.at(page) === undefined;
		this.#ghost = able ? page : undefined;
	}

	/** A piece put down at a point of the page, to be named there; none beyond the world's edge. */
	putAt(page: Point, entityId = `e_${crypto.randomUUID()}`): WaitingPiece | undefined {
		const cls = this.cls;
		const at = this.#host.onGrid(this.#host.groundPoint(page));
		if (!cls || !this.#host.canEdit || !this.#host.isInside(at)) return undefined;
		const { allegiance } = this.#host;
		return { entityId, classId: cls.id, at, ...(allegiance ? { allegiance } : {}) };
	}

	/** Makes a piece of one that waited for its name: one undo step. */
	name({ entityId, classId, at, allegiance }: WaitingPiece, name: string): void {
		const { session, content } = this.#host;
		placePiece(session, {
			entityId,
			featureId: `f_${crypto.randomUUID()}`,
			classId,
			name,
			at,
			...(allegiance
				? { belongs: { field: content.pieces.belongsBy, polity: allegiance.id } }
				: {}),
		});
	}

	/** Picks a piece up: it follows where it is carried until it is put down. */
	pickUp(id: string): boolean {
		const foot = this.footAt(id);
		if (!foot || !this.#host.canEdit) return false;
		this.#ghost = undefined;
		this.#carried = { id, page: foot };
		this.#tell(foot);
		return true;
	}

	/** Carries the piece in hand to a point of the page. */
	carry(page: Point): void {
		if (!this.#carried) return;
		this.#carried = { ...this.#carried, page };
		this.#tell(page);
	}

	#tell(page: Point): void {
		if (this.#carried) {
			this.#host.room?.hold({ id: this.#carried.id, ...this.#host.groundPoint(page) });
		}
	}

	/** Puts the piece in hand down where it was carried: one undo step. Beyond the world's edge it goes back where it stood. */
	putDown(): void {
		const carried = this.#carried;
		if (!carried) return;
		const at = this.#host.onGrid(this.#host.groundPoint(carried.page));
		if (this.#host.canEdit && this.#host.isInside(at)) {
			movePiece(this.#host.session, { entityId: carried.id, at });
		}
		this.letGo();
	}

	/** Lets go of the piece in hand: it stands where the document has it. */
	letGo(): void {
		if (!this.#carried) return;
		this.#carried = undefined;
		this.#host.room?.hold(undefined);
	}

	/** A piece that is gone, by an undo or another's hand, is in no one's. */
	keepTo(pieces: readonly PieceRead[]): void {
		const carried = this.#carried;
		if (carried && !pieces.some(({ id }) => id === carried.id)) this.letGo();
	}

	/**
	 * Raises what is in a hand and lowers what is not, a little each frame, until each is where it
	 * is going: called whenever `inHand` changes. At once where less motion is asked for.
	 */
	raise(): void {
		if (this.#frame !== undefined || (this.inHand.size === 0 && this.#lifts.size === 0)) return;
		const takesMs = durationMs('--duration-base');
		let last = performance.now();
		const step = (now: number) => {
			this.#frame = undefined;
			// A frame's time may lie a little before the call that asked for it.
			const by = takesMs > 0 ? Math.max(0, now - last) / takesMs : 1;
			last = now;
			const lifts = new Map<string, number>();
			let moving = false;
			for (const id of new Set([...this.inHand, ...this.#lifts.keys()])) {
				const target = this.inHand.has(id) ? 1 : 0;
				const from = this.#lifts.get(id) ?? 0;
				const to = from < target ? Math.min(target, from + by) : Math.max(target, from - by);
				if (to !== target) moving = true;
				if (to > 0) lifts.set(id, to);
			}
			this.#lifts = lifts;
			if (moving) this.#frame = requestAnimationFrame(step);
		};
		this.#frame = requestAnimationFrame(step);
	}

	destroy(): void {
		if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
	}
}
