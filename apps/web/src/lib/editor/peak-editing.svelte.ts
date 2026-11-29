// What the Peak tool does (PLAN D10, DATA_MODEL §4.6): it says which peak the pointer is over,
// selects one, moves it by a drag, and takes it off the map, sets it larger or smaller, makes it
// a volcano or lets it be as the terrain makes it, each one undo step.
import { movePeak, removePeak, resetPeak, resizePeak, type Session, shapePeak } from '@map/doc';
import {
	PEAK_SCALE,
	type PeakPatch,
	type PeakPatches,
	peakOffsetOf,
	peakScaleOf,
	type Summit,
} from '@map/engine';
import type { Ring } from '@map/scene';
import type { ShownOutline } from './editor.svelte';
import type { Engine } from './engine-client';
import { nextScale, peakSteps, type ScaleSteps } from './sizes';
import type { Point } from './view';

/** The shape a peak is made a volcano in, as the engine registers it. */
export const VOLCANO = 'volcano';

/** How many sides the round a peak's foot is drawn as has: smooth at any magnification. */
const ROUND_SIDES = 96;
const FULL_TURN = Math.PI * 2;
/** Sizes are kept to a whole percent. */
const PERCENT = 100;

/** What of the editor the Peak tool reads and acts through. */
export interface PeakHost {
	readonly worldId: string;
	readonly engine: Engine;
	readonly session: Session;
	readonly canEdit: boolean;
	/** What the world says of its peaks beside what the terrain makes of them. */
	readonly patches: PeakPatches;
	/** Where a point of the ground is drawn on the page. */
	pageOf(ground: Point): Point;
	/** The point of the ground drawn at a point of the page. */
	groundPoint(page: Point): Point;
}

export class PeakEditing {
	/** The peak the pointer is over. */
	pointed = $state.raw<Summit>();
	/** The selected peak, as the map last showed it. */
	selected = $state.raw<Summit>();
	/** Where the selected peak's summit would stand if let go now, while it is dragged. */
	draggedTo = $state.raw<Point>();
	/** The share of its own size the selected peak would be made at, while its handle is dragged. */
	sizeDraft = $state<number>();

	readonly #host: PeakHost;
	#pointWanted: Point | undefined;
	#pointing = false;
	/** How many clicks have been asked about: the newest wins. */
	#asked = 0;
	/** The point of the ground a drag was taken up at. */
	#dragFrom: Point | undefined;

	constructor(host: PeakHost) {
		this.#host = host;
	}

	/** What the world says of the selected peak. */
	get patch(): PeakPatch | undefined {
		return this.selected && this.#host.patches[this.selected.id];
	}

	/**
	 * How much larger or smaller than its place makes it the selected peak is made: no more than
	 * it may grow, whatever its patch asks.
	 */
	get scale(): number {
		return Math.min(this.mostScale, peakScaleOf(this.patch));
	}

	/** The most the selected peak may be scaled by: as far as makes it twice the largest peak a range makes. */
	get mostScale(): number {
		return this.selected?.mostScale ?? PEAK_SCALE.most;
	}

	/** The steps the selected peak is sized by, up to as far as it may grow. */
	get steps(): ScaleSteps {
		return peakSteps(this.mostScale);
	}

	/** How far the selected peak's foot would reach at its own size. */
	get ownFootM(): number {
		return (this.selected?.footM ?? 0) / this.scale;
	}

	get isVolcano(): boolean {
		return this.patch?.shape === VOLCANO;
	}

	/** Whether the selected peak is changed by hand in any way it can be let go of. */
	get isPatched(): boolean {
		const patch = this.patch;
		return (
			patch !== undefined &&
			(peakOffsetOf(patch) !== undefined || this.scale !== 1 || patch.shape !== undefined)
		);
	}

	/**
	 * Says which peak a point of the page means, for as long as the pointer rests there; no point
	 * says nothing. One question is out at a time, and the newest point asked wins.
	 */
	aim(page: Point | undefined): void {
		this.#pointWanted = page;
		if (!page) this.pointed = undefined;
		else if (!this.#pointing) void this.#point();
	}

	async #point(): Promise<void> {
		this.#pointing = true;
		try {
			let asked: Point | undefined;
			while (this.#pointWanted && this.#pointWanted !== asked) {
				asked = this.#pointWanted;
				const found = await this.#peakAt(asked);
				if (this.#pointWanted) this.pointed = found;
			}
		} finally {
			this.#pointing = false;
		}
	}

	#peakAt(page: Point): Promise<Summit | undefined> {
		const { x, y } = this.#host.groundPoint(page);
		return this.#host.engine.peak(this.#host.worldId, x, y);
	}

