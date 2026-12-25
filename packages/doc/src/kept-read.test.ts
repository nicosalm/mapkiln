import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	describeEntity,
	drawRoute,
	InvalidCommandError,
	movePiece,
	movePoint,
	nameRoute,
	nameThing,
	paintPolity,
	paintStroke,
	paintTerritory,
	paintZone,
	placePiece,
	placePoint,
	removeEntity,
	removeRoute,
	renameEntity,
	reshapeZone,
	resizePeak,
	type Session,
	setLabelHidden,
	setSheetParts,
	setWorldSetting,
} from './commands';
import { writeDetails } from './details';
import { keepSame } from './kept-read';
import { readWorld } from './read';
import { square, WORLD_INIT } from './test-world';
import { createWorldDoc, ENTITY_KEYS, entitiesMap, featuresMap, layerOps } from './world';

const NOW = 0;
const PEAK = '12:-40:31';
const at = (k: number) => ({ x: k * 10_000, y: -k * 10_000 });

/** A world as read, with what could not be read in one order: a copy lists its records in another. */
function sorted(doc: Y.Doc) {
	const { quarantined, ...world } = readWorld(doc);
	return { ...world, quarantined: quarantined.toSorted((a, b) => (a.where < b.where ? -1 : 1)) };
}

/** The world as a reader that keeps nothing reads it: from a copy of the document. */
function readAfresh(doc: Y.Doc) {
	const copy = new Y.Doc();
	Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
	return sorted(copy);
}

/** Every kind of edit, on one of a few things (`k`), by whoever makes it. */
const EDITS: Record<string, (session: Session, k: number, id: string) => void> = {
	land: (session, k, id) =>
		paintStroke(session, {
			target: { layer: 'surface', value: k % 2 ? 'land' : 'water' },
			shape: [square(k * 10_000, 0)],
			corridorM: 0,
			roughness: 1,
			now: NOW,
			id,
		}),
	forest: (session, k, id) =>
		paintStroke(session, {
			target: { layer: 'cover', value: k % 2 ? 'forest' : null },
			shape: [square(k * 10_000, 0)],
			corridorM: 0,
			roughness: 1,
			now: NOW,
			id,
		}),
	seed: (session, k) =>
		nameThing(session, { id: `e_wood_${k}`, type: 'cover-area', seed: at(k), name: `Wood ${k}` }),
	polity: (session, k, id) =>
		paintPolity(session, {
			entityId: `e_realm_${k}`,
			classId: 'realm',
			name: `Realm ${k}`,
			color: k + 1,
			strokes: [{ id, shape: [square(k * 10_000, 0)] }],
			now: NOW,
		}),
	territory: (session, k, id) =>
		paintTerritory(session, {
			entityId: k === 0 ? null : `e_realm_${k}`,
			stroke: { id, shape: [square(0, k * 10_000)] },
			now: NOW,
		}),
	zone: (session, k, id) =>
		paintZone(session, {
			entityId: `e_zone_${k}`,
			featureId: `f_zone_${k}`,
			classId: 'area',
			name: `Zone ${k}`,
			strokes: [{ id, shape: [square(k * 10_000, 0)] }],
			now: NOW,
		}),
	reshape: (session, k, id) =>
		reshapeZone(session, {
			entityId: `e_zone_${k}`,
			stroke: { id, shape: [square(0, k * 10_000)] },
			adds: k % 2 === 0,
			now: NOW,
		}),
	town: (session, k) =>
		placePoint(session, {
			entityId: `e_town_${k}`,
			featureId: `f_town_${k}`,
			kind: 'settlement',
			classId: 'town',
			name: `Town ${k}`,
			at: at(k),
		}),
	move: (session, k, id) =>
		movePoint(session, { entityId: `e_town_${k}`, at: at(id.length + k * 2) }),
	piece: (session, k) =>
		placePiece(session, {
			entityId: `e_piece_${k}`,
			featureId: `f_piece_${k}`,
			classId: 'army',
			name: `Host ${k}`,
			at: at(k),
		}),
	carry: (session, k, id) => movePiece(session, { entityId: `e_piece_${k}`, at: at(id.length) }),
	road: (session, k) =>
		drawRoute(session, {
			featureId: `f_road_${k}`,
			classId: 'road',
			path: Float64Array.from([0, 0, k * 10_000, 20_000]),
			corridorM: 5_000,
			from: { point: `e_town_${k}` },
			...(k > 0 ? { to: { route: `f_road_${k - 1}` } } : {}),
		}),
	nameRoad: (session, k) =>
		nameRoute(session, { featureId: `f_road_${k}`, entityId: `e_road_${k}`, name: `Way ${k}` }),
	unroad: (session, k) => removeRoute(session, `f_road_${k}`),
	rename: (session, k, id) => renameEntity(session, { id: `e_town_${k}`, name: `Holt ${id}` }),
	describe: (session, k, id) =>
		describeEntity(session, { id: `e_wood_${k}`, description: [{ text: `As told in ${id}.` }] }),
	details: (session, k, id) =>
		writeDetails(session, {
			id: `e_town_${k}`,
			fields: { ruler: k % 2 ? { text: id } : undefined },
		}),
	flag: (session, k) =>
		writeDetails(session, {
			id: `e_realm_${k}`,
			flag: k % 2 ? { layout: 'quarters', first: 2, second: 'white', third: 'black' } : null,
		}),
	hide: (session, k) => setLabelHidden(session, { id: `e_town_${k}`, hidden: k % 2 === 0 }),
	remove: (session, k) => removeEntity(session, `e_town_${k}`),
	setting: (session, k) => setWorldSetting(session, { id: 'weather.rain', value: k / 10 }),
	peak: (session, k) => resizePeak(session, { peakId: PEAK, scale: 1 + k / 10, now: NOW }),
	sheet: (session, k) => setSheetParts(session, k % 2 ? ['title', 'frame'] : []),
	undo: (session) => session.undo.undo(),
	redo: (session) => session.undo.redo(),
	// What a client gone wrong might write: a name that is no record, a stroke that is none, a record's part.
	brokenName: ({ doc }, k) => entitiesMap(doc).set(`e_broken_${k}`, 'no record'),
	brokenStroke: ({ doc }, k) => layerOps(doc, 'surface').push([{ id: `s_broken_${k}` }]),
	brokenPart: ({ doc }, k) => {
		const feature = featuresMap(doc).get(`f_town_${k}`);
		if (feature instanceof Y.Map) feature.set('pos', new Uint8Array([9, 9]));
	},
};

