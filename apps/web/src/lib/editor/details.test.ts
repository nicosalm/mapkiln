import type { CustomField, NamedEntity } from '@map/doc';
import { type DeriveInput, deriveMap, NAMED_TYPES } from '@map/engine';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from '@map/engine/fixtures';
import { DEFAULT_CONTENT_PACK, DEFAULT_STYLE, STYLE_PACKS } from '@map/packs';
import type { ColorRole } from '@map/scene';
import { apart } from '@map/shared/color-vision';
import { describe, expect, it } from 'vitest';
import { AA_TEXT_CONTRAST, contrast, rgbOf } from '../theme/contrast';
import {
	choicesFor,
	detailFieldsOf,
	groundColorAt,
	hasDetails,
	kindAs,
	latitudeText,
	numberText,
	readableGround,
	readNumber,
	realmTitle,
	referencesTo,
	scopeChoices,
	summaryFacts,
	titleLook,
	typeChoices,
	valueText,
} from './details';
import { realmColors } from './flags';

const SCHEMES = ['light', 'dark'] as const;

const named = (
	id: string,
	type: NamedEntity['type'],
	name: string,
	extra: Partial<NamedEntity> = {},
): NamedEntity => ({
	id,
	type,
	name,
	x: 0,
	y: 0,
	...extra,
});

const HOLT = named('e_holt', 'settlement', 'Holt');
const FENWICK = named('e_fen', 'settlement', 'Fenwick', {
	fields: { partOf: { entity: 'e_realm', name: 'Caledor' } },
});
const WICK = named('e_wick', 'settlement', 'Wick', {
	fields: { partOf: { entity: 'e_realm', name: 'Caledor' } },
});
const REALM = named('e_realm', 'polity', 'Caledor', {
	fields: { capital: { entity: 'e_holt', name: 'Holt' } },
});
const WOOD = named('e_wood', 'cover-area', 'Greywood');
const ENTITIES = [HOLT, FENWICK, WICK, REALM, WOOD];

