import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	movePoint,
	nameThing,
	paintStroke,
	paintStrokes,
	placePoint,
	removeEntity,
	renameEntity,
	type Session,
	setSheetParts,
	setWorldSetting,
	setWorldStyle,
	setWorldSubtitle,
} from './commands';
import { square, WORLD_INIT } from './test-world';
import { OTHERS_KEPT, UndoTree } from './undo-tree';
import { createWorldDoc } from './world';

/** Walks of each kind a run takes: enough to meet every kind of fork, quick enough for every push. */
const RUNS = 300;
const STYLES = ['builtin:ink', 'builtin:atlas', 'builtin:parchment'];
const SPOT_M = 100_000;

function world(user = 'ada') {
	const doc = createWorldDoc(WORLD_INIT);
	const session = createSession(doc, user);
	return { doc, session, tree: new UndoTree(session.undo) };
}

/**
 * Everything the world holds, as plain values: what two states are told apart by. A record's
 * keys are put in order, since a key written again comes last in a map that holds the same.
 */
function held(doc: Y.Doc): string {
	return JSON.stringify(doc.toJSON(), (_key, value: unknown) => {
		if (value instanceof Uint8Array) return [...value];
		if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
		return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
	});
}

/** A change to the world, each made anew however often it is drawn: the count keeps ids apart. */
type Change = (session: Session, count: number) => void;

const CHANGES: Change[] = [
	(session, count) => setWorldStyle(session, STYLES[count % STYLES.length] as string),
	(session, count) => setWorldSubtitle(session, `Subtitle ${count}`),
	(session, count) => setWorldSetting(session, { id: 'weather.rain', value: count % 7 }),
	(session, count) => setSheetParts(session, count % 2 ? ['frame', 'title'] : ['scale']),
	(session, count) =>
		paintStroke(session, {
			target: { layer: 'surface', value: 'land' },
			shape: [square(count * 1_000, 0)],
			corridorM: 0,
			roughness: 0,
			now: count,
			id: `op_${count}`,
		}),
	(session, count) =>
		nameThing(session, {
			id: `e_${count}`,
			type: 'landmass',
			seed: { x: count, y: 0 },
			name: `Land ${count}`,
		}),
	(session, count) =>
		placePoint(session, {
			entityId: `p_${count}`,
			featureId: `f_${count}`,
			kind: 'settlement',
			classId: 'village',
			name: `Holt ${count}`,
			at: { x: count * SPOT_M, y: 0 },
		}),
	(session, count) => {
		const [first] = Object.keys(session.doc.getMap('entities').toJSON());
		if (first) renameEntity(session, { id: first, name: `Renamed ${count}` });
		else setWorldSubtitle(session, `No name yet ${count}`);
	},
	(session, count) => {
		const names = Object.keys(session.doc.getMap('entities').toJSON());
		const last = names.at(-1);
		if (last) removeEntity(session, last);
		else setWorldSubtitle(session, `Nothing to remove ${count}`);
	},
	(session, count) => {
		const placed = Object.keys(session.doc.getMap('entities').toJSON()).find((id) =>
			id.startsWith('p_'),
		);
		if (placed) movePoint(session, { entityId: placed, at: { x: 0, y: count * SPOT_M } });
		else setWorldSubtitle(session, `Nothing to move ${count}`);
	},
];

type Move =
	| { kind: 'change'; which: number }
	| { kind: 'undo' }
	| { kind: 'redo' }
	| { kind: 'goTo'; pick: number };

const moveArb: fc.Arbitrary<Move> = fc.oneof(
	{
		weight: 4,
		arbitrary: fc.record({
			kind: fc.constant('change' as const),
			which: fc.nat(CHANGES.length - 1),
		}),
	},
	{ weight: 3, arbitrary: fc.constant({ kind: 'undo' as const }) },
	{ weight: 1, arbitrary: fc.constant({ kind: 'redo' as const }) },
	{ weight: 3, arbitrary: fc.record({ kind: fc.constant('goTo' as const), pick: fc.nat() }) },
);

/** Sends each of two worlds what the other holds and it does not, as their room would. */
function synced(a: Y.Doc, b: Y.Doc): void {
	Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), REMOTE);
	Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)), REMOTE);
}

const REMOTE = 'remote';
const PEOPLE = ['ada', 'bob', 'cyd', 'dee'] as const;
type Person = (typeof PEOPLE)[number];

