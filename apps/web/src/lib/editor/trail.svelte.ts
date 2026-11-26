// What a brush stroke paints, shown where the brush went until the map itself shows it (PLAN
// D52). A stroke being drawn and strokes already released are kept apart: a new stroke may
// begin while the map is still catching up on the last.
import type { Ring } from '@map/scene';

export class StrokeTrail {
	/** What the stroke being drawn paints so far. */
	#drawing = $state.raw<Ring[]>();
	/** Released strokes the map does not show yet, and the revision that will show them all. */
	#held = $state.raw<{ rings: Ring[]; untilRevision: number }>();

	/** Everything to show: released strokes still awaited, then the one being drawn. */
	get rings(): Ring[] | undefined {
		if (!this.#held) return this.#drawing;
		return [...this.#held.rings, ...(this.#drawing ?? [])];
	}

	/** The stroke being drawn now paints this. */
	draw(rings: Ring[]): void {
		this.#drawing = rings;
	}

	/** The stroke was released and committed: it stays in view until `revision` is shown. */
	release(revision: number): void {
		this.hold(this.take(), revision);
	}

	/**
	 * Takes what the stroke being drawn painted out of the trail: it is whoever took it that
	 * shows it from here on, until what it paints is committed.
	 */
	take(): Ring[] {
		const rings = this.#drawing ?? [];
		this.#drawing = undefined;
		return rings;
	}

	/** Strokes committed some time after they were let go stay in view until `revision` is shown. */
	hold(rings: Ring[], revision: number): void {
		const held = [...(this.#held?.rings ?? []), ...rings];
		this.#held = held.length > 0 ? { rings: held, untilRevision: revision } : undefined;
	}

	/** The stroke being drawn was abandoned. */
	cancel(): void {
		this.#drawing = undefined;
	}

	/** The map now shows this revision: strokes it includes need their trail no longer. */
	shown(revision: number): void {
		if (this.#held && revision >= this.#held.untilRevision) this.#held = undefined;
	}
}
