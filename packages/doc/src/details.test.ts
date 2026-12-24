import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
	createSession,
	drawRoute,
	type FeatureClass,
	InvalidCommandError,
	nameRoute,
	placePoint,
	removeEntity,
	removeRoute,
	renameEntity,
	type Session,
} from './commands';
import {
	defineField,
	type FieldValue,
	MAX_FIELD_TEXT_LENGTH,
	removeField,
	writeDetails,
} from './details';
import { readWorld } from './read';
import { MAX_DESCRIPTION_LENGTH } from './schema';
import { WORLD_INIT } from './test-world';
import { createWorldDoc, ENTITY_KEYS, entitiesMap } from './world';

const setField = (
	session: Session,
	{ id, field, value }: { id: string; field: string; value?: FieldValue },
) => writeDetails(session, { id, fields: { [field]: value } });

const town = (id: string, name: string, x: number) => ({
	entityId: id,
	featureId: `f_${id}`,
	kind: 'settlement' as const,
	classId: 'town',
	name,
	at: { x, y: 0 },
});

function world() {
	const doc = createWorldDoc(WORLD_INIT);
	const session = createSession(doc, 'user_a');
	placePoint(session, town('e_holt', 'Holt', 100_000));
	placePoint(session, town('e_wick', 'Wick', 300_000));
	return { doc, session };
}

const fieldsOf = (doc: ReturnType<typeof world>['doc'], id: string) =>
	readWorld(doc).entities.find((entity) => entity.id === id)?.fields;

describe('a named thing’s fields', () => {
	it('sets a field as one undo step, none where it reads as it did, and none left once emptied', () => {
		const { doc, session } = world();
		const steps = session.undo.undoStack.length;
		setField(session, { id: 'e_holt', field: 'population', value: { number: 1200 } });
		expect(fieldsOf(doc, 'e_holt')).toEqual({ population: { number: 1200 } });
		expect(session.undo.undoStack.length).toBe(steps + 1);
		setField(session, { id: 'e_holt', field: 'population', value: { number: 1200 } });
		expect(session.undo.undoStack.length).toBe(steps + 1);
		setField(session, { id: 'e_holt', field: 'ruler', value: { text: '  Lady Wren  ' } });
		expect(fieldsOf(doc, 'e_holt')?.ruler).toEqual({ text: 'Lady Wren' });
		setField(session, { id: 'e_holt', field: 'ruler', value: { text: '   ' } });
		setField(session, { id: 'e_holt', field: 'population' });
		expect(fieldsOf(doc, 'e_holt')).toBeUndefined();
		expect(
			(entitiesMap(doc).get('e_holt') as { has: (key: string) => boolean }).has(ENTITY_KEYS.fields),
		).toBe(false);
		session.undo.undo();
		expect(fieldsOf(doc, 'e_holt')).toEqual({ population: { number: 1200 } });
	});

	it('points a field at another named thing, keeping the name it bore once that thing is gone', () => {
		const { doc, session } = world();
		setField(session, {
			id: 'e_wick',
			field: 'partOf',
			value: { entity: 'e_holt', name: 'Holt' },
		});
		removeEntity(session, 'e_holt');
		expect(fieldsOf(doc, 'e_wick')?.partOf).toEqual({ entity: 'e_holt', name: 'Holt' });
	});

	// Regression: a field kept the name its thing bore when chosen, not the one it bore as it went.
	it('keeps the name a thing bore as it went, after it was renamed', () => {
		const { doc, session } = world();
		setField(session, {
			id: 'e_wick',
			field: 'partOf',
			value: { entity: 'e_holt', name: 'Holt' },
		});
		renameEntity(session, { id: 'e_holt', name: 'Holtby' });
		removeEntity(session, 'e_holt');
		expect(fieldsOf(doc, 'e_wick')?.partOf).toEqual({ entity: 'e_holt', name: 'Holtby' });
	});

	it('refuses words too long for a field, a field pointing at its own thing, and a thing that is not there', () => {
		const { session } = world();
		const long = { text: 'x'.repeat(MAX_FIELD_TEXT_LENGTH + 1) };
		expect(() => setField(session, { id: 'e_holt', field: 'ruler', value: long })).toThrow(
			InvalidCommandError,
		);
		expect(() =>
			setField(session, {
				id: 'e_holt',
				field: 'partOf',
				value: { entity: 'e_holt', name: 'Holt' },
			}),
		).toThrow(InvalidCommandError);
		expect(() =>
			setField(session, { id: 'e_none', field: 'ruler', value: { text: 'Wren' } }),
		).toThrow(InvalidCommandError);
	});

	it('reads a value gone wrong as none, and says so, keeping the rest', () => {
		const { doc, session } = world();
		setField(session, { id: 'e_holt', field: 'ruler', value: { text: 'Wren' } });
		const record = (entitiesMap(doc).get('e_holt') as { get: (key: string) => unknown }).get(
			ENTITY_KEYS.fields,
		) as {
			set: (key: string, value: unknown) => void;
		};
		doc.transact(() => record.set('population', { number: 'many' }));
		const read = readWorld(doc);
		expect(read.entities.find((entity) => entity.id === 'e_holt')?.fields).toEqual({
			ruler: { text: 'Wren' },
		});
		expect(read.quarantined).toContainEqual({
			where: 'entities/e_holt/fields/population',
			reason: 'Expected a field value',
		});
	});

	it('reads back whatever was last written to each field, however the edits run', () => {
		const value: fc.Arbitrary<FieldValue | undefined> = fc.oneof(
			fc.constant(undefined),
			fc.string({ minLength: 1, maxLength: 20 }).map((text) => ({ text })),
			fc.integer({ min: -1e9, max: 1e9 }).map((number) => ({ number })),
			fc.constant({ entity: 'e_wick', name: 'Wick' }),
		);
		const edit = fc.record({ field: fc.constantFrom('population', 'ruler', 'partOf'), value });
		fc.assert(
			fc.property(fc.array(edit, { maxLength: 12 }), (edits) => {
				const { doc, session } = world();
				const expected: Record<string, FieldValue> = {};
				for (const { field, value: written } of edits) {
					setField(session, { id: 'e_holt', field, value: written });
					const kept = written && 'text' in written ? { text: written.text.trim() } : written;
					if (kept && !('text' in kept && kept.text === '')) expected[field] = kept;
					else delete expected[field];
				}
				expect(fieldsOf(doc, 'e_holt') ?? {}).toEqual(expected);
			}),
		);
	});
});