/** What one person alone writes: a stroke and a name of their own, told by the id. */
const OWN: Change[] = [
	(session, count) =>
		paintStroke(session, {
			target: { layer: 'surface', value: 'land' },
			shape: [square(count * 1_000, 0)],
			corridorM: 0,
			roughness: 0,
			now: count,
			id: `${session.userId}_op_${count}`,
		}),
	(session, count) =>
		nameThing(session, {
			id: `${session.userId}_e_${count}`,
			type: 'landmass',
			seed: { x: count, y: 0 },
			name: `Land ${count} of ${session.userId}`,
		}),
	(session, count) => {
		const own = Object.keys(session.doc.getMap('entities').toJSON()).find((id) =>
			id.startsWith(session.userId),
		);
		if (own) renameEntity(session, { id: own, name: `Renamed ${count}` });
	},
];

/** What both write, each over the other: one value of the world, told by where it is kept. */
const SHARED: { read(doc: Y.Doc): unknown; write: Change }[] = [
	{
		read: (doc) => doc.getMap('meta').get('subtitle'),
		write: (session, count) => setWorldSubtitle(session, `Subtitle ${count} by ${session.userId}`),
	},
	{
		read: (doc) => doc.getMap('meta').get('defaultStyle'),
		write: (session, count) => setWorldStyle(session, STYLES[count % STYLES.length] as string),
	},
	{
		read: (doc) => JSON.stringify(doc.getMap('settings').toJSON()),
		write: (session, count) => setWorldSetting(session, { id: 'weather.rain', value: count }),
	},
];

type SharedMove =
	| { who: Person; kind: 'own'; which: number }
	| { who: Person; kind: 'shared'; which: number }
	| { who: Person; kind: 'undo' | 'redo' }
	| { who: Person; kind: 'goTo'; pick: number };

const who = fc.constantFrom(...PEOPLE);
const sharedMoveArb: fc.Arbitrary<SharedMove> = fc.oneof(
	{
		weight: 2,
		arbitrary: fc.record({ who, kind: fc.constant('own' as const), which: fc.nat(OWN.length - 1) }),
	},
	{
		weight: 3,
		arbitrary: fc.record({
			who,
			kind: fc.constant('shared' as const),
			which: fc.nat(SHARED.length - 1),
		}),
	},
	{
		weight: 3,
		arbitrary: fc.record({ who, kind: fc.constantFrom('undo' as const, 'redo' as const) }),
	},
	{ weight: 3, arbitrary: fc.record({ who, kind: fc.constant('goTo' as const), pick: fc.nat() }) },
);

/** The ids of what a person has in the world: their strokes and their names. */
function ownIds(doc: Y.Doc, person: Person): string[] {
	const text = held(doc);
	return [...text.matchAll(new RegExp(`${person}_(?:op|e)_\\d+`, 'g'))].map(([id]) => id).sort();
}

