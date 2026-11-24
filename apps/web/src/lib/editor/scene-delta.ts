// A derived scene crosses from the engine worker to the page on every edit, and copying it
// costs time in proportion to its size. Most of its tiles are the same as last time, so the
// worker names those instead of sending them again, and the page puts back the ones it holds.
import type { Derived } from '@map/engine';
import type { CoarseGrid, MoistureField, Scene, SeaField, SurfaceItem } from '@map/scene';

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
const MOISTURE_ID = 'moisture';

export interface DerivedDelta extends Omit<Derived, 'scene'> {
	scene: Omit<Scene, 'items' | 'sea' | 'moisture'> & {
		items: (SurfaceItem | HeldItem)[];
		sea?: SeaField | Held;
		moisture?: MoistureField | Held;
	};
}

function isHeld(value: SurfaceItem | CoarseGrid | Held): value is Held {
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
		const { items, sea, moisture, ...rest } = scene;
		const delta: DerivedDelta = {
			...derived,
			scene: {
				...rest,
				items: items.map((item) =>
					held(item.id, item.key) ? { held: true, id: item.id, provenance: item.provenance } : item,
				),
				...(sea ? { sea: field(SEA_ID, sea) } : {}),
				...(moisture ? { moisture: field(MOISTURE_ID, moisture) } : {}),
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
	#moisture: MoistureField | undefined;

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
		const { sea: sentSea, moisture: sentMoisture, ...rest } = delta.scene;
		const sea = field(sentSea, this.#sea);
		const moisture = field(sentMoisture, this.#moisture);
		this.#items = new Map(items.map((item) => [item.id, item]));
		this.#sea = sea;
		this.#moisture = moisture;
		return {
			...delta,
			scene: { ...rest, items, ...(sea ? { sea } : {}), ...(moisture ? { moisture } : {}) },
		};
	}
}