describe('a thing’s Details written at once', () => {
	it('writes its fields and description as one undo step, and nothing where it reads as it did', () => {
		const { doc, session } = world();
		const steps = session.undo.undoStack.length;
		const details = {
			id: 'e_holt',
			fields: { population: { number: 1200 }, ruler: { text: 'Lady Wren' } },
			description: [{ text: 'A port.' }],
		};
		writeDetails(session, details);
		const holt = readWorld(doc).entities.find(({ id }) => id === 'e_holt');
		expect(holt?.fields).toEqual(details.fields);
		expect(holt?.description).toEqual(details.description);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		writeDetails(session, details);
		expect(session.undo.undoStack.length).toBe(steps + 1);
	});

	it('writes everything or, where anything does not fit, nothing', () => {
		const fits = fc.oneof(
			fc.constant(undefined),
			fc.string({ minLength: 1, maxLength: 20 }).map((text): FieldValue => ({ text })),
			fc.integer({ min: -1e6, max: 1e6 }).map((number): FieldValue => ({ number })),
		);
		const misfit = fc.constantFrom<FieldValue>(
			{ text: 'x'.repeat(MAX_FIELD_TEXT_LENGTH + 1) },
			{ entity: 'e_holt', name: 'Holt' },
		);
		const value = fc.oneof({ arbitrary: fits, weight: 4 }, { arbitrary: misfit, weight: 1 });
		const fields = fc.dictionary(fc.constantFrom('population', 'ruler', 'aka', 'partOf'), value);
		const description = fc.option(
			fc.oneof(
				fc.constant([{ text: 'A port.' }]),
				fc.constant([{ text: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) }]),
			),
			{ nil: undefined },
		);
		fc.assert(
			fc.property(fields, description, (values, words) => {
				const { doc, session } = world();
				const before = readWorld(doc).entities.find(({ id }) => id === 'e_holt');
				try {
					writeDetails(session, { id: 'e_holt', fields: values, description: words });
				} catch (error) {
					expect(error).toBeInstanceOf(InvalidCommandError);
					expect(readWorld(doc).entities.find(({ id }) => id === 'e_holt')).toEqual(before);
					return;
				}
				const after = readWorld(doc).entities.find(({ id }) => id === 'e_holt');
				for (const [field, written] of Object.entries(values)) {
					const kept = written && 'text' in written ? { text: written.text.trim() } : written;
					const shown = kept && 'text' in kept && kept.text === '' ? undefined : kept;
					expect(after?.fields?.[field]).toEqual(shown);
				}
			}),
		);
	});
});

