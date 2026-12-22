// A session's undo history as a tree. Undoing and then making another change leaves the steps
// undone as a branch of their own, still to be reached, where a linear history would drop
// them. The tree is this session's alone, as its undo is: it holds only the session's own
// steps, and going to one changes nothing anyone else did.
//
// It rides on the session's `Y.UndoManager`. The steps from the root to where the world is are
// that manager's undo stack, in order. A step that is undone keeps the stack item that redoes
// it from its parent. The manager's own redo stack is kept empty between calls, so a new
// change finds nothing there to drop.
//
// What someone else changes meanwhile is no step of this history and cannot be gone back on
// from here. It is noted at the step the world stood at when it arrived, with who made it where
// that is known, so the history says who did what.
//
// The manager never writes over a value someone else set after the session's own (a name two
// people changed keeps the other's). It tells its own changes by its stacks, which no longer
// hold the steps of other branches, so it would take those for someone else's and refuse to
// go back over them. While the tree moves it therefore shows the manager what every undone
// step made (`#vouched`), on the stack the move does not take from.
import * as Y from 'yjs';
import { type StepSummary, stepSummary } from './step-summary';

type StackItem = Y.UndoManager['undoStack'][number];
type Made = StackItem['insertions'];

/** Someone in the world, as its history names them. */
export interface StepAuthor {
	id: string;
	name: string;
}

/** A change someone else made, noted in this session's history. */
export interface OthersChange {
	summary: StepSummary;
	/** Who made it; none where whoever wrote it is not known here. */
	by: StepAuthor | undefined;
	/** When it arrived, by the clock the tree was given; none where it was given none. */
	at: number | undefined;
}

export interface UndoTreeOptions {
	/** The time now, in milliseconds: when a step was made, and when a change of someone else's arrived. */
	now?: () => number;
	/**
	 * Who made a change that came from elsewhere, where that is known: by the origin its
	 * transaction carries, where the room said who sent it, or else by the client ids that
	 * wrote in it. A change that only removes writes with none.
	 */
	whoOf?: (clients: readonly number[], origin: unknown) => StepAuthor | undefined;
	/** The most steps kept, where fewer than `STEPS_KEPT`. */
	kept?: number;
}

/**
 * The most steps a history keeps. Past it the oldest step that ends a branch left behind is
 * let go, with what it held in memory. The way from the start to where the world stands is
 * never cut, so undo reaches as far back as it did before there was a tree.
 */
export const STEPS_KEPT = 300;

/** How many of the others' changes a step keeps: the latest, where more arrive while the world stands at it. */
export const OTHERS_KEPT = 50;

/** One state of the world in the session's history: the root, or the state a step left. */
export interface UndoStep {
	id: number;
	/** The step this one was made after; none for the root. */
	parent: number | undefined;
	/** The steps made after this one, the oldest first. */
	children: readonly number[];
	/** What the step did; none for the root, or where it wrote nothing a step is told by. */
	summary: StepSummary | undefined;
	/** When the step was made; none for the root, or where the tree was given no clock. */
	at: number | undefined;
	/** What others changed while the world stood at this step, the oldest first. */
	others: readonly OthersChange[];
}

interface Node {
	id: number;
	parent: Node | undefined;
	children: Node[];
	/** What makes this step again from its parent, while it is undone. */
	redo: StackItem | undefined;
	/** What the step wrote when it was last made: the session's own, though the step be undone. */
	made: Made | undefined;
	/** The child redo goes to: the one last made or last left. */
	latest: Node | undefined;
	summary: StepSummary | undefined;
	at: number | undefined;
	others: OthersChange[];
}

const ROOT_ID = 0;

