import { atlasStyle, fantasyPack } from '@map/packs';
import { GLYPH_STRIDE } from '@map/scene';
import { type FaceId, TYPEFACES } from '@map/text';
import { testFaces } from '@map/text/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createCaches, type DeriveInput, deriveMap } from './derive';
import {
	archipelagoRealms,
	archipelagoSettlements,
	archipelagoWorld,
	FIXTURE_METERS_PER_MM,
} from './fixtures';
import { PIECE_LOOKS, PieceCache, type PieceFeature, type PiecesInput, pieceItems } from './pieces';
import { input } from './test-derive';

const { political, polities } = archipelagoRealms();
const points = archipelagoSettlements();
// Made once: the fixture gives its strokes new ids each time it is made.
const LAYERS = { ...archipelagoWorld(), political };
const PIECES: PieceFeature[] = [
	{ id: 'e_b', classId: 'army', x: -900_000, y: 200_000, color: 2 },
	{ id: 'e_a', classId: 'dragon', x: -700_000, y: -300_000 },
	{ id: 'e_c', classId: 'party', x: -600_000, y: 200_000, tone: 'dark' },
];

async function world(more: Partial<DeriveInput> = {}): Promise<DeriveInput> {
	return {
		...input(LAYERS),
		polities,
		points,
		names: Object.fromEntries([
			...points.map(({ id }, i) => [id, `Stead ${i}`]),
			...PIECES.map(({ id }) => [id, `Host ${id}`]),
		]),
		faces: await testFaces(),
		...more,
	};
}

