// What a named thing's Details holds beside its name and its description (PLAN D139, DATA_MODEL
// §4.4): a value for each of its fields, and the fields a world defines for itself. The fields a
// pack offers each kind of thing are pack data (`@map/packs`); a world adds its own, for one named
// thing, for every thing of a class (every forest), or for every thing of a type (every settlement).
import { PIECE, type PieceTone } from '@map/engine';
import * as Y from 'yjs';
import { z } from 'zod';
import {
	checkedDescription,
	classChange,
	describesAnew,
	entityOf,
	type FeatureClass,
	InvalidCommandError,
	type Session,
	validId,
	validName,
	writeDescription,
} from './commands';
import type { Quarantined } from './read';
import {
	ColorSchema,
	type DescriptionPart,
	type Flag,
	FlagSchema,
	MAX_CLASS_ID_LENGTH,
	MAX_ID_LENGTH,
	MAX_NAME_LENGTH,
	NameTextSchema,
	PieceToneSchema,
} from './schema';
import { ENTITY_KEYS, entitiesMap, fieldDefsMap, POLITY } from './world';

/** The most a field's words may run to: a line, not a page (a description is for pages). */
export const MAX_FIELD_TEXT_LENGTH = 200;
export const MAX_FIELD_LABEL_LENGTH = 40;
/** The most fields a world defines for itself, which every Details it reaches lists. */
export const MAX_CUSTOM_FIELDS = 50;

/**
 * A field's value: words, a number, or another named thing by its id, with the name it bore when
 * it was chosen, which stands in once that thing is gone, as a mention's does.
 */
export type FieldValue = { text: string } | { number: number } | { entity: string; name: string };

/** Read with the parts this app knows: any others a newer app wrote are passed by. */
export const FieldValueSchema = z.union([
	z.object({ text: z.string().min(1).max(MAX_FIELD_TEXT_LENGTH) }),
	z.object({ number: z.number().refine(Number.isFinite, 'Expected a finite number') }),
	z.object({ entity: z.string().min(1).max(MAX_ID_LENGTH), name: NameTextSchema }),
]);

/** The types of field a world may define for itself. */
export const CUSTOM_FIELD_TYPES = ['text', 'number'] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** Which named things a field the world defined is asked of. */
export type FieldScope = { entity: string } | { type: string; classId?: string };

export interface CustomField {
	id: string;
	label: string;
	type: CustomFieldType;
	scope: FieldScope;
}

const FieldScopeSchema = z.union([
	z.object({ entity: z.string().min(1).max(MAX_ID_LENGTH) }),
	z.object({
		type: z.string().min(1).max(MAX_CLASS_ID_LENGTH),
		classId: z.string().min(1).max(MAX_CLASS_ID_LENGTH).optional(),
	}),
]);

const CustomFieldSchema = z.looseObject({
	label: z.string().trim().min(1).max(MAX_FIELD_LABEL_LENGTH),
	type: z.enum(CUSTOM_FIELD_TYPES),
	scope: FieldScopeSchema,
});

