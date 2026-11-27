// Folding a paint layer's op log (DATA_MODEL §4.2), remembered by op-id prefix. Appending
// replays only the new ops; undo and concurrent inserts replay from the nearest earlier
// checkpoint. Ops are immutable, so an id identifies its content.
import type { WorldFrame } from './geometry';

/** A checkpoint is kept every this many ops, so undo replays at most this many. */
const CHECKPOINT_INTERVAL = 32;
/** No fold covers fewer ops than none: what `held` says while no fold is held. */
const NOTHING_HELD = -1;

export type ApplyOp<Op, State> = (state: State, op: Op, index: number, frame: WorldFrame) => State;

export class PrefixFold<Op extends { id: string }, State> {
	private ids: string[] = [];
	private frameKey = '';
	private readonly checkpoints = new Map<number, State>();
	/** How many ops the latest fold covered: its state is kept until the next fold. */
	private tip = 0;
	/** How many ops the fold held beside the latest covers; none is held at `NOTHING_HELD`. */
	private held = NOTHING_HELD;
	replayed = 0;

	constructor(
		private readonly empty: State,
		private readonly applyOp: ApplyOp<Op, State>,
	) {}

	fold(ops: readonly Op[], frame: WorldFrame): State {
		const frameKey = foldFrameKey(frame);
		if (frameKey !== this.frameKey) {
			this.checkpoints.clear();
			this.ids = [];
			this.tip = 0;
			this.held = NOTHING_HELD;
			this.frameKey = frameKey;
		}
		let common = 0;
		while (common < ops.length && common < this.ids.length && ops[common]?.id === this.ids[common])
			common++;
		let start = 0;
		for (const length of this.checkpoints.keys()) {
			if (length > common) this.checkpoints.delete(length);
			else start = Math.max(start, length);
		}
		let state = this.checkpoints.get(start) ?? this.empty;
		for (let index = start; index < ops.length; index++) {
			const op = ops[index];
			if (!op) continue;
			state = this.applyOp(state, op, index, frame);
			this.replayed += 1;
			if ((index + 1) % CHECKPOINT_INTERVAL === 0) this.checkpoints.set(index + 1, state);
		}
		// Only the latest fold's state is kept besides the regular checkpoints and the one held:
		// a state per stroke would hold a copy of the whole layer for every stroke ever painted.
		if (this.tip !== ops.length && this.tip !== this.held) this.forget(this.tip);
		this.checkpoints.set(ops.length, state);
		this.tip = ops.length;
		this.ids = ops.map((op) => op.id);
		return state;
	}

	/**
	 * Holds the fold of the first `length` ops beside whatever is folded next. A look ahead at
	 * strokes that may never be painted then leaves what was painted folded: going back to it
	 * replays nothing. One fold is held at a time.
	 */
	hold(length: number): void {
		if (this.held !== length && this.held !== this.tip) this.forget(this.held);
		this.held = length;
	}

	/** Lets a fold's state go, unless it is one of the regular checkpoints. */
	private forget(length: number): void {
		if (length % CHECKPOINT_INTERVAL !== 0) this.checkpoints.delete(length);
	}

	/** The cached fold of exactly these ops, if it is still held. */
	checkpointFor(
		ops: readonly Op[],
		frame: WorldFrame,
	): { ids: string[]; state: State } | undefined {
		if (foldFrameKey(frame) !== this.frameKey || ops.length > this.ids.length) return undefined;
		const state = this.checkpoints.get(ops.length);
		if (!state || ops.some((op, index) => op.id !== this.ids[index])) return undefined;
		return { ids: ops.map((op) => op.id), state };
	}

	/**
	 * Starts from a fold computed earlier (e.g. restored from storage). Ops are immutable, so
	 * the fold of these ids stays valid: later folds reuse it for any ops that extend them.
	 */
	seed(ids: readonly string[], frame: WorldFrame, state: State): void {
		this.checkpoints.clear();
		this.held = NOTHING_HELD;
		this.frameKey = foldFrameKey(frame);
		this.ids = [...ids];
		this.checkpoints.set(ids.length, state);
		this.tip = ids.length;
	}
}

function foldFrameKey(frame: WorldFrame): string {
	return `${frame.quantumM}:${frame.seed}`;
}