describe('the pieces a map shows', () => {
	it('stand on their ground, back to front, in their realm’s color or their own tone', async () => {
		const { scene } = deriveMap(await world({ pieces: PIECES }));
		expect(scene.pieces?.map(({ provenance }) => provenance[0])).toEqual(['e_a', 'e_b', 'e_c']);
		// A dragon is as light as any other piece: only one given the dark is dark.
		expect(scene.pieces?.map(({ color }) => color)).toEqual([
			'piece-light',
			'realm-2',
			'piece-dark',
		]);
		const dragon = scene.pieces?.[0];
		expect(dragon?.heightM).toBeGreaterThan(0);
		expect(dragon).toMatchObject({ shape: 'dragon', look: 'carved' });
		expect(dragon?.sizeM).toBe(atlasStyle.pieces.sizeMm * scene.metersPerMm);
	});

	it('change nothing else of the map: every tile, mark and name is what it was without them', async () => {
		const bare = deriveMap(await world());
		const { pieces, ...rest } = deriveMap(await world({ pieces: PIECES })).scene;
		expect(pieces).toHaveLength(PIECES.length);
		expect(rest).toEqual(bare.scene);
	});

	it('are the same from kept caches as afresh once one has moved', async () => {
		const caches = createCaches();
		deriveMap(await world({ pieces: PIECES }), caches);
		const moved = PIECES.map((piece) => (piece.id === 'e_a' ? { ...piece, x: 0, y: 0 } : piece));
		const kept = deriveMap(await world({ pieces: moved }), caches).scene.pieces;
		expect(kept).toEqual(deriveMap(await world({ pieces: moved })).scene.pieces);
	});

	it('stand clear of each other on the page, where the document has them kept, and the same in any order', async () => {
		const spot = { classId: 'army', x: -900_000, y: 200_000 };
		const crowd: PieceFeature[] = ['e_b', 'e_a', 'e_c'].map((id) => ({ id, ...spot }));
		const { pieces = [] } = deriveMap(await world({ pieces: crowd })).scene;
		expect(pieces).toHaveLength(3);
		for (const { x, y } of pieces) expect({ x, y }).toEqual({ x: spot.x, y: spot.y });
		const places = new Set(pieces.map(({ aside }) => `${aside.x},${aside.y}`));
		expect(places.size).toBe(3);
		const reversed = deriveMap(await world({ pieces: [...crowd].reverse() })).scene.pieces;
		expect(reversed).toEqual(pieces);
		const [alone] = deriveMap(await world({ pieces: crowd.slice(0, 1) })).scene.pieces ?? [];
		expect(alone?.aside).toEqual({ x: 0, y: 0 });
	});

	it('have their name under their foot, all in one size, and hidden as any name is', async () => {
		const labels = { e_a: { hidden: true as const }, e_b: { sizeScale: 2 } };
		const { scene } = deriveMap(await world({ pieces: PIECES, labels }));
		const [dragon, army, party] = scene.pieces ?? [];
		expect(dragon?.label).toBeUndefined();
		expect(army?.label?.emM).toBe(party?.label?.emM);
		expect(army?.label).toBeDefined();
		expect(party?.label?.bounds.minY).toBeGreaterThan(0);
	});

	it('have their name in letters of one height in every typeface', async () => {
		const faces = await testFaces();
		const heights = await Promise.all(
			TYPEFACES.map(async (typeface) => {
				const { scene } = deriveMap(await world({ pieces: PIECES.slice(0, 1), typeface }));
				const label = scene.pieces?.[0]?.label;
				const face = faces.get(label?.face as FaceId);
				return ((label?.emM ?? 0) * (face?.xHeight ?? 0)) / (face?.unitsPerEm ?? 1);
			}),
		);
		for (const height of heights) {
			expect(height).toBeCloseTo(atlasStyle.pieces.label.lettersMm * FIXTURE_METERS_PER_MM);
		}
	});

	it('keep their names, straight and under their feet, however they crowd, a long one in two lines', async () => {
		const spots = [0, 60_000, 120_000, 90_000];
		const crowd = spots.map(
			(x, k): PieceFeature => ({
				id: `e_${k}`,
				classId: 'army',
				x,
				y: k === 3 ? 60_000 : 0,
			}),
		);
		const names = { e_0: 'Northern Vanguard', e_1: 'Riders of Holt', e_2: 'Van', e_3: 'Ish' };
		const { pieces = [] } = deriveMap(await world({ pieces: crowd, names })).scene;
		expect(pieces).toHaveLength(crowd.length);
		const linesOf = (id: string) => {
			const item = pieces.find(({ provenance }) => provenance[0] === id);
			const { glyphs = new Float64Array(), bounds, x = 0 } = item?.label ?? {};
			expect(x).toBe((item?.x ?? 0) + (item?.aside.x ?? 0));
			expect((bounds?.minX ?? 0) + (bounds?.maxX ?? 1)).toBeCloseTo(0);
			const rows = new Set<number>();
			for (let at = 0; at < glyphs.length; at += GLYPH_STRIDE) {
				rows.add(glyphs[at + 2] ?? 0);
				expect(glyphs[at + 4]).toBe(0);
			}
			return rows.size;
		};
		expect(['e_0', 'e_1', 'e_2', 'e_3'].map(linesOf)).toEqual([2, 2, 1, 1]);
	});

	it('leave out one of a class the pack lacks, and take the tone where the style lacks a color', async () => {
		const odd: PieceFeature[] = [
			{ id: 'e_x', classId: 'zeppelin', x: 0, y: 0 },
			{ id: 'e_y', classId: 'army', x: 0, y: 0, color: 60 },
		];
		const { scene } = deriveMap(await world({ pieces: odd }));
		expect(scene.pieces?.map(({ provenance, color }) => [provenance[0], color])).toEqual([
			['e_y', 'piece-light'],
		]);
		expect(fantasyPack.pieces.classes.some(({ id }) => id === 'zeppelin')).toBe(false);
	});
});