describe('what a thing’s Details ask', () => {
	it('names its pack’s fields by types the engine knows', () => {
		for (const type of Object.keys(DEFAULT_CONTENT_PACK.details.byType))
			expect(NAMED_TYPES).toContain(type);
	});

	it('asks every thing its common fields, then its type’s, then the world’s own that reach it', () => {
		const custom: CustomField[] = [
			{ id: 'fd_guild', label: 'Guild', type: 'text', scope: { type: 'settlement' } },
			{ id: 'fd_motto', label: 'Motto', type: 'text', scope: { entity: 'e_fen' } },
			{
				id: 'fd_age',
				label: 'Age',
				type: 'number',
				scope: { type: 'cover-area', classId: 'forest' },
			},
		];
		const holt = detailFieldsOf(DEFAULT_CONTENT_PACK, custom, HOLT, {
			type: 'settlement',
			classId: 'town',
		});
		expect(holt.map(({ id }) => id)).toEqual([
			'aka',
			'population',
			'ruler',
			'founded',
			'partOf',
			'fd_guild',
		]);
		const wood = detailFieldsOf(DEFAULT_CONTENT_PACK, custom, WOOD, {
			type: 'cover-area',
			classId: 'woodland',
		});
		expect(wood.map(({ id }) => id)).toEqual(['aka']);
		const forest = detailFieldsOf(DEFAULT_CONTENT_PACK, custom, WOOD, {
			type: 'cover-area',
			classId: 'forest',
		});
		expect(forest.map(({ id }) => id)).toEqual(['aka', 'fd_age']);
	});

	it('still lists what was written while a place was of another type or class, after what it asks now', () => {
		const custom: CustomField[] = [
			{
				id: 'fd_mill',
				label: 'Mills',
				type: 'number',
				scope: { type: 'settlement', classId: 'village' },
			},
		];
		const filled = { ...HOLT, fields: { population: { number: 800 }, fd_mill: { number: 2 } } };
		const labelsAs = (type: NamedEntity['type'], classId: string) =>
			detailFieldsOf(DEFAULT_CONTENT_PACK, custom, filled, { type, classId }).map(
				({ label }) => label,
			);
		const asked = ['Also known as', 'Population', 'Leadership', 'Founded', 'Part of'];
		expect(labelsAs('settlement', 'village')).toEqual([...asked, 'Mills']);
		expect(labelsAs('settlement', 'town')).toEqual([...asked, 'Mills']);
		expect(labelsAs('site', 'landmark')).toEqual(['Also known as', 'Population', 'Mills']);
	});

	it('offers a place every kind of place, a road a trail, and anything else no other type', () => {
		const labels = (type: NamedEntity['type'], classId?: string) =>
			typeChoices(DEFAULT_CONTENT_PACK, { type, classId }).map(({ label }) => label);
		const places = ['Village', 'Town', 'City', 'Capital', 'Landmark'];
		expect(labels('settlement', 'village')).toEqual(places);
		expect(labels('site', 'landmark')).toEqual(places);
		expect(labels('route', 'trail')).toEqual(['Road', 'Trail']);
		expect(labels('route', 'sea-lane')).toEqual([]);
		expect(labels('cover-area', 'forest')).toEqual([]);
		const village = { type: 'settlement', classId: 'village' } as const;
		expect(kindAs(DEFAULT_CONTENT_PACK, village, 'landmark')).toEqual({
			type: 'site',
			classId: 'landmark',
		});
		expect(kindAs(DEFAULT_CONTENT_PACK, village, 'town')).toEqual({
			type: 'settlement',
			classId: 'town',
		});
	});

	it('lists what points to a thing under its field’s heading, by name, and nothing for what does not', () => {
		expect(referencesTo(DEFAULT_CONTENT_PACK, ENTITIES, 'e_realm')).toEqual([
			{ heading: 'Constituents', entities: [FENWICK, WICK] },
		]);
		expect(referencesTo(DEFAULT_CONTENT_PACK, ENTITIES, 'e_holt')).toEqual([
			{ heading: 'Capital of', entities: [REALM] },
		]);
		expect(referencesTo(DEFAULT_CONTENT_PACK, ENTITIES, 'e_wood')).toEqual([]);
	});

	it('offers a field that names another thing only the types it names, never the thing itself', () => {
		const partOf = DEFAULT_CONTENT_PACK.details.byType.settlement?.find(
			({ id }) => id === 'partOf',
		);
		if (!partOf) throw new Error('no Part of');
		expect(choicesFor(partOf, ENTITIES, 'e_holt').map(({ name }) => name)).toEqual([
			'Caledor',
			'Fenwick',
			'Wick',
		]);
	});

	it('reads a value as words, a number with separators, or the name its thing bears now', () => {
		expect(valueText({ number: 12500 }, ENTITIES)).toBe('12,500');
		expect(valueText({ entity: 'e_holt', name: 'Old Holt' }, ENTITIES)).toBe('Holt');
		expect(valueText({ entity: 'e_gone', name: 'Lost Mill' }, ENTITIES)).toBe('Lost Mill');
	});
});

describe('a number in a field', () => {
	// Regression: 0.0004 was shown as 0, and editing 2.61803 began from 2.618.
	it('is written with every digit it holds, and read back as the same number', () => {
		expect(numberText(0.0004)).toBe('0.0004');
		expect(numberText(2.61803)).toBe('2.61803');
		expect(numberText(1_234_567.5)).toBe('1,234,567.5');
		for (const number of [0, -12, 0.1 + 0.2, 12_500, 1e15]) {
			expect(readNumber(numberText(number))).toBe(number);
		}
	});

	// Regression: every comma was dropped, so 3,5 was saved as 35.
	it('takes commas between thousands and nowhere else', () => {
		expect(readNumber('12,500')).toBe(12_500);
		expect(readNumber('-1,234,567.25')).toBe(-1_234_567.25);
		expect(readNumber('12500')).toBe(12_500);
		for (const words of ['3,5', '1,23', '12,3456', '1,2345', ',500', '1.5,000', 'many', '']) {
			expect(readNumber(words)).toBeUndefined();
		}
	});
});

