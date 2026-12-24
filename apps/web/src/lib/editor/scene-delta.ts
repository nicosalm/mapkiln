// A derived scene crosses from the engine worker to the page on every edit, and copying it
// costs time in proportion to its size. Most of its tiles are the same as last time, and so
// are most of its lines, its marks, its labels and its pieces, so the worker names those instead
// of sending them again, and the page puts back the ones it holds.
import type { Derived } from '@map/engine';
import type {
	ClimateField,
	CoarseGrid,
	LabelItem,
	LineItem,
	MarkItem,
	PieceItem,
	Scene,
	SeaField,
	SurfaceItem,
} from '@map/scene';

/** Something the page already holds, named by what it is instead of sent again. */
interface Held {
	held: true;
	id: string;
}

/** A tile the page already holds: the same picture, with the strokes it now comes from. */
interface HeldItem extends Held {
	provenance: string[];
}

const SEA_ID = 'sea';
const CLIMATE_ID = 'climate';

export interface DerivedDelta extends Omit<Derived, 'scene'> {
	scene: Omit<Scene, 'items' | 'sea' | 'climate' | 'lines' | 'marks' | 'labels' | 'pieces'> & {
		items: (SurfaceItem | HeldItem)[];
		sea?: SeaField | Held;
		climate?: ClimateField | Held;
		lines?: (LineItem | Held)[];
		marks?: (MarkItem | Held)[];
		labels?: (LabelItem | Held)[];
		pieces?: (PieceItem | Held)[];
	};
}

/** What is drawn over the surface, told by its id and the fingerprint of what it draws. */
type Keyed = LineItem | MarkItem | LabelItem | PieceItem;

function isHeld(value: SurfaceItem | CoarseGrid | Keyed | Held): value is Held {
	return 'held' in value;
}

/** The worker's side: remembers what the page holds, and sends only what it does not. */
export class SceneSender {
	/** The key of every item the page holds, by id. */
	#keys = new Map<string, string>();

	shrink(derived: Derived): DerivedDelta {
		const { scene } = derived;
		const keys = new Map<string, string>();
		/** Whether the page holds this already; either way, it will after this. */
		const held = (id: string, key: string | undefined) => {
			if (key === undefined) return false;
			keys.set(id, key);
			return this.#keys.get(id) === key;
		};
		/** A field over the whole map, or its name where the page holds it. */
		const field = <Field extends CoarseGrid>(id: string, sent: Field): Field | Held =>
			held(id, sent.key) ? { held: true, id } : sent;
		/** Lines, marks, labels or pieces, each sent or named: one is all it was while its id and its key are. */
		const over = <Item extends Keyed>(sent: readonly Item[]): (Item | Held)[] =>
			sent.map((item) => (held(item.id, item.key) ? { held: true, id: item.id } : item));
		const { items, sea, climate, lines, marks, labels, pieces, ...rest } = scene;
		const delta: DerivedDelta = {
			...derived,
			scene: {
				...rest,
				items: items.map((item) =>
					held(item.id, item.key) ? { held: true, id: item.id, provenance: item.provenance } : item,
				),
				...(sea ? { sea: field(SEA_ID, sea) } : {}),
				...(climate ? { climate: field(CLIMATE_ID, climate) } : {}),
				...(lines ? { lines: over(lines) } : {}),
				...(marks ? { marks: over(marks) } : {}),
				...(labels ? { labels: over(labels) } : {}),
				...(pieces ? { pieces: over(pieces) } : {}),
			},
		};
		this.#keys = keys;
		return delta;
	}
}

/** The page's side: keeps what it was sent, and puts it back where the worker only names it. */
export class SceneReceiver {
	#items = new Map<string, SurfaceItem>();
	#sea: SeaField | undefined;
	#climate: ClimateField | undefined;
	#lines = new Map<string, LineItem>();
	#marks = new Map<string, MarkItem>();
	#labels = new Map<string, LabelItem>();
	#pieces = new Map<string, PieceItem>();

	restore(delta: DerivedDelta): Derived {
		const items = delta.scene.items.map((item) => {
			if (!isHeld(item)) return item;
			const held = this.#items.get(item.id);
			if (!held) throw new Error(`The engine named a tile the page does not hold: ${item.id}`);
			const { provenance } = item;
			const same =
				provenance.length === held.provenance.length &&
				provenance.every((id, index) => id === held.provenance[index]);
			return same ? held : { ...held, provenance };
		});
		/** A field as sent, or the one the page holds where the worker only named it. */
		const field = <Field extends CoarseGrid>(
			sent: Field | Held | undefined,
			held: Field | undefined,
		): Field | undefined => {
			if (!sent || !isHeld(sent)) return sent;
			if (!held) throw new Error(`The engine named a field the page does not hold: ${sent.id}`);
			return held;
		};
		/** Lines, marks, labels or pieces as sent, each one the page holds put back where the worker only named it. */
		const over = <Item extends Keyed>(
			sent: readonly (Item | Held)[] | undefined,
			held: ReadonlyMap<string, Item>,
		): Item[] | undefined =>
			sent?.map((item) => {
				if (!isHeld(item)) return item;
				const kept = held.get(item.id);
				if (!kept) throw new Error(`The engine named what the page does not hold: ${item.id}`);
				return kept;
			});
		const {
			sea: sentSea,
			climate: sentClimate,
			lines: sentLines,
			marks: sentMarks,
			labels: sentLabels,
			pieces: sentPieces,
			...rest
		} = delta.scene;
		const sea = field(sentSea, this.#sea);
		const climate = field(sentClimate, this.#climate);
		const lines = over(sentLines, this.#lines);
		const marks = over(sentMarks, this.#marks);
		const labels = over(sentLabels, this.#labels);
		const pieces = over(sentPieces, this.#pieces);
		this.#items = new Map(items.map((item) => [item.id, item]));
		this.#sea = sea;
		this.#climate = climate;
		this.#lines = new Map((lines ?? []).map((line) => [line.id, line]));
		this.#marks = new Map((marks ?? []).map((mark) => [mark.id, mark]));
		this.#labels = new Map((labels ?? []).map((label) => [label.id, label]));
		this.#pieces = new Map((pieces ?? []).map((piece) => [piece.id, piece]));
		return {
			...delta,
			scene: {
				...rest,
				items,
				...(sea ? { sea } : {}),
				...(climate ? { climate } : {}),
				...(lines ? { lines } : {}),
				...(marks ? { marks } : {}),
				...(labels ? { labels } : {}),
				...(pieces ? { pieces } : {}),
			},
		};
	}
}