export class UndoTree {
	readonly #undo: Y.UndoManager;
	readonly #root: Node = {
		id: ROOT_ID,
		parent: undefined,
		children: [],
		redo: undefined,
		made: undefined,
		latest: undefined,
		summary: undefined,
		at: undefined,
		others: [],
	};
	readonly #byId = new Map<number, Node>([[ROOT_ID, this.#root]]);
	#current = this.#root;
	#nextId = ROOT_ID + 1;
	/** Whether the tree itself is moving through the history: a stack item added then is no new step. */
	#moving = false;
	/** The step just made, until the transaction that made it has been read for what it did. */
	#unread: Node | undefined;
	readonly #listeners = new Set<() => void>();

	readonly #options: UndoTreeOptions;

	constructor(undo: Y.UndoManager, options: UndoTreeOptions = {}) {
		this.#undo = undo;
		this.#options = options;
		undo.on('stack-item-added', this.#onAdded);
		// Heard after the manager, which listens from the session's start: the step is made by then.
		undo.doc.on('afterTransaction', this.#onTransaction);
	}

	destroy(): void {
		this.#undo.off('stack-item-added', this.#onAdded);
		this.#undo.doc.off('afterTransaction', this.#onTransaction);
		this.#listeners.clear();
	}

	/** Calls `listener` whenever the tree or the place in it changes; returns what stops that. */
	onChange(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** The step the world stands at. */
	get current(): number {
		return this.#current.id;
	}

	/** Every step, the root first, each before the steps made after it. */
	get steps(): UndoStep[] {
		const steps: UndoStep[] = [];
		const visit = (node: Node) => {
			steps.push({
				id: node.id,
				parent: node.parent?.id,
				children: node.children.map((child) => child.id),
				summary: node.summary,
				at: node.at,
				others: [...node.others],
			});
			for (const child of node.children) visit(child);
		};
		visit(this.#root);
		return steps;
	}

	get canUndo(): boolean {
		return this.#current.parent !== undefined;
	}

	get canRedo(): boolean {
		return this.#current.latest !== undefined;
	}

	/** Goes back one step. */
	undo(): void {
		this.#settle(this.#undo.undoStack.length);
		if (!this.canUndo) return;
		this.#back();
		this.#changed();
	}

	/** Goes forward one step, along the branch last made or last left. */
	redo(): void {
		this.#settle(this.#undo.undoStack.length);
		const next = this.#current.latest;
		if (!next) return;
		this.#forward(next);
		this.#changed();
	}

	/**
	 * Goes to a step, wherever it is in the tree: back to where its branch left the one the
	 * world is on, then forward along it. Stops short where a step can no longer be made, which
	 * is then dropped with what followed it.
	 */
	goTo(id: number): void {
		const target = this.#byId.get(id);
		if (!target || target === this.#current) return;
		const way: Node[] = [];
		for (let node: Node | undefined = target; node; node = node.parent) way.unshift(node);
		this.#settle(this.#undo.undoStack.length);
		// Back until the world stands on the way to the target, or the way itself was dropped.
		while (!way.includes(this.#current)) this.#back();
		for (const node of way.slice(way.indexOf(this.#current) + 1)) {
			if (!this.#byId.has(node.id) || !this.#forward(node)) break;
		}
		this.#changed();
	}

	readonly #onAdded = ({
		type,
		stackItem,
	}: {
		type: 'undo' | 'redo';
		stackItem: StackItem;
	}): void => {
		if (this.#moving) return;
		// The manager used from outside the tree: an undo of its own is followed, as one of the tree's is.
		if (type === 'redo') {
			this.#left(this.#undo.redoStack.pop());
			this.#changed();
			return;
		}
		this.#settle(this.#undo.undoStack.length - 1);
		const node: Node = {
			id: this.#nextId++,
			parent: this.#current,
			children: [],
			redo: undefined,
			made: stackItem.insertions,
			latest: undefined,
			summary: undefined,
			at: this.#options.now?.(),
			others: [],
		};
		this.#byId.set(node.id, node);
		this.#current.children.push(node);
		this.#current.latest = node;
		this.#current = node;
		this.#unread = node;
		this.#trim();
	};

	readonly #onTransaction = (transaction: Y.Transaction): void => {
		const made = this.#unread;
		if (made) {
			this.#unread = undefined;
			made.summary = stepSummary(transaction);
			this.#changed();
			return;
		}
		if (transaction.local) return;
		const summary = stepSummary(transaction);
		if (!summary) return;
		const clients = [...transaction.afterState]
			.filter(([client, clock]) => clock > (transaction.beforeState.get(client) ?? 0))
			.map(([client]) => client);
		const { others } = this.#current;
		others.push({
			summary,
			by: this.#options.whoOf?.(clients, transaction.origin),
			at: this.#options.now?.(),
		});
		if (others.length > OTHERS_KEPT) others.splice(0, others.length - OTHERS_KEPT);
		this.#changed();
	};

	/**
	 * Undoes the step the world stands at. The manager passes over steps whose undoing would
	 * change nothing, as where someone else has since removed what they made: those are dropped.
	 */
	#back(): void {
		// An undo takes from the undo stack alone: the redo stack vouches meanwhile.
		this.#undo.redoStack.push(...this.#vouched());
		const undone = this.#run(() => this.#undo.undo());
		const item = undone ? this.#undo.redoStack.pop() : undefined;
		this.#undo.redoStack.length = 0;
		this.#left(item);
	}

	/**
	 * Brings the tree to where an undo left the world. `item` makes the undone step again; with
	 * none, nothing was undone and every step taken off the stack is dropped.
	 */
	#left(item: StackItem | undefined): void {
		// The stack is as long as the world's step is deep: the shallowest step taken off it is the one undone.
		let depth = this.#depthOf(this.#current);
		let step = this.#current;
		while (depth - 1 > this.#undo.undoStack.length && step.parent) {
			step = step.parent;
			depth -= 1;
		}
		const parent = step.parent;
		if (!parent) return;
		for (const child of [...step.children]) {
			if (this.#onWayTo(this.#current, child)) this.#drop(child);
		}
		this.#current = parent;
		if (item) {
			step.redo = item;
			parent.latest = step;
		} else {
			this.#drop(step);
		}
	}

	/** Makes an undone step again from its parent, where the world stands; whether it could. */
	#forward(step: Node): boolean {
		const item = step.redo;
		if (!item || step.parent !== this.#current) return false;
		// A redo takes from the redo stack alone: the undo stack vouches meanwhile, from its foot.
		const vouched = this.#vouched(step);
		this.#undo.undoStack.unshift(...vouched);
		this.#undo.redoStack.push(item);
		const made = this.#run(() => this.#undo.redo());
		this.#undo.redoStack.length = 0;
		this.#undo.undoStack.splice(0, vouched.length);
		if (!made) {
			this.#drop(step);
			return false;
		}
		step.redo = undefined;
		step.made = this.#undo.undoStack.at(-1)?.insertions;
		this.#current.latest = step;
		this.#current = step;
		return true;
	}

	/**
	 * What the undone steps made and what undoing them made, as stack items the manager reads
	 * and never takes: all but `leaving`, the step about to be made again.
	 */
	#vouched(leaving?: Node): StackItem[] {
		const items: StackItem[] = [];
		for (const node of this.#byId.values()) {
			if (node === leaving || !node.redo) continue;
			items.push(node.redo);
			if (node.made)
				items.push({ deletions: Y.createDeleteSet(), insertions: node.made, meta: new Map() });
		}
		return items;
	}

	/**
	 * Drops the steps the manager's stack no longer holds, from where the world stands up to a
	 * depth: an undo made past the tree that changed nothing leaves no other trace.
	 */
	#settle(depth: number): void {
		while (this.#depthOf(this.#current) > depth) {
			const gone = this.#current;
			if (!gone.parent) return;
			this.#current = gone.parent;
			this.#drop(gone);
		}
	}

	#run<T>(move: () => T): T {
		this.#moving = true;
		try {
			return move();
		} finally {
			this.#moving = false;
		}
	}

	#depthOf(node: Node): number {
		let depth = 0;
		for (let up = node.parent; up; up = up.parent) depth += 1;
		return depth;
	}

	/** Whether `node` is `from` or lies between it and the root. */
	#onWayTo(from: Node, node: Node): boolean {
		for (let up: Node | undefined = from; up; up = up.parent) if (up === node) return true;
		return false;
	}

	/** Takes a step out of the tree, with every step made after it, and lets go of what they held. */
	#drop(step: Node): void {
		const parent = step.parent;
		if (!parent) return;
		parent.children = parent.children.filter((child) => child !== step);
		if (parent.latest === step) parent.latest = parent.children.at(-1);
		const held: StackItem[] = [];
		const forget = (node: Node) => {
			this.#byId.delete(node.id);
			if (node.redo) held.push(node.redo);
			for (const child of node.children) forget(child);
		};
		forget(step);
		if (held.length === 0) return;
		// The manager keeps what a stack item removed from being collected, and lets it go when
		// its redo stack is cleared: the items are handed to it for that alone.
		this.#undo.redoStack.push(...held);
		this.#undo.clear(false, true);
	}

	/** Lets the oldest ends of branches left behind go, while the tree holds more steps than it keeps. */
	#trim(): void {
		const kept = this.#options.kept ?? STEPS_KEPT;
		while (this.#byId.size > kept) {
			const oldest = [...this.#byId.values()].find(
				(node) => node.children.length === 0 && !this.#onWayTo(this.#current, node),
			);
			if (!oldest) return;
			this.#drop(oldest);
		}
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}
}