describe('the fields a world defines for itself', () => {
	it('defines one for every thing of a type, and removing it takes its values with it, each one undo step', () => {
		const { doc, session } = world();
		defineField(session, {
			id: 'fd_guild',
			label: ' Guild ',
			type: 'text',
			scope: { type: 'settlement' },
		});
		expect(readWorld(doc).customFields).toEqual([
			{ id: 'fd_guild', label: 'Guild', type: 'text', scope: { type: 'settlement' } },
		]);
		setField(session, { id: 'e_holt', field: 'fd_guild', value: { text: 'Millers' } });
		const steps = session.undo.undoStack.length;
		removeField(session, 'fd_guild');
		expect(readWorld(doc).customFields).toEqual([]);
		expect(fieldsOf(doc, 'e_holt')).toBeUndefined();
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(fieldsOf(doc, 'e_holt')).toEqual({ fd_guild: { text: 'Millers' } });
	});

	it('defines one for a single thing, or for every thing of a class', () => {
		const { doc, session } = world();
		defineField(session, {
			id: 'fd_motto',
			label: 'Motto',
			type: 'text',
			scope: { entity: 'e_holt' },
		});
		defineField(session, {
			id: 'fd_age',
			label: 'Age',
			type: 'number',
			scope: { type: 'cover-area', classId: 'forest' },
		});
		expect(readWorld(doc).customFields.map(({ scope }) => scope)).toEqual([
			{ type: 'cover-area', classId: 'forest' },
			{ entity: 'e_holt' },
		]);
	});

	// Regression: a field asked of one thing alone outlived it, out of reach and counted against the world's fields.
	it('takes a field asked of one thing alone away with that thing, as one undo step', () => {
		const { doc, session } = world();
		defineField(session, {
			id: 'fd_motto',
			label: 'Motto',
			type: 'text',
			scope: { entity: 'e_holt' },
		});
		defineField(session, {
			id: 'fd_guild',
			label: 'Guild',
			type: 'text',
			scope: { type: 'settlement' },
		});
		const steps = session.undo.undoStack.length;
		removeEntity(session, 'e_holt');
		expect(readWorld(doc).customFields.map(({ id }) => id)).toEqual(['fd_guild']);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(
			readWorld(doc)
				.customFields.map(({ id }) => id)
				.sort(),
		).toEqual(['fd_guild', 'fd_motto']);
	});

	// Regression: deleting a named route left its own fields behind, out of reach and counted.
	it('takes a field asked of one route alone away with that route', () => {
		const { doc, session } = world();
		drawRoute(session, {
			featureId: 'f_road',
			classId: 'road',
			path: Float64Array.from([0, 0, 50_000, 20_000]),
			corridorM: 2_000,
		});
		nameRoute(session, { featureId: 'f_road', entityId: 'e_road', name: 'King’s Road' });
		defineField(session, {
			id: 'fd_toll',
			label: 'Toll',
			type: 'number',
			scope: { entity: 'e_road' },
		});
		const steps = session.undo.undoStack.length;
		removeRoute(session, 'f_road');
		expect(readWorld(doc).customFields).toEqual([]);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(readWorld(doc).customFields.map(({ id }) => id)).toEqual(['fd_toll']);
	});

	it('refuses a field with no label', () => {
		const { session } = world();
		expect(() =>
			defineField(session, {
				id: 'fd_x',
				label: '  ',
				type: 'text',
				scope: { type: 'settlement' },
			}),
		).toThrow(InvalidCommandError);
	});

	const holtOf = (doc: Y.Doc) => {
		const { entities, points, quarantined } = readWorld(doc);
		expect(quarantined).toEqual([]);
		const own = ({ id }: { id: string }) => id === 'e_holt';
		return { entity: entities.find(own), point: points.find(own) };
	};

	it('renames a town and makes it a city together with its fields, in one undo step', () => {
		const { doc, session } = world();
		drawRoute(session, {
			featureId: 'f_road',
			classId: 'road',
			path: Float64Array.from([100_000, 0, 300_000, 0]),
			corridorM: 10_000,
			from: { point: 'e_holt' },
			to: { point: 'e_wick' },
		});
		const before = holtOf(doc);
		const { routes } = readWorld(doc);
		const steps = session.undo.undoStack.length;
		writeDetails(session, {
			id: 'e_holt',
			name: '  Holtbury ',
			becomes: { kind: 'settlement', classId: 'city' },
			fields: { population: { number: 90_000 } },
		});
		expect(holtOf(doc)).toEqual({
			entity: { ...before.entity, name: 'Holtbury', fields: { population: { number: 90_000 } } },
			point: { ...before.point, classId: 'city' },
		});
		// The road still leads to it.
		expect(readWorld(doc).routes).toEqual(routes);
		expect(session.undo.undoStack.length).toBe(steps + 1);
		session.undo.undo();
		expect(holtOf(doc)).toEqual(before);
	});

	it('makes a town a landmark and a town again, keeping what its Details hold', () => {
		const { doc, session } = world();
		writeDetails(session, { id: 'e_holt', fields: { population: { number: 1200 } } });
		const before = holtOf(doc);
		writeDetails(session, { id: 'e_holt', becomes: { kind: 'site', classId: 'landmark' } });
		expect(holtOf(doc)).toEqual({
			entity: { ...before.entity, type: 'site' },
			point: { ...before.point, kind: 'site', classId: 'landmark' },
		});
		writeDetails(session, { id: 'e_holt', becomes: { kind: 'settlement', classId: 'town' } });
		expect(holtOf(doc)).toEqual(before);
	});

	it('changes nothing where any of the name, the class or a field does not fit', () => {
		const { doc, session } = world();
		const before = holtOf(doc);
		const fits = {
			id: 'e_holt',
			name: 'Holtbury',
			becomes: { kind: 'settlement', classId: 'city' } as FeatureClass,
			fields: { ruler: { text: 'Lady Wren' } },
		};
		for (const misfit of [
			{ name: '   ' },
			{ becomes: { kind: 'settlement', classId: '' } as FeatureClass },
			{ becomes: { kind: 'route', classId: 'road' } as FeatureClass },
			{ fields: { ruler: { text: 'x'.repeat(MAX_FIELD_TEXT_LENGTH + 1) } } },
		]) {
			expect(() => writeDetails(session, { ...fits, ...misfit })).toThrow(InvalidCommandError);
			expect(holtOf(doc)).toEqual(before);
		}
	});

	it('reads as one of the two where two people change what a place is at once', () => {
		const { doc, session } = world();
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		writeDetails(session, { id: 'e_holt', becomes: { kind: 'settlement', classId: 'city' } });
		writeDetails(createSession(other, 'user_b'), {
			id: 'e_holt',
			becomes: { kind: 'site', classId: 'landmark' },
		});
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
		const { entity, point } = holtOf(doc);
		expect(holtOf(other)).toEqual({ entity, point });
		expect([
			['settlement', 'settlement', 'city'],
			['site', 'site', 'landmark'],
		]).toContainEqual([entity?.type, point?.kind, point?.classId]);
	});
});