describe('pieces kept from the last derive', () => {
	const NAMES = ['Ashfang', 'The Third Legion', 'Goblins of the Underpass', undefined];
	/** Near enough that most of them stand apart for each other. */
	const near = fc.integer({ min: -6, max: 6 }).map((steps) => steps * 10_000);
	const which = fc.nat({ max: 3 });
	const largerPieces = {
		...atlasStyle,
		pieces: { ...atlasStyle.pieces, sizeMm: atlasStyle.pieces.sizeMm * 1.5 },
	};
	/** One thing changed of what the pieces are stood by. */
	const change = fc.oneof(
		fc.record({ which, x: near, y: near }),
		fc.record({ which, classId: fc.constantFrom('army', 'dragon', 'unknown') }),
		fc.record({ which, color: fc.constantFrom(undefined, 1, 5) }),
		fc.record({ which, tone: fc.constantFrom('light' as const, 'dark' as const) }),
		fc.record({ which, name: fc.constantFrom(...NAMES) }),
		fc.record({ which, hidden: fc.boolean() }),
		fc.record({ which, gone: fc.boolean() }),
		fc.record({ look: fc.constantFrom(...PIECE_LOOKS) }),
		fc.record({ style: fc.constantFrom(atlasStyle, largerPieces) }),
		fc.record({ typeface: fc.constantFrom(...TYPEFACES) }),
		fc.record({ faced: fc.boolean() }),
		fc.record({ slope: fc.constantFrom(0, 0.002) }),
	);
	type Change = Partial<
		PieceFeature &
			Pick<PiecesInput, 'look' | 'style' | 'typeface'> &
			Record<'which' | 'slope', number>
	> & { name?: string; hidden?: boolean; gone?: boolean; faced?: boolean };

	it('stand as pieces do that are stood afresh, whatever changed in between', async () => {
		const faces = await testFaces();
		fc.assert(
			fc.property(fc.array(change, { minLength: 1, maxLength: 14 }), (changes) => {
				const cache = new PieceCache();
				const whole: Change = {
					look: 'carved',
					style: atlasStyle,
					typeface: 'sans',
					faced: true,
					slope: 0,
				};
				const each: Change[] = [0, 1, 2, 3].map((k) => ({
					classId: 'army',
					x: k * 10_000,
					y: 0,
					name: NAMES[k],
				}));
				for (const { which: k, ...changed } of changes as Change[]) {
					Object.assign(k === undefined ? whole : (each[k] as Change), changed);
					const there = each.flatMap((piece, i) =>
						piece.gone ? [] : [{ ...piece, id: `e_${i}` }],
					);
					const given = {
						pieces: there.map(({ id, classId = '', x = 0, y = 0, color, tone }) => ({
							id,
							classId,
							x,
							y,
							...(color === undefined ? {} : { color }),
							...(tone ? { tone } : {}),
						})),
						names: Object.fromEntries(there.flatMap(({ id, name }) => (name ? [[id, name]] : []))),
						labels: Object.fromEntries(
							there.flatMap(({ id, hidden }) => (hidden ? [[id, { hidden }]] : [])),
						),
						classes: fantasyPack.pieces.classes,
						look: whole.look ?? 'carved',
						style: whole.style ?? atlasStyle,
						typeface: whole.typeface ?? 'sans',
						metersPerMm: FIXTURE_METERS_PER_MM,
						...(whole.faced ? { faces } : {}),
					} satisfies PiecesInput;
					const ground = { heightAt: (x: number) => x * (whole.slope ?? 0), liftPerM: 20 };
					expect(pieceItems(given, ground, cache)).toEqual(pieceItems(given, ground));
				}
			}),
		);
	});

	it('are the very ones they were after an edit that leaves them alone, and are stood again after one that does not', async () => {
		const caches = createCaches();
		const before = deriveMap(await world({ pieces: PIECES }), caches).scene.pieces;
		const elsewhere = await world({ pieces: structuredClone(PIECES), points: points.slice(1) });
		expect(deriveMap(elsewhere, caches).scene.pieces).toBe(before);
		expect(caches.pieces.worked).toBe(1);
		deriveMap(await world({ pieces: PIECES.slice(1) }), caches);
		expect(caches.pieces.worked).toBe(2);
	});
});