/** A named thing's field values, by field id; a value gone wrong reads as none and is said to be. */
export function readFieldValues(
	raw: unknown,
	where: string,
	quarantined: Quarantined[],
): Record<string, FieldValue> | undefined {
	if (raw === undefined) return undefined;
	if (!(raw instanceof Y.Map)) {
		quarantined.push({ where, reason: 'Expected a record of fields' });
		return undefined;
	}
	const values: Record<string, FieldValue> = {};
	for (const [field, value] of [...raw.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
		const parsed = FieldValueSchema.safeParse(value);
		if (parsed.success && validId(field)) values[field] = parsed.data;
		else quarantined.push({ where: `${where}/${field}`, reason: 'Expected a field value' });
	}
	return Object.keys(values).length > 0 ? values : undefined;
}

/** The fields the world defines for itself, by id, so every client lists them alike. */
export function readCustomFields(doc: Y.Doc, quarantined: Quarantined[]): CustomField[] {
	const fields: CustomField[] = [];
	fieldDefsMap(doc).forEach((raw, id) => {
		const parsed = CustomFieldSchema.safeParse(raw instanceof Y.Map ? raw.toJSON() : raw);
		if (!parsed.success || !validId(id)) {
			quarantined.push({ where: `fieldDefs/${id}`, reason: 'Expected a field' });
			return;
		}
		const { label, type, scope } = parsed.data;
		fields.push({ id, label, type, scope });
	});
	return fields.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A value as it is kept: words trimmed, and none where nothing is left of them. */
function keptValue(value: FieldValue | undefined): FieldValue | undefined {
	if (!value) return undefined;
	if ('text' in value) {
		const text = value.text.trim();
		return text ? { text } : undefined;
	}
	if ('entity' in value) return { entity: value.entity, name: value.name.trim() };
	return value;
}

/** What a thing's Details are edited to. What is left out stays as it is. */
export interface DetailsChange {
	id: string;
	name?: string;
	/** What a place or a route becomes: a village a town, a road a trail. */
	becomes?: FeatureClass;
	/** What a piece is made in while it belongs to no polity. */
	tone?: PieceTone;
	/** The flag a polity is given, or null to take its flag away. */
	flag?: Flag | null;
	/** A polity's color, by its number among those a style lists, which its flag's first follows. */
	color?: number;
	/** A value for each field that changes, or none for a field that is cleared. */
	fields?: Readonly<Record<string, FieldValue | undefined>>;
	description?: readonly DescriptionPart[];
}

/**
 * Writes a thing's Details at once, as one undo step. Everything is checked before anything is
 * written, so a value that does not fit leaves the thing as it was.
 */
export function writeDetails(
	session: Session,
	{ id, name, becomes, tone, flag, color, fields = {}, description }: DetailsChange,
): void {
	const entity = entityOf(session.doc, id);
	const named = name === undefined ? undefined : validName(name);
	const renames = named !== undefined && named !== entity.get(ENTITY_KEYS.name);
	const reclass = becomes && classChange(session.doc, id, becomes);
	if (tone !== undefined) checkTone(entity, tone);
	const retones = tone !== undefined && tone !== entity.get(ENTITY_KEYS.tone);
	const flies = flag === undefined ? undefined : flagChange(entity, flag);
	if (color !== undefined) checkColor(entity, color);
	const recolors = color !== undefined && color !== entity.get(ENTITY_KEYS.color);
	const values = Object.entries(fields)
		.map(([field, value]) => [field, checkedFieldValue(id, field, value)] as const)
		.filter(([field, kept]) => fieldChanges(entity, field, kept));
	const parts = description && checkedDescription(description);
	const describes = parts !== undefined && describesAnew(entity, parts);
	if (![values.length > 0, describes, renames, reclass, retones, flies, recolors].some(Boolean)) {
		return;
	}
	session.doc.transact(() => {
		if (renames) entity.set(ENTITY_KEYS.name, named);
		reclass?.();
		if (retones) entity.set(ENTITY_KEYS.tone, tone);
		flies?.();
		if (recolors) entity.set(ENTITY_KEYS.color, color);
		for (const [field, kept] of values) writeField(entity, field, kept);
		if (describes) writeDescription(entity, parts);
	}, session.origin);
}

/** Only a piece is made in a tone: throws for anything else, or for a tone there is not. */
function checkTone(entity: Y.Map<unknown>, tone: PieceTone): void {
	if (entity.get(ENTITY_KEYS.type) !== PIECE || !PieceToneSchema.safeParse(tone).success) {
		throw new InvalidCommandError('That tone does not fit');
	}
}

/** What gives a thing a flag or takes it away, or nothing where that changes nothing: throws where it cannot have that flag. */
function flagChange(entity: Y.Map<unknown>, flag: Flag | null): (() => void) | undefined {
	if (entity.get(ENTITY_KEYS.type) !== POLITY)
		throw new InvalidCommandError('Only a polity has a flag');
	const now = entity.get(ENTITY_KEYS.flag);
	if (flag === null) return now === undefined ? undefined : () => entity.delete(ENTITY_KEYS.flag);
	const parsed = FlagSchema.safeParse(flag);
	if (!parsed.success) throw new InvalidCommandError('That flag cannot be made');
	const kept = FlagSchema.safeParse(now);
	if (kept.success && JSON.stringify(kept.data) === JSON.stringify(parsed.data)) return undefined;
	return () => entity.set(ENTITY_KEYS.flag, parsed.data);
}

function checkColor(entity: Y.Map<unknown>, color: number): void {
	if (entity.get(ENTITY_KEYS.type) !== POLITY || !ColorSchema.safeParse(color).success) {
		throw new InvalidCommandError('That color does not fit');
	}
}

/** A field's value as it is kept, once it is found to fit: throws where it does not. */
function checkedFieldValue(id: string, field: string, value?: FieldValue): FieldValue | undefined {
	if (!validId(field)) throw new InvalidCommandError('That field has no name');
	const kept = keptValue(value);
	if (kept) {
		const parsed = FieldValueSchema.safeParse(kept);
		if (!parsed.success) throw new InvalidCommandError('That value does not fit its field');
		if ('entity' in kept && (kept.entity === id || kept.name.length > MAX_NAME_LENGTH)) {
			throw new InvalidCommandError('A field names no one');
		}
	}
	return kept;
}

function fieldChanges(
	entity: Y.Map<unknown>,
	field: string,
	kept: FieldValue | undefined,
): boolean {
	const record = entity.get(ENTITY_KEYS.fields);
	const now = record instanceof Y.Map ? record.get(field) : undefined;
	return JSON.stringify(now) !== JSON.stringify(kept);
}

function writeField(entity: Y.Map<unknown>, field: string, kept: FieldValue | undefined): void {
	let fields = entity.get(ENTITY_KEYS.fields);
	if (!(fields instanceof Y.Map)) {
		if (!kept) return;
		fields = new Y.Map<unknown>();
		entity.set(ENTITY_KEYS.fields, fields);
	}
	const values = fields as Y.Map<unknown>;
	if (kept) values.set(field, kept);
	else values.delete(field);
	if (values.size === 0) entity.delete(ENTITY_KEYS.fields);
}

/** Defines a field of the world's own, asked of what its scope names: one undo step. */
export function defineField(session: Session, { id, label, type, scope }: CustomField): void {
	if (!validId(id)) throw new InvalidCommandError('That field has no name');
	const parsed = CustomFieldSchema.safeParse({ label, type, scope });
	if (!parsed.success) throw new InvalidCommandError('That field cannot be made');
	const defs = fieldDefsMap(session.doc);
	if (!defs.has(id) && defs.size >= MAX_CUSTOM_FIELDS) {
		throw new InvalidCommandError('This world has as many fields as it may');
	}
	session.doc.transact(() => {
		const record = new Y.Map<unknown>();
		record.set('label', parsed.data.label);
		record.set('type', type);
		record.set('scope', scope);
		defs.set(id, record);
	}, session.origin);
}

/** Removes a field of the world's own, and every value written in it: one undo step. */
export function removeField(session: Session, id: string): void {
	const defs = fieldDefsMap(session.doc);
	if (!defs.has(id)) throw new InvalidCommandError('No field has that name');
	session.doc.transact(() => {
		defs.delete(id);
		entitiesMap(session.doc).forEach((entity) => {
			if (!(entity instanceof Y.Map)) return;
			const fields = entity.get(ENTITY_KEYS.fields);
			if (!(fields instanceof Y.Map) || !fields.has(id)) return;
			writeField(entity, id, undefined);
		});
	}, session.origin);
}