describe('the undo tree', () => {
	it('starts at its root, with nothing to undo or redo', () => {
		const { tree } = world();
		expect(tree.steps).toEqual([
			{ id: 0, parent: undefined, children: [], summary: undefined, at: undefined, others: [] },
		]);
		expect(tree.current).toBe(0);
		expect(tree.canUndo).toBe(false);
		expect(tree.canRedo).toBe(false);
	});

	it('keeps the steps undone as a branch when another change is made, and goes back to them', () => {
		const { doc, session, tree } = world();
		setWorldSubtitle(session, 'First');
		setWorldSubtitle(session, 'Second');
		const second = tree.current;
		const withSecond = held(doc);
		tree.undo();
		setWorldSubtitle(session, 'Other');
		const other = tree.current;
		const withOther = held(doc);
		expect(tree.steps.find(({ id }) => id === 1)?.children).toEqual([second, other]);

		tree.goTo(second);
		expect(held(doc)).toBe(withSecond);
		expect(tree.current).toBe(second);
		tree.goTo(other);
		expect(held(doc)).toBe(withOther);
	});

	it('redoes along the branch last made or last left', () => {
		const { doc, session, tree } = world();
		setWorldSubtitle(session, 'First');
		const first = tree.current;
		tree.undo();
		setWorldSubtitle(session, 'Other');
		const other = tree.current;
		tree.undo();
		tree.redo();
		expect(tree.current).toBe(other);
		tree.goTo(first);
		tree.undo();
		tree.redo();
		expect(tree.current).toBe(first);
		expect(held(doc)).toContain('First');
	});

	it('holds, at every step it comes to by any way, what the world held when the step was made', () => {
		fc.assert(
			fc.property(fc.array(moveArb, { maxLength: 60 }), (moves) => {
				const { doc, session, tree } = world();
				const seen = new Map<number, string>([[tree.current, held(doc)]]);
				let count = 0;
				for (const move of moves) {
					if (move.kind === 'change') {
						count += 1;
						const before = tree.current;
						(CHANGES[move.which] as Change)(session, count);
						// A change that leaves the world as it was is no step: the style it has already.
						if (tree.current === before) {
							expect(held(doc)).toBe(seen.get(before));
							continue;
						}
						expect(seen.has(tree.current)).toBe(false);
						seen.set(tree.current, held(doc));
						continue;
					}
					if (move.kind === 'undo') tree.undo();
					else if (move.kind === 'redo') tree.redo();
					else {
						const steps = tree.steps;
						tree.goTo((steps[move.pick % steps.length] as { id: number }).id);
					}
					expect(held(doc)).toBe(seen.get(tree.current));
				}
				// Alone in the world, no step is ever lost, and the manager's stack is the way to where the world is.
				expect(tree.steps).toHaveLength(seen.size);
				let depth = 0;
				const byId = new Map(tree.steps.map((step) => [step.id, step]));
				for (let at = byId.get(tree.current); at?.parent !== undefined; at = byId.get(at.parent))
					depth += 1;
				expect(session.undo.undoStack).toHaveLength(depth);
				expect(session.undo.redoStack).toHaveLength(0);
			}),
			{ numRuns: RUNS },
		);
	});
});