function edit(session: Session, kind: string, k: number, id: string): void {
	try {
		EDITS[kind]?.(session, k, id);
	} catch (error) {
		// An edit to something that is not there, or is there already.
		if (!(error instanceof InvalidCommandError)) throw error;
	}
}

describe('a world read again after an edit', () => {
	it('is the world a fresh read gives, whatever was edited, and by whom', () => {
		const step = fc.record({
			kind: fc.constantFrom(...Object.keys(EDITS)),
			k: fc.integer({ min: 0, max: 2 }),
			/** Made by another person, and heard of over the network. */
			theirs: fc.boolean(),
			/** Whether the world is read after this edit, or only after a later one. */
			read: fc.boolean(),
		});
		fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 24 }), (steps) => {
				const mine = createSession(createWorldDoc(WORLD_INIT), 'me');
				const other = new Y.Doc();
				Y.applyUpdate(other, Y.encodeStateAsUpdate(mine.doc));
				const theirs = createSession(other, 'them');
				for (const [index, { kind, k, theirs: remote, read }] of steps.entries()) {
					edit(remote ? theirs : mine, kind, k, `s_${index}`);
					Y.applyUpdate(mine.doc, Y.encodeStateAsUpdate(other));
					Y.applyUpdate(other, Y.encodeStateAsUpdate(mine.doc));
					if (read) expect(sorted(mine.doc)).toStrictEqual(readAfresh(mine.doc));
				}
				expect(sorted(mine.doc)).toStrictEqual(readAfresh(mine.doc));
			}),
			{ numRuns: 150 },
		);
	});

	/** A world with two of everything. */
	function furnished(): Session {
		const session = createSession(createWorldDoc(WORLD_INIT), 'me');
		const kinds = ['land', 'forest', 'seed', 'polity', 'zone', 'town', 'piece', 'road', 'nameRoad'];
		for (const kind of kinds) for (const k of [0, 1]) edit(session, kind, k, `s_${kind}_${k}`);
		edit(session, 'setting', 1, 's_setting');
		edit(session, 'sheet', 1, 's_sheet');
		return session;
	}

	it('gives everything an edit did not touch as the very objects they were', () => {
		const session = furnished();
		const before = readWorld(session.doc);
		movePiece(session, { entityId: 'e_piece_1', at: at(9) });
		const after = readWorld(session.doc);
		expect(after.pieces).not.toBe(before.pieces);
		const same = ({ id }: { id: string }) => id !== 'e_piece_1';
		for (const [was, now] of [
			[before.pieces, after.pieces],
			[before.entities, after.entities],
		] as const) {
			expect(now).toHaveLength(was.length);
			for (const [k, record] of now.entries()) expect(record === was[k]).toBe(same(record));
		}
		const { pieces: _, entities: __, quarantined: ___, ...rest } = after;
		for (const [part, value] of Object.entries(rest)) {
			expect(value, part).toBe(before[part as keyof typeof rest]);
		}
	});

	it('gives the names as they were after a stroke, and the strokes before it', () => {
		const session = furnished();
		const before = readWorld(session.doc);
		edit(session, 'land', 1, 's_more');
		const after = readWorld(session.doc);
		expect(after.entities).toBe(before.entities);
		expect(after.points).toBe(before.points);
		expect(after.layers.cover).toBe(before.layers.cover);
		expect(after.layers.surface.slice(0, -1)).toEqual(before.layers.surface);
		for (const [k, op] of before.layers.surface.entries()) {
			expect(after.layers.surface[k]).toBe(op);
		}
	});

	it('reads a record that stands in two layers by the rules of each', () => {
		const { doc } = createSession(createWorldDoc(WORLD_INIT), 'me');
		edit(createSession(doc, 'me'), 'land', 1, 's_land');
		const record = layerOps(doc, 'surface').get(0);
		layerOps(doc, 'relief').push([record]);
		const { layers, quarantined } = readWorld(doc);
		expect(layers.surface).toHaveLength(1);
		expect(layers.relief).toEqual([]);
		expect(quarantined.map(({ where }) => where)).toEqual(['paint/relief/ops/0']);
	});

	it('is up to date where it is read in the middle of a change, or by whoever hears of one', () => {
		const session = furnished();
		const nameOf = () => readWorld(session.doc).entities.find(({ id }) => id === 'e_town_0')?.name;
		expect(nameOf()).toBe('Town 0');
		const town = entitiesMap(session.doc).get('e_town_0') as Y.Map<unknown>;
		session.doc.transact(() => {
			town.set(ENTITY_KEYS.name, 'Holt');
			expect(nameOf()).toBe('Holt');
			town.set(ENTITY_KEYS.name, 'Wick');
		});
		expect(nameOf()).toBe('Wick');
		// A change made in answer to another: heard of the first, the world already holds the second.
		const heard: (string | undefined)[] = [];
		town.observe(() => {
			if (town.get(ENTITY_KEYS.name) === 'Ash') town.set(ENTITY_KEYS.name, 'Ashford');
		});
		session.doc.on('update', () => heard.push(nameOf()));
		town.set(ENTITY_KEYS.name, 'Ash');
		expect(heard).toEqual(['Ashford', 'Ashford']);
	});
});