	/** A click with the Peak tool: selects the peak there, or lets go of the one selected. */
	async click(page: Point): Promise<void> {
		const asked = ++this.#asked;
		const found = await this.#peakAt(page);
		if (asked === this.#asked) this.selected = found;
	}

	/** Lets go of the selected peak, and of any drag. */
	deselect(): void {
		this.#asked += 1;
		this.cancelDrag();
		this.sizeDraft = undefined;
		this.selected = undefined;
	}

	/** Puts the tool down: nothing is pointed at or selected any more. */
	clear(): void {
		this.aim(undefined);
		this.deselect();
	}

	/** Takes up a peak to move it, from a point of the page on it. */
	startDrag(peak: Summit, page: Point): void {
		if (!this.#host.canEdit) return;
		this.#asked += 1;
		this.selected = peak;
		this.#dragFrom = this.#host.groundPoint(page);
		this.draggedTo = { x: peak.x, y: peak.y };
	}

	/** Moves the peak in hand with the pointer, as far as the pointer has moved over the ground. */
	drag(page: Point): void {
		const from = this.#dragFrom;
		const peak = this.selected;
		if (!from || !peak) return;
		const at = this.#host.groundPoint(page);
		this.draggedTo = { x: peak.x + at.x - from.x, y: peak.y + at.y - from.y };
	}

	/** Lets the peak in hand go where it was dragged: one undo step. */
	drop(page: Point): void {
		this.drag(page);
		const peak = this.selected;
		const to = this.draggedTo;
		this.cancelDrag();
		if (!peak || !to || (to.x === peak.x && to.y === peak.y)) return;
		const offset = peakOffsetOf(this.patch) ?? { x: 0, y: 0 };
		movePeak(this.#host.session, {
			peakId: peak.id,
			offsetM: { x: offset.x + to.x - peak.x, y: offset.y + to.y - peak.y },
			now: Date.now(),
		});
		// Shown where it was let go until the map shows it there.
		this.selected = { ...peak, x: to.x, y: to.y };
	}

	/** Puts down the peak in hand where it was: nothing changes. */
	cancelDrag(): void {
		this.#dragFrom = undefined;
		this.draggedTo = undefined;
	}

	/** Takes the selected peak off the map: one undo step. */
	remove(): void {
		const peak = this.selected;
		if (!peak || !this.#host.canEdit) return;
		removePeak(this.#host.session, { peakId: peak.id, removed: true, now: Date.now() });
		this.deselect();
	}

	/** Sets the selected peak a step larger (1), smaller (-1) or back to its own size (0): one undo step. */
	resize(step: 1 | -1 | 0): void {
		const peak = this.selected;
		if (!peak || !this.#host.canEdit) return;
		const scale = step === 0 ? 1 : nextScale(this.scale, step, this.steps);
		if (scale === undefined) return;
		resizePeak(this.#host.session, { peakId: peak.id, scale, now: Date.now() });
	}

	/**
	 * Sets the selected peak to a share of its own size, kept within what it may grow to and to
	 * a whole percent: one undo step. What its handle does when let go.
	 */
	sizeTo(scale: number): void {
		const peak = this.selected;
		this.sizeDraft = undefined;
		if (!peak || !this.#host.canEdit) return;
		const { least, most } = this.steps;
		const kept = Math.round(Math.min(most, Math.max(least, scale)) * PERCENT) / PERCENT;
		if (kept === this.scale) return;
		resizePeak(this.#host.session, { peakId: peak.id, scale: kept, now: Date.now() });
		// Shown at that size until the map shows it so.
		this.selected = { ...peak, footM: this.ownFootM * kept };
	}

	/** Makes the selected peak a volcano, or a peak again: one undo step. */
	toggleVolcano(): void {
		const peak = this.selected;
		if (!peak || !this.#host.canEdit) return;
		const shape = this.isVolcano ? null : VOLCANO;
		shapePeak(this.#host.session, { peakId: peak.id, shape, now: Date.now() });
	}

	/** Lets the selected peak be as the terrain makes it again: one undo step. */
	reset(): void {
		const peak = this.selected;
		if (!peak || !this.#host.canEdit) return;
		resetPeak(this.#host.session, { peakId: peak.id });
	}

	/** Finds the selected peak again on a map just derived: moved, resized, or gone. */
	async refresh(): Promise<void> {
		const id = this.selected?.id;
		if (id === undefined || this.draggedTo) return;
		const found = await this.#host.engine.summit(this.#host.worldId, id);
		if (this.selected?.id === id && !this.draggedTo) this.selected = found;
	}

	/**
	 * What the tool outlines: the peak the pointer is over, by the round of its foot, and the
	 * selected one where it stands, or where it would stand while it is dragged.
	 */
	get outlines(): ShownOutline[] {
		const pointed = this.pointed;
		const selected = this.selected;
		const shown: ShownOutline[] = [];
		if (pointed && pointed.id !== selected?.id) shown.push(this.#round(pointed, pointed, false));
		if (selected) {
			const footM = this.sizeDraft === undefined ? selected.footM : this.ownFootM * this.sizeDraft;
			shown.push(this.#round({ ...selected, footM }, this.draggedTo ?? selected, true));
		}
		return shown;
	}

	#round(peak: Summit, at: Point, chosen: boolean): ShownOutline {
		const ring: Ring = new Float64Array(ROUND_SIDES * 2);
		for (let side = 0; side < ROUND_SIDES; side++) {
			const turn = (side / ROUND_SIDES) * FULL_TURN;
			const page = this.#host.pageOf({
				x: at.x + Math.cos(turn) * peak.footM,
				y: at.y + Math.sin(turn) * peak.footM,
			});
			ring[side * 2] = page.x;
			ring[side * 2 + 1] = page.y;
		}
		return { rings: [ring], lines: [], chosen };
	}
}
