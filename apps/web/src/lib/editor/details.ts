// What a named thing's Details shows and asks (PLAN D139): its fields, the things that point to it
// through a field, and the scopes a field of the world's own can reach.
import {
	type CustomField,
	type DescriptionPart,
	type FieldScope,
	type FieldValue,
	keptDescription,
	MAX_DESCRIPTION_LENGTH,
	MAX_MENTIONS,
	type NamedEntity,
} from '@map/doc';
import type { NamedType } from '@map/engine';
import type { ContentPack, DetailField, StylePack } from '@map/packs';
import {
	type ColorScheme,
	groundSource,
	type HeightSource,
	type Scene,
	surfaceRaster,
} from '@map/scene';
import type { FaceStyle } from '@map/text';
import { AA_TEXT_CONTRAST, contrast, hexOf, rgbOf } from '../theme/contrast';
import { previewColors } from '../worlds/preview';
import type { OtherName } from './find';
import { inkOn } from './flags';
import { isLine, isPiece, isPoint, NAME_GROUPS } from './names';
import type { Point } from './view';

/** What a named thing is: its type, and the class of it where it has one (a forest, a town). */
export interface Kind {
	type: NamedType;
	classId?: string;
}

/**
 * The types whose classes are kinds of one thing (a village and a city are both settlements),
 * so a field may be asked of every thing of the type as well as of every thing of a class.
 */
const TYPES_OF_ONE_THING: readonly NamedType[] = ['settlement', 'site', 'route', 'piece'];

function reaches(scope: FieldScope, id: string, kind: Kind): boolean {
	if ('entity' in scope) return scope.entity === id;
	return (
		scope.type === kind.type && (scope.classId === undefined || scope.classId === kind.classId)
	);
}

/**
 * The fields a thing's Details asks: those every kind has, its type's, then the world's own that
 * reach it. A field filled in while the thing was of another type or class comes last, so nothing
 * written is lost from sight when a village becomes a town, or a landmark.
 */
export function detailFieldsOf(
	content: ContentPack,
	custom: readonly CustomField[],
	entity: NamedEntity,
	kind: Kind,
): DetailField[] {
	const fieldOf = ({ id, label, type }: CustomField): DetailField => ({ id, label, type });
	const { common, byType } = content.details;
	const asked = [
		...common,
		...(byType[kind.type] ?? []),
		...custom.filter((field) => reaches(field.scope, entity.id, kind)).map(fieldOf),
	];
	const known = [...Object.values(byType).flat(), ...custom.map(fieldOf)];
	const kept = Object.keys(entity.fields ?? {})
		.filter((id) => !asked.some((field) => field.id === id))
		.flatMap((id) => known.find((field) => field.id === id) ?? []);
	return [...asked, ...kept];
}

export interface TypeChoice {
	classId: string;
	/** As it is chosen: "Town". */
	label: string;
}

/**
 * What a named thing can be changed into, itself included: any other kind of settlement or site
 * for one of those, and the class the pack gives for a route, a trail for a road. Nothing for
 * anything else, whose type is what is painted there.
 */
export function typeChoices(content: ContentPack, { type, classId }: Kind): TypeChoice[] {
	const choice = ({ id, label }: { id: string; label: string }) => ({ classId: id, label });
	if (isPoint(type)) return content.points.classes.map(choice);
	if (isPiece(type)) return content.pieces.classes.map(choice);
	if (!isLine(type)) return [];
	const { classes } = content.routes;
	const own = classes.find(({ id }) => id === classId);
	if (own?.changesTo === undefined) return [];
	return classes.filter(({ id }) => id === own.id || id === own.changesTo).map(choice);
}

/** What a thing is once it is of another class: a site rather than a settlement, for a landmark. */
export function kindAs(content: ContentPack, kind: Kind, classId: string): Kind {
	const point = content.points.classes.find(({ id }) => id === classId);
	return { type: isPoint(kind.type) && point ? point.kind : kind.type, classId };
}