describe('what stays the same between two reads', () => {
	it('tells a path by every number in it, and a record by the names in it', () => {
		const path = Float64Array.of(0, 0, 10, 20);
		expect(keepSame(path, Float64Array.of(0, 0, 10, 20))).toBe(path);
		const redrawn = Float64Array.of(0, 0, 10, 30);
		expect(keepSame(path, redrawn)).toBe(redrawn);
		expect(keepSame({ from: undefined }, { to: undefined })).toStrictEqual({ to: undefined });
	});

	it('is the value read last, with every part that equals one before given as that part', () => {
		const leaf = fc.oneof(
			fc.integer({ min: 0, max: 2 }),
			fc.constantFrom('a', 'b', undefined, null, true),
			fc.array(fc.integer({ min: 0, max: 1 }), { maxLength: 3 }).map((v) => Float64Array.from(v)),
		);
		const { value } = fc.letrec((tie) => ({
			value: fc.oneof({ maxDepth: 3 }, leaf, tie('list'), tie('records'), tie('record')),
			list: fc.array(tie('value'), { maxLength: 3 }),
			record: fc.dictionary(fc.constantFrom('x', 'y', 'z'), tie('value'), {
				maxKeys: 3,
				noNullPrototype: true,
			}),
			records: fc.uniqueArray(
				fc.record(
					{ id: fc.constantFrom('p', 'q', 'r'), of: tie('value') },
					{ noNullPrototype: true },
				),
				{
					selector: ({ id }) => id,
					maxLength: 3,
				},
			),
		}));
		fc.assert(
			fc.property(value, fc.clone(value, 2), (was, [now, copy]) => {
				expect(keepSame(was, now)).toStrictEqual(copy);
				expect(keepSame(now, copy)).toBe(now);
			}),
			{ numRuns: 2_000 },
		);
	});
});