describe('whether a thing’s Details hold anything', () => {
	it('counts a description with words or a mention, and any field filled in', () => {
		expect(hasDetails(HOLT)).toBe(false);
		expect(hasDetails({ ...HOLT, description: [{ text: '  ' }] })).toBe(false);
		expect(hasDetails({ ...HOLT, description: [{ text: 'A port.' }] })).toBe(true);
		expect(hasDetails({ ...HOLT, description: [{ mention: 'e_wick', name: 'Wick' }] })).toBe(true);
		expect(hasDetails(FENWICK)).toBe(true);
	});
});

describe('where a new field may reach', () => {
	it('offers this thing alone, every thing of its class, and every settlement', () => {
		const choices = scopeChoices(HOLT, { type: 'settlement', classId: 'town' }, 'town');
		expect(choices.map(({ label }) => label)).toEqual([
			'Only Holt',
			'Every town',
			'Every settlement',
		]);
		expect(choices.map(({ scope }) => scope)).toEqual([
			{ entity: 'e_holt' },
			{ type: 'settlement', classId: 'town' },
			{ type: 'settlement' },
		]);
	});

	it('offers a forest its class, with no cover-wide choice', () => {
		const choices = scopeChoices(WOOD, { type: 'cover-area', classId: 'forest' }, 'forest');
		expect(choices.map(({ label }) => label)).toEqual(['Only Greywood', 'Every forest']);
	});
});

describe('a glance at a thing', () => {
	it('lists its first facts in the order its Details give them, each in words', () => {
		const told: NamedEntity = {
			...HOLT,
			fields: {
				founded: { text: 'Year 312' },
				population: { number: 12500 },
				aka: { text: 'The Ford' },
				ruler: { text: 'Lady Wren' },
			},
		};
		const facts = summaryFacts(
			DEFAULT_CONTENT_PACK,
			[],
			told,
			{ type: 'settlement', classId: 'town' },
			ENTITIES,
		);
		expect(facts.map(({ label, value }) => [label, value])).toEqual([
			['Also known as', 'The Ford'],
			['Population', '12,500'],
			['Leadership', 'Lady Wren'],
		]);
		expect(summaryFacts(DEFAULT_CONTENT_PACK, [], HOLT, { type: 'settlement' }, ENTITIES)).toEqual(
			[],
		);
	});
});

describe('the title’s look', () => {
	it('takes a settlement’s name as the style sets it, in the scheme shown', () => {
		const look = titleLook(DEFAULT_STYLE, { type: 'settlement', classId: 'town' }, 'light');
		const town = DEFAULT_STYLE.labels.points.town;
		expect(look).toEqual(
			town && {
				color: DEFAULT_STYLE.palette.light[town.color],
				face: town.face,
				capitals: false,
				trackingEm: 0,
			},
		);
	});

	it('has none for a class the style sets no name for', () => {
		expect(
			titleLook(DEFAULT_STYLE, { type: 'settlement', classId: 'no-such-class' }, 'dark'),
		).toBeUndefined();
	});
});

const ISLAND_HALF_M = 200_000;
const OPEN_SEA = {
	x: FIXTURE_EXTENT.minX + ISLAND_HALF_M / 2,
	y: FIXTURE_EXTENT.minY + ISLAND_HALF_M / 2,
};
const INLAND = { x: 0, y: 0 };
const HEX_COLOR = /^#[0-9a-f]{6}$/;

function islandInput(): DeriveInput {
	const h = ISLAND_HALF_M;
	return {
		layers: {
			surface: [
				{
					id: 'op_island',
					value: 'land',
					shape: [Float64Array.from([-h, -h, h, -h, h, h, -h, h])],
					corridorM: 20_000,
					roughness: 1,
				},
			],
			relief: [],
			cover: [],
			political: [],
		},
		frame: FIXTURE_FRAME,
		view: { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM },
		style: DEFAULT_STYLE,
		content: DEFAULT_CONTENT_PACK,
	};
}