describe('what the undo tree says of its steps', () => {
	it('tells a step by what it wrote: a stroke by its layer, a name by itself, a setting by which', () => {
		const { session, tree } = world();
		(CHANGES[4] as Change)(session, 1);
		nameThing(session, { id: 'e_1', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Aldmark' });
		renameEntity(session, { id: 'e_1', name: 'Aldmoor' });
		placePoint(session, {
			entityId: 'p_1',
			featureId: 'f_1',
			kind: 'settlement',
			classId: 'village',
			name: 'Holt',
			at: { x: 0, y: 0 },
		});
		setWorldStyle(session, 'builtin:parchment');
		setWorldSetting(session, { id: 'weather.rain', value: 3 });
		removeEntity(session, 'e_1');
		expect(tree.steps.map(({ summary }) => summary)).toEqual([
			undefined,
			{ what: 'paint', how: 'added', which: 'surface', value: { surface: 'land' } },
			{ what: 'entity', how: 'added', name: 'Aldmark' },
			{ what: 'entity', how: 'changed', name: 'Aldmoor' },
			{ what: 'feature', how: 'added', name: 'Holt', which: 'settlement', value: 'village' },
			{ what: 'meta', how: 'changed', which: 'defaultStyle', value: 'builtin:parchment' },
			{ what: 'setting', how: 'changed', which: 'weather.rain', value: 3 },
			{ what: 'entity', how: 'removed', name: undefined },
		]);
	});

	it('describes strokes painted together on several layers as one step, without naming a layer', () => {
		const { session, tree } = world();
		const stroke = { shape: [square(0, 0, 100)], corridorM: 10, roughness: 1, now: 0 };
		paintStrokes(session, [
			{ ...stroke, id: 's_1', target: { layer: 'surface', value: 'land' } },
			{ ...stroke, id: 's_2', target: { layer: 'relief', value: 'hills' } },
		]);
		expect(tree.steps.map(({ summary }) => summary)).toEqual([
			undefined,
			{ what: 'paint', how: 'added' },
		]);
		tree.undo();
		expect(tree.canUndo).toBe(false);
	});

	it('tells a stroke someone else took back as one removed', () => {
		const ada = world('ada');
		const bob = world('bob');
		synced(ada.doc, bob.doc);
		(CHANGES[4] as Change)(bob.session, 1);
		synced(ada.doc, bob.doc);
		bob.tree.undo();
		synced(ada.doc, bob.doc);
		// The two worlds were each made anew, so their first meeting is noted too: the last two are his.
		expect(ada.tree.steps[0]?.others.map(({ summary }) => summary).slice(-2)).toEqual([
			{ what: 'paint', how: 'added', which: 'surface', value: { surface: 'land' } },
			{ what: 'paint', how: 'removed', which: 'surface', value: undefined },
		]);
	});

	it('follows an undo made on the session’s manager itself, and keeps the step to go back to', () => {
		const { doc, session, tree } = world();
		setWorldSubtitle(session, 'First');
		const first = tree.current;
		const withFirst = held(doc);
		session.undo.undo();
		expect(tree.current).toBe(0);
		expect(session.undo.redoStack).toHaveLength(0);
		expect(tree.canRedo).toBe(true);
		tree.redo();
		expect(tree.current).toBe(first);
		expect(held(doc)).toBe(withFirst);
	});

	it('tells whoever listens of each step made and each move', () => {
		const { session, tree } = world();
		let told = 0;
		const stop = tree.onChange(() => {
			told += 1;
		});
		setWorldSubtitle(session, 'First');
		tree.undo();
		tree.redo();
		tree.goTo(0);
		expect(told).toBe(4);
		stop();
		tree.redo();
		expect(told).toBe(4);
	});
});

describe('how much the undo tree keeps', () => {
	const KEPT = 6;

	it('lets the oldest ends of branches left behind go past what it keeps, never the way to where the world stands', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'ada');
		const tree = new UndoTree(session.undo, { kept: KEPT });
		// Four branches of one step each from the start, then a trunk longer than the tree keeps.
		const branches: number[] = [];
		for (let count = 0; count < 4; count++) {
			setWorldSubtitle(session, `Branch ${count}`);
			branches.push(tree.current);
			tree.undo();
		}
		for (let count = 0; count < KEPT + 2; count++) setWorldSubtitle(session, `Trunk ${count}`);
		const ids = tree.steps.map(({ id }) => id);
		for (const branch of branches) expect(ids).not.toContain(branch);
		// The trunk alone is longer than what is kept, and stays whole.
		expect(ids).toHaveLength(KEPT + 3);
		const before = held(doc);
		for (let count = 0; count < KEPT + 2; count++) tree.undo();
		expect(tree.current).toBe(0);
		for (let count = 0; count < KEPT + 2; count++) tree.redo();
		expect(held(doc)).toBe(before);
		expect(session.undo.redoStack).toHaveLength(0);
	});

	it('lets go of the oldest branch first', () => {
		const doc = createWorldDoc(WORLD_INIT);
		const session = createSession(doc, 'ada');
		const tree = new UndoTree(session.undo, { kept: 3 });
		setWorldSubtitle(session, 'Old');
		const old = tree.current;
		tree.undo();
		setWorldSubtitle(session, 'Newer');
		const newer = tree.current;
		tree.undo();
		setWorldSubtitle(session, 'Now');
		expect(tree.steps.map(({ id }) => id)).toEqual([0, newer, tree.current]);
		expect(tree.steps.map(({ id }) => id)).not.toContain(old);
	});
});

