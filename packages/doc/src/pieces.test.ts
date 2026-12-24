import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	InvalidCommandError,
	movePiece,
	type NewPiece,
	paintPolity,
	placePiece,
	removeEntity,
	setPieceLook,
} from './commands';
import { writeDetails } from './details';
import { readWorld } from './read';
import { square, WORLD_INIT } from './test-world';
import { createWorldDoc, ENTITY_KEYS, entitiesMap, featuresMap } from './world';

const NOW = 1_700_000_000_000;
const HOST: NewPiece = {
	entityId: 'e_host',
	featureId: 'f_host',
	classId: 'army',
	name: 'Second Host',
	at: { x: 40_000, y: -20_000 },
};

function world() {
	const doc = createWorldDoc(WORLD_INIT);
	const session = createSession(doc, 'user_a');
	paintPolity(session, {
		entityId: 'e_west',
		classId: 'realm',
		name: 'Westmark',
		color: 1,
		strokes: [{ id: 'op_west', shape: [square(0, 0)] }],
		now: NOW,
	});
	return { doc, session };
}
const belongs = { field: 'allegiance', polity: 'e_west' };

describe('pieces', () => {
	it('are put down with their name and allegiance as one undo step, and read back', () => {
		const { doc, session } = world();
		const before = session.undo.undoStack.length;
		placePiece(session, { ...HOST, belongs });
		expect(session.undo.undoStack.length).toBe(before + 1);
		const read = readWorld(doc);
		expect(read.quarantined).toEqual([]);
		expect(read.pieces).toEqual([{ id: 'e_host', classId: 'army', x: 40_000, y: -20_000 }]);
		expect(read.entities.find(({ id }) => id === 'e_host')).toMatchObject({
			type: 'piece',
			name: 'Second Host',
			fields: { allegiance: { entity: 'e_west', name: 'Westmark' } },
		});
		session.undo.undo();
		expect(readWorld(doc).pieces).toEqual([]);
		expect(readWorld(doc).quarantined).toEqual([]);
	});

	it('are moved by one undo step, and by none to where they stand', () => {
		const { doc, session } = world();
		placePiece(session, HOST);
		const before = session.undo.undoStack.length;
		movePiece(session, { entityId: 'e_host', at: HOST.at });
		expect(session.undo.undoStack.length).toBe(before);
		movePiece(session, { entityId: 'e_host', at: { x: 0, y: 10 } });
		expect(session.undo.undoStack.length).toBe(before + 1);
		expect(readWorld(doc).pieces[0]).toMatchObject({ x: 0, y: 10 });
	});

	it('are refused where they cannot stand or belong, and nothing of them is written', () => {
		const { doc, session } = world();
		const refused: [string, () => void][] = [
			['beyond the edge', () => placePiece(session, { ...HOST, at: { x: 9e9, y: 0 } })],
			['no name', () => placePiece(session, { ...HOST, name: '  ' })],
			['no class', () => placePiece(session, { ...HOST, classId: '' })],
			[
				'no such realm',
				() => placePiece(session, { ...HOST, belongs: { field: 'allegiance', polity: 'e_gone' } }),
			],
			['none to move', () => movePiece(session, { entityId: 'e_west', at: HOST.at })],
		];
		const before = JSON.stringify(doc.toJSON());
		for (const [why, act] of refused) expect(act, why).toThrow(InvalidCommandError);
		expect(JSON.stringify(doc.toJSON())).toBe(before);
	});

	it('stay when their realm is removed, naming it as it was, and go whole when removed', () => {
		const { doc, session } = world();
		placePiece(session, { ...HOST, belongs });
		removeEntity(session, 'e_west');
		const read = readWorld(doc);
		expect(read.pieces).toHaveLength(1);
		expect(read.entities[0]?.fields).toEqual({
			allegiance: { entity: 'e_west', name: 'Westmark' },
		});
		removeEntity(session, 'e_host');
		expect(featuresMap(doc).has('f_host')).toBe(false);
		expect(readWorld(doc)).toMatchObject({ pieces: [], entities: [], quarantined: [] });
	});

	it('change class and tone with their Details, a tone only a piece’s to have', () => {
		const { doc, session } = world();
		placePiece(session, HOST);
		writeDetails(session, {
			id: 'e_host',
			becomes: { kind: 'piece', classId: 'dragon' },
			tone: 'dark',
		});
		expect(readWorld(doc).pieces[0]).toMatchObject({ classId: 'dragon', tone: 'dark' });
		expect(() => writeDetails(session, { id: 'e_west', tone: 'dark' })).toThrow(
			InvalidCommandError,
		);
	});

	it('are quarantined by themselves where their records are broken, and never break the read', () => {
		const { doc, session } = world();
		placePiece(session, HOST);
		placePiece(session, { ...HOST, entityId: 'e_two', featureId: 'f_two', name: 'Two' });
		(featuresMap(doc).get('f_two') as Y.Map<unknown>).set('pos', 'nowhere');
		(entitiesMap(doc).get('e_host') as Y.Map<unknown>).set(ENTITY_KEYS.tone, 'mauve');
		const read = readWorld(doc);
		expect(read.pieces.map(({ id }) => id)).toEqual(['e_host']);
		expect(read.pieces[0]?.tone).toBeUndefined();
		expect(read.quarantined.map(({ where }) => where)).toEqual(
			expect.arrayContaining(['features/f_two', 'entities/e_two', 'entities/e_host/tone']),
		);
	});

	it('come out alike for everyone, whatever several people do to them at once', () => {
		const act = fc.record({
			who: fc.nat(2),
			what: fc.constantFrom('move', 'remove', 'undo', 'tone', 'sync', 'place'),
			x: fc.integer({ min: -300, max: 300 }),
			n: fc.nat(3),
		});
		fc.assert(
			fc.property(fc.array(act, { maxLength: 24 }), (acts) => {
				const { doc } = world();
				const people = [0, 1, 2].map((n) => {
					const own = new Y.Doc();
					Y.applyUpdate(own, Y.encodeStateAsUpdate(doc));
					return createSession(own, `user_${n}`);
				});
				const share = () => {
					for (const a of people)
						for (const b of people) if (a !== b) Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
				};
				for (const { who, what, x, n } of acts) {
					const session = people[who];
					if (!session) continue;
					const id = `e_${n}`;
					const at = { x: x * 1000, y: 0 };
					try {
						if (what === 'place')
							placePiece(session, { ...HOST, entityId: id, featureId: `f_${n}`, at, belongs });
						if (what === 'move') movePiece(session, { entityId: id, at });
						if (what === 'remove') removeEntity(session, id);
						if (what === 'tone') writeDetails(session, { id, tone: x > 0 ? 'light' : 'dark' });
						if (what === 'undo') session.undo.undo();
						if (what === 'sync') share();
					} catch (error) {
						if (!(error instanceof InvalidCommandError)) throw error;
					}
				}
				share();
				share();
				const [first, ...rest] = people.map((session) => readWorld(session.doc));
				for (const read of rest) {
					expect(read.pieces).toEqual(first?.pieces);
					expect(read.entities).toEqual(first?.entities);
				}
			}),
			{ numRuns: 60 },
		);
	});
});

describe('how pieces are made', () => {
	it('is the world’s own, one undo step, and reads as figures where it is one this app lacks', () => {
		const { doc, session } = world();
		const before = session.undo.undoStack.length;
		setPieceLook(session, 'carved');
		expect(session.undo.undoStack.length).toBe(before);
		setPieceLook(session, 'token');
		expect(readWorld(doc).pieceLook).toBe('token');
		expect(() => setPieceLook(session, 'inflatable')).toThrow(InvalidCommandError);
		doc.getMap('meta').set('pieceLook', 'inflatable');
		expect(readWorld(doc).pieceLook).toBe('carved');
	});
});