describe('the ground the title stands on', () => {
	const { scene } = deriveMap(islandInput());
	const colorAt = (at: { x: number; y: number }, scheme: 'light' | 'dark' = 'light') =>
		groundColorAt(scene, DEFAULT_STYLE, scheme, at, FIXTURE_METERS_PER_MM);

	it('reads the land’s color inland and the water’s out at sea, as six hex digits', () => {
		const land = colorAt(INLAND);
		const sea = colorAt(OPEN_SEA);
		expect(land).toMatch(HEX_COLOR);
		expect(sea).toMatch(HEX_COLOR);
		expect(land).not.toBe(sea);
	});

	it('follows the scheme shown', () => {
		expect(colorAt(INLAND, 'dark')).not.toBe(colorAt(INLAND, 'light'));
	});

	it('gives from its kept ground what a scene derived afresh gives', () => {
		const kept = [colorAt(INLAND), colorAt(OPEN_SEA)];
		const fresh = deriveMap(islandInput()).scene;
		expect(
			[INLAND, OPEN_SEA].map((at) =>
				groundColorAt(fresh, DEFAULT_STYLE, 'light', at, FIXTURE_METERS_PER_MM),
			),
		).toEqual(kept);
	});
});

describe('a ground the title reads on', () => {
	const reads = (ground: string, ink: string) =>
		contrast(rgbOf(ground), rgbOf(ink)) >= AA_TEXT_CONTRAST;

	it('leaves a ground the title already reads on as it is', () => {
		expect(readableGround('#f4efe4', '#202020', '#ffffff')).toBe('#f4efe4');
	});

	it('washes a dark sea under dark ink toward the halo, no further than it needs', () => {
		const washed = readableGround('#34699a', '#393a42', '#f8f6f0');
		expect(washed).not.toBe('#34699a');
		expect(washed).not.toBe('#f8f6f0');
		expect(reads(washed, '#393a42')).toBe(true);
	});

	it('lets every name of every style read on any ground its map draws, in both schemes', () => {
		for (const style of STYLE_PACKS) {
			for (const scheme of SCHEMES) {
				const colors = style.palette[scheme];
				const { points, lines, areas } = style.labels;
				const inks = new Set(
					[...Object.values(points), ...Object.values(lines), ...Object.values(areas)].map(
						(label) => colors[label.color],
					),
				);
				for (const ink of inks) {
					for (const role of Object.keys(colors) as ColorRole[]) {
						const ground = readableGround(colors[role], ink, colors['symbol-halo']);
						expect(reads(ground, ink), `${style.id} ${scheme} ${ink} on ${role}`).toBe(true);
					}
				}
			}
		}
	});
});

describe('the title of a realm', () => {
	/** Two colors this close, in OKLab times 100, look the same apart from each other. */
	const LOOKS_THE_SAME = 5;

	// Regression: the background was washed out until the map's gray ink could be read on it, so by
	// day it was a pale version of the flag's color, and at night a much darker one.
	it.each(STYLE_PACKS.flatMap((style) => SCHEMES.map((scheme) => ({ style, scheme }))))(
		'stands on the color of the flag and can be read there, in $style.name by $scheme',
		({ style, scheme }) => {
			for (const { hex, name } of realmColors(style, scheme)) {
				const { ground, ink } = realmTitle(hex);
				expect(apart('normal', rgbOf(ground), rgbOf(hex)), name).toBeLessThan(LOOKS_THE_SAME);
				expect(contrast(rgbOf(ground), rgbOf(ink)), name).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
			}
		},
	);
});

describe('a latitude in words', () => {
	it('says whole degrees north or south, and the equator bare', () => {
		expect(latitudeText(47.4)).toBe('47° N');
		expect(latitudeText(50.5)).toBe('51° N');
		expect(latitudeText(-12.6)).toBe('13° S');
		expect(latitudeText(0)).toBe('0°');
		expect(latitudeText(-0.4)).toBe('0°');
	});
});