describe('what the undo tree says of others', () => {
	const BOB = { id: 'bob', name: 'Bob' };

	it('notes what someone else changed at the step the world stood at, with who and when, as no step of its own', () => {
		let clock = 100;
		const ada = world('ada');
		const bob = world('bob');
		synced(ada.doc, bob.doc);
		const tree = new UndoTree(ada.session.undo, {
			now: () => clock++,
			whoOf: (clients) => (clients.includes(bob.doc.clientID) ? BOB : undefined),
		});
		setWorldSubtitle(ada.session, 'Hers');
		const hers = tree.current;
		nameThing(bob.session, { id: 'b_1', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Bobland' });
		synced(ada.doc, bob.doc);
		const step = tree.steps.find(({ id }) => id === hers);
		expect(step?.at).toBe(100);
		expect(step?.others).toEqual([
			{ summary: { what: 'entity', how: 'added', name: 'Bobland' }, by: BOB, at: 101 },
		]);
		expect(tree.current).toBe(hers);
		expect(tree.steps).toHaveLength(2);

		// Going back on her own step leaves his name on the map.
		tree.undo();
		expect(held(ada.doc)).toContain('Bobland');
		expect(held(ada.doc)).not.toContain('Hers');
	});

	it('says no one made a change that only removes, which carries no writer', () => {
		const ada = world('ada');
		const bob = world('bob');
		nameThing(bob.session, { id: 'b_1', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Bobland' });
		synced(ada.doc, bob.doc);
		const asked: number[][] = [];
		const tree = new UndoTree(ada.session.undo, {
			whoOf: (clients) => {
				asked.push([...clients]);
				return clients.length > 0 ? BOB : undefined;
			},
		});
		removeEntity(bob.session, 'b_1');
		synced(ada.doc, bob.doc);
		expect(asked).toEqual([[]]);
		expect(tree.steps[0]?.others).toEqual([
			{
				summary: { what: 'entity', how: 'removed', name: undefined },
				by: undefined,
				at: undefined,
			},
		]);
		// The origin the change arrived with is passed on, for a room that says who sent it.
		const origins: unknown[] = [];
		const told = new UndoTree(createSession(ada.doc, 'ada').undo, {
			whoOf: (_clients, origin) => {
				origins.push(origin);
				return BOB;
			},
		});
		setWorldSubtitle(bob.session, 'His');
		synced(ada.doc, bob.doc);
		expect(origins).toEqual([REMOTE]);
		expect(told.steps[0]?.others.at(-1)?.by).toEqual(BOB);
	});

	it('keeps only the latest of many changes that arrive at one step', () => {
		const ada = world('ada');
		const bob = world('bob');
		synced(ada.doc, bob.doc);
		for (let count = 0; count < OTHERS_KEPT + 5; count++) {
			setWorldSubtitle(bob.session, `Subtitle ${count}`);
			synced(ada.doc, bob.doc);
		}
		expect(ada.tree.steps[0]?.others).toHaveLength(OTHERS_KEPT);
	});
});

/** Brings every world to hold what all of them hold: each sends to the first, which sends on to each. */
function allSynced(docs: readonly Y.Doc[]): void {
	const [hub, ...rest] = docs;
	if (!hub) return;
	for (const doc of rest) synced(hub, doc);
	for (const doc of rest) synced(hub, doc);
}

describe('the undo tree in a world several people edit', () => {
	it('moves through one person’s own steps alone: what the others made stays, and what another set last is not written over', () => {
		fc.assert(
			fc.property(fc.array(sharedMoveArb, { maxLength: 50 }), (moves) => {
				const worlds = Object.fromEntries(
					PEOPLE.map((person) => [person, world(person)]),
				) as Record<Person, ReturnType<typeof world>>;
				const docs = PEOPLE.map((person) => worlds[person].doc);
				allSynced(docs);
				/** Who last set each shared value by a change of their own, and to what. */
				const setBy = SHARED.map((): { who: Person; value: unknown } | undefined => undefined);
				let count = 0;
				for (const move of moves) {
					const { doc, session, tree } = worlds[move.who];
					const others = PEOPLE.filter((person) => person !== move.who);
					if (move.kind === 'own' || move.kind === 'shared') {
						count += 1;
						if (move.kind === 'own') (OWN[move.which] as Change)(session, count);
						else {
							const shared = SHARED[move.which] as (typeof SHARED)[number];
							const before = shared.read(doc);
							shared.write(session, count);
							if (shared.read(doc) !== before)
								setBy[move.which] = { who: move.who, value: shared.read(doc) };
						}
						allSynced(docs);
						continue;
					}
					const theirs = others.map((other) => ownIds(doc, other));
					if (move.kind === 'undo') tree.undo();
					else if (move.kind === 'redo') tree.redo();
					else if (move.kind === 'goTo') {
						const steps = tree.steps;
						tree.goTo((steps[move.pick % steps.length] as { id: number }).id);
					}
					allSynced(docs);
					expect(others.map((other) => ownIds(doc, other))).toEqual(theirs);
					SHARED.forEach((shared, which) => {
						const last = setBy[which];
						if (last && last.who !== move.who) expect(shared.read(doc)).toEqual(last.value);
						// Their own last word on it is theirs to go back on.
						else if (last) last.value = shared.read(doc);
					});
				}
				const [first, ...rest] = docs.map(held);
				for (const other of rest) expect(other).toBe(first);
				for (const { session } of Object.values(worlds))
					expect(session.undo.redoStack).toHaveLength(0);
			}),
			{ numRuns: RUNS },
		);
	});
});