/** The world's own field a Details lists, where the field is one: it may be removed from there. */
export function customFieldOf(custom: readonly CustomField[], id: string): CustomField | undefined {
	return custom.find((field) => field.id === id);
}

export interface Reference {
	/** The field's heading on the thing it points to: "Constituents", "Capital of". */
	heading: string;
	entities: NamedEntity[];
}

/** The things that point to one through a field that lists them on it, under each field's heading. */
export function referencesTo(
	content: ContentPack,
	entities: readonly NamedEntity[],
	id: string,
): Reference[] {
	const headings = new Map<string, Reference>();
	for (const entity of entities) {
		if (!entity.fields) continue;
		const fields = [...content.details.common, ...(content.details.byType[entity.type] ?? [])];
		for (const field of fields) {
			const value = entity.fields[field.id];
			if (!field.inverse || !value || !('entity' in value) || value.entity !== id) continue;
			const reference = headings.get(field.inverse) ?? { heading: field.inverse, entities: [] };
			reference.entities.push(entity);
			headings.set(field.inverse, reference);
		}
	}
	return [...headings.values()].map((reference) => ({
		...reference,
		entities: reference.entities.sort((a, b) => a.name.localeCompare(b.name)),
	}));
}

/** The things a field that names another may name: those of its types, but the thing itself, by name. */
export function choicesFor(
	field: DetailField,
	entities: readonly NamedEntity[],
	id: string,
): NamedEntity[] {
	const targets = field.targets ?? [];
	return entities
		.filter((entity) => entity.id !== id && targets.includes(entity.type))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export interface ScopeChoice {
	/** As the choice reads: "Only Holt", "Every town", "Every settlement". */
	label: string;
	scope: FieldScope;
}

/**
 * Where a new field may reach from one thing's Details: that thing alone, every thing of its
 * class, and for the types whose classes are kinds of one thing, every thing of the type.
 */
export function scopeChoices(entity: NamedEntity, kind: Kind, classNoun: string): ScopeChoice[] {
	const choices: ScopeChoice[] = [{ label: `Only ${entity.name}`, scope: { entity: entity.id } }];
	if (kind.classId !== undefined) {
		choices.push({
			label: `Every ${classNoun}`,
			scope: { type: kind.type, classId: kind.classId },
		});
	}
	const typeNoun = NAME_GROUPS[kind.type].noun;
	if (
		kind.classId === undefined ||
		(TYPES_OF_ONE_THING.includes(kind.type) && typeNoun !== classNoun)
	) {
		choices.push({ label: `Every ${typeNoun}`, scope: { type: kind.type } });
	}
	return choices;
}

/** Whether a description fits what a world keeps of one, once its whitespace is tidied: its length, mentioned names counted, and its mentions. */
export function descriptionFits(written: readonly DescriptionPart[]): boolean {
	const parts = keptDescription(written);
	const length = parts.reduce(
		(sum, part) => sum + ('text' in part ? part.text : part.name).length,
		0,
	);
	const mentions = parts.filter((part) => 'mention' in part).length;
	return length <= MAX_DESCRIPTION_LENGTH && mentions <= MAX_MENTIONS;
}

/** Under the field a description is written in: what typing can do beside words. */
export const DESCRIPTION_HINT =
	'Type @ to mention a name on the map. Write **bold** or *italic*, and start a line with - for a list or ## for a heading.';

export const DESCRIPTION_TOO_LONG = `A description can have up to ${MAX_DESCRIPTION_LENGTH.toLocaleString('en-US')} characters and ${MAX_MENTIONS} mentions`;

/** Whether anything has been written in a thing's Details: a description, or a field filled in. */
export function hasDetails(entity: NamedEntity): boolean {
	const described = (entity.description ?? []).some(
		(part) => !('text' in part) || part.text.trim() !== '',
	);
	return described || Object.keys(entity.fields ?? {}).length > 0;
}

/** Another name of a thing, from a field that holds one ("Also known as"), with the field's label. */
export function otherNameOf(
	content: ContentPack,
	entity: NamedEntity | undefined,
): OtherName | undefined {
	if (!entity?.fields) return undefined;
	const { common, byType } = content.details;
	for (const { id, label, isName } of [...common, ...(byType[entity.type] ?? [])]) {
		const value = isName ? entity.fields[id] : undefined;
		if (value && 'text' in value) return { label, name: value.text };
	}
	return undefined;
}

/** The most decimals a number may be written with: more than a double in ordinary use holds. */
const MOST_DECIMALS = 20;
const everyDigit = new Intl.NumberFormat('en-US', { maximumFractionDigits: MOST_DECIMALS });
const IN_THOUSANDS = /^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/;

/** A number as a field shows it, every digit it holds: "12,500", "0.0004". */
export function numberText(number: number): string {
	return everyDigit.format(number);
}

/** The number some words write, commas allowed between its thousands; none where they write none. */
export function readNumber(words: string): number | undefined {
	const trimmed = words.trim();
	if (trimmed === '' || (trimmed.includes(',') && !IN_THOUSANDS.test(trimmed))) return undefined;
	const number = Number(trimmed.replaceAll(',', ''));
	return Number.isFinite(number) ? number : undefined;
}

/** A value as one line of words: what a cue or a summary shows of it. */
export function valueText(value: FieldValue, entities: readonly NamedEntity[]): string {
	if ('text' in value) return value.text;
	if ('number' in value) return numberText(value.number);
	return entities.find((entity) => entity.id === value.entity)?.name ?? value.name;
}

/** How many of a thing's facts a glance at it lists: the first its Details give. */
const SUMMARY_FACTS = 3;

export interface Fact {
	id: string;
	label: string;
	value: string;
	/** The thing it names, by its id, where it names one: its flag goes with its name. */
	entityId?: string;
}

/** The facts a glance at a thing lists, each as its label and its value as words. */
export function summaryFacts(
	content: ContentPack,
	custom: readonly CustomField[],
	entity: NamedEntity,
	kind: Kind,
	entities: readonly NamedEntity[],
): Fact[] {
	if (!entity.fields) return [];
	return detailFieldsOf(content, custom, entity, kind)
		.flatMap((field) => {
			const value = entity.fields?.[field.id];
			if (!value) return [];
			const { id, label } = field;
			const named = 'entity' in value ? { entityId: value.entity } : {};
			return [{ id, label, value: valueText(value, entities), ...named }];
		})
		.slice(0, SUMMARY_FACTS);
}

/** A map face's style as type on the page. */
export const FACE_TYPE: Record<FaceStyle, string> = {
	regular: 'font-normal',
	medium: 'font-medium',
	semibold: 'font-semibold',
	italic: 'font-normal italic',
};

/** Facts as rows: their names in a column of one width, reading or editing, so their values line up and stay put. */
export const FACTS = 'grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm';

/** How a thing's name is set on the map in a style: the look its Details title takes after it. */
export interface TitleLook {
	color: string;
	face: FaceStyle;
	capitals: boolean;
	/** The spacing between its characters, in ems: the least the style sets it with. */
	trackingEm: number;
}

/** The label class a style sets a thing's name by: a point's class, a line's, or an area's. */
function labelClassOf(kind: Kind): string | undefined {
	if (kind.type === 'landmass') return 'landmass';
	if (kind.type === 'watercourse') return 'watercourse';
	return kind.classId;
}

/** How a style sets the name of a thing of this kind, in a color scheme; none where it sets none. */
export function titleLook(
	style: StylePack,
	kind: Kind,
	scheme: ColorScheme,
): TitleLook | undefined {
	const labelClass = labelClassOf(kind);
	if (labelClass === undefined) return undefined;
	const colors = style.palette[scheme];
	const { points, lines, areas } = style.labels;
	const point = points[labelClass];
	if (point && (kind.type === 'settlement' || kind.type === 'site')) {
		return { color: colors[point.color], face: point.face, capitals: false, trackingEm: 0 };
	}
	if (isPiece(kind.type)) {
		const { color, face } = style.pieces.label;
		return { color: colors[color], face, capitals: false, trackingEm: 0 };
	}
	const line = lines[labelClass];
	if (line && (kind.type === 'watercourse' || kind.type === 'route')) {
		return {
			color: colors[line.color],
			face: line.face,
			capitals: false,
			trackingEm: line.trackingEm,
		};
	}
	const area = areas[labelClass];
	if (!area) return undefined;
	return {
		color: colors[area.color],
		face: area.face,
		capitals: area.capitals,
		trackingEm: area.trackingEm.least,
	};
}

/** How far round where a name stands its ground is read, on paper: a little patch, not a point. */
const GROUND_PATCH_MM = 2;
/** The patch's pixels on a side: enough to even out a tree or a crest, few enough to read at once. */
const GROUND_PATCH_PX = 4;
const CHANNELS = 4;
/** The ground of each scene, as the surface reads colors from it, made once for each scene. */
const coloredGrounds = new WeakMap<Scene, HeightSource>();

/**
 * The color of the ground where a thing's name stands, as the map draws it there: snow white in
 * the cold, green in a forest, sand on a coast. An average over a little patch round it.
 */
export function groundColorAt(
	scene: Scene,
	style: StylePack,
	scheme: ColorScheme,
	at: Point,
	metersPerMm: number,
): string {
	let ground = coloredGrounds.get(scene);
	if (!ground) {
		ground = groundSource(scene.items, scene.sea, scene.climate);
		coloredGrounds.set(scene, ground);
	}
	const half = (GROUND_PATCH_MM * metersPerMm) / 2;
	const bounds = { minX: at.x - half, minY: at.y - half, maxX: at.x + half, maxY: at.y + half };
	const pixels = surfaceRaster(
		ground,
		scene.terrain,
		previewColors(style, scheme),
		bounds,
		GROUND_PATCH_PX,
		GROUND_PATCH_PX,
	);
	const sum = [0, 0, 0];
	for (let i = 0; i < pixels.length; i += CHANNELS) {
		for (let channel = 0; channel < sum.length; channel++)
			sum[channel] = (sum[channel] ?? 0) + (pixels[i + channel] ?? 0);
	}
	const count = pixels.length / CHANNELS;
	return hexOf(sum.map((total) => total / count));
}

/** How many even steps a ground is washed in, from itself to the halo, until its title reads. */
const WASH_STEPS = 50;

/**
 * The ground a title in `ink` reads on: the ground itself where it does, or else washed toward
 * the halo the map draws behind names, as little as reaches AA contrast for the title's line
 * of small text. A dark sea, a forest or snow at night keeps its hue but lets the name read.
 */
export function readableGround(ground: string, ink: string, halo: string): string {
	const from = rgbOf(ground);
	const to = rgbOf(halo);
	const text = rgbOf(ink);
	for (let step = 0; step < WASH_STEPS; step++) {
		const share = step / WASH_STEPS;
		const washed = from.map((channel, k) => channel + ((to[k] ?? channel) - channel) * share);
		const hex = hexOf(washed);
		if (contrast(rgbOf(hex), text) >= AA_TEXT_CONTRAST) return hex;
	}
	return halo;
}

/**
 * The colors of a realm's title. The background is the realm's own color, so that it matches the
 * flag. The text is white or black, whichever stands out more. Where neither is quite readable, the
 * background shifts just enough.
 */
export function realmTitle(realmHex: string): { ground: string; ink: string } {
	const ink = inkOn(realmHex);
	return { ink, ground: readableGround(realmHex, ink, inkOn(ink)) };
}

/** A latitude as a map says it: whole degrees, north or south of the equator. */
export function latitudeText(latitudeDeg: number): string {
	const degrees = Math.round(Math.abs(latitudeDeg));
	if (degrees === 0) return '0°';
	return `${degrees}° ${latitudeDeg > 0 ? 'N' : 'S'}`;
}
