// Pieces (PLAN D161): what people stand on the map and move about on it, a party, an army, a
// dragon. A piece changes nothing else: no name gives way to one and nothing is derived from
// one, so moving it costs the map nothing but its own drawing. It stands where it was put, on the
// ground as the derive made it and clear of the pieces beside it, with its name under its foot.
import type { ClassId, PieceClass, PieceTone, StylePack } from '@map/packs';
import { type ColorRole, GLYPH_STRIDE, type LabelItem, type PieceItem } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { type FaceSet, faceIdOf, shape, type Typeface } from '@map/text';
import type { LabelOverrides } from './label-overrides';
import { type Box, bodyAt, namesShown, standApart } from './piece-standing';

/** The kind of feature a piece is, and the type of the entity that names one. */
export const PIECE = 'piece';

/** How a world's pieces are made: as figures, or as tokens with a figure raised on them. */
export const PIECE_LOOKS = ['carved', 'token'] as const;
export type PieceLook = (typeof PIECE_LOOKS)[number];
export const DEFAULT_PIECE_LOOK: PieceLook = 'carved';

/** Whether a value names a look: a world from a newer app may hold another. */
export function isPieceLook(value: unknown): value is PieceLook {
	return PIECE_LOOKS.some((look) => look === value);
}

/** A piece as it was put on the map. */
export interface PieceFeature {
	/** The entity it is named by. */
	id: string;
	classId: ClassId;
	/** Where it was put, in world meters. */
	x: number;
	y: number;
	/** The color of the polity it belongs to, by its number; none where it belongs to none. */
	color?: number;
	/** What it is made of where it belongs to none: its class's own unless it was given another. */
	tone?: PieceTone;
}

export interface PiecesInput {
	pieces: readonly PieceFeature[];
	classes: readonly PieceClass[];
	look: PieceLook;
	style: StylePack;
	names: Readonly<Record<string, string>>;
	labels: LabelOverrides;
	faces?: FaceSet;
	typeface: Typeface;
	metersPerMm: number;
}

const TONE_ROLES: Record<PieceTone, ColorRole> = { light: 'piece-light', dark: 'piece-dark' };
const HALF = 0.5;

/** The color a piece is made in: its polity's, where the style has that one, or else its tone. */
function roleOf(
	{ color, tone }: Pick<PieceFeature, 'color' | 'tone'>,
	cls: PieceClass,
	style: StylePack,
): ColorRole {
	const realm = color === undefined ? undefined : style.terrain.realm.colors[color - 1];
	return realm ?? TONE_ROLES[tone ?? cls.tone];
}

/**
 * What a piece is drawn as, wherever it stands: what one about to be put on the map is shown by.
 * None for a class the pack lacks.
 */
export function pieceDrawnAs(
	piece: Pick<PieceFeature, 'classId' | 'color' | 'tone'>,
	{
		classes,
		style,
		look,
		metersPerMm,
	}: Pick<PiecesInput, 'classes' | 'style' | 'look' | 'metersPerMm'>,
): Pick<PieceItem, 'shape' | 'look' | 'color' | 'sizeM'> | undefined {
	const cls = classes.find(({ id }) => id === piece.classId);
	if (!cls) return undefined;
	return {
		shape: cls.shape,
		look,
		color: roleOf(piece, cls, style),
		sizeM: style.pieces.sizeMm * metersPerMm,
	};
}

/** A piece's name, set straight and centered under the piece's foot. */
function nameUnder(
	{ id, x, y }: Pick<PieceFeature, 'id' | 'x' | 'y'>,
	heightM: number,
	text: string,
	{ style, faces, typeface, metersPerMm, look }: PiecesInput,
): LabelItem | undefined {
	const rule = style.pieces.label;
	const faceId = faceIdOf(typeface, rule.face);
	const face = faces?.get(faceId);
	if (!face) return undefined;
	const emMm = (rule.lettersMm * face.unitsPerEm) / face.xHeight;
	const emM = emMm * metersPerMm;
	const scale = emM / face.unitsPerEm;
	const setting = shape(face, text);
	const widthM = setting.advance * scale;
	const capM = face.capHeight * scale;
	const startX = -widthM * HALF;
	const baseline = rule.gap[look] * style.pieces.sizeMm * metersPerMm + capM;
	const { ofEm, leastMm, mostMm } = style.labels.halo;
	const haloM = Math.min(mostMm, Math.max(leastMm, emMm * ofEm)) * metersPerMm;
	const glyphs = new Float64Array(setting.glyphs.length * GLYPH_STRIDE);
	setting.glyphs.forEach((glyph, index) => {
		const at = index * GLYPH_STRIDE;
		glyphs[at] = glyph;
		glyphs[at + 1] = startX + (setting.offsets[index] ?? 0) * scale;
		glyphs[at + 2] = baseline;
		glyphs[at + 3] = 1;
		glyphs[at + 4] = 0;
	});
	const key = new Fingerprint()
		.addString(text)
		.addString(faceId)
		.addNumber(emM)
		.addNumber(x)
		.addNumber(y)
		.addNumber(heightM)
		.addNumber(baseline)
		.addNumber(haloM)
		.addString(rule.color)
		.addString(rule.halo)
		.digest();
	return {
		id: `label/${id}`,
		provenance: [id],
		key,
		text,
		x,
		y,
		heightM,
		face: faceId,
		emM,
		color: rule.color,
		halo: { color: rule.halo, widthM: haloM },
		glyphs,
		bounds: {
			minX: startX - haloM,
			minY: baseline - capM - haloM,
			maxX: -startX + haloM,
			maxY: baseline + (emM - capM) * HALF + haloM,
		},
	};
}

/** The ground a piece stands on, and how the page is tilted over it. */
export interface PieceGround {
	heightAt(x: number, y: number): number;
	liftPerM: number;
}

/**
 * The pieces as the scene draws them, clear of each other, those farther up the page first, so one
 * standing before another covers it; of two abreast, by id. A class the pack lacks is not drawn.
 */
export function pieceItems(input: PiecesInput, { heightAt, liftPerM }: PieceGround): PieceItem[] {
	const { names, labels, look } = input;
	const sideM = input.style.pieces.sizeMm * input.metersPerMm;
	const placed = input.pieces.flatMap((piece) => {
		const drawnAs = pieceDrawnAs(piece, input);
		if (!drawnAs) return [];
		const heightM = heightAt(piece.x, piece.y);
		return [{ piece, drawnAs, heightM, page: { x: piece.x, y: piece.y - heightM * liftPerM } }];
	});
	const feet = new Map(
		standApart(
			placed.map(({ piece, page }) => ({ id: piece.id, ...page })),
			look,
			sideM,
		).map((foot) => [foot.id, foot]),
	);
	const standing = placed
		.map((each) => {
			const { piece, heightM, page } = each;
			const foot = feet.get(piece.id) ?? page;
			const aside = { x: foot.x - page.x, y: foot.y - page.y };
			const text = labels[piece.id]?.hidden ? undefined : names[piece.id];
			const under = { id: piece.id, x: piece.x + aside.x, y: piece.y + aside.y };
			const label = text ? nameUnder(under, heightM, text, input) : undefined;
			return { ...each, foot, aside, label };
		})
		.sort(
			(a, b) =>
				a.foot.y - b.foot.y || (a.piece.id < b.piece.id ? -1 : a.piece.id > b.piece.id ? 1 : 0),
		);
	const shown = namesShown(
		standing.map(({ foot, label }) => ({
			body: bodyAt(foot, look, sideM),
			...(label ? { name: nameBox(label.bounds, foot) } : {}),
		})),
	);
	return standing.map(({ piece, drawnAs, heightM, aside, label }, i): PieceItem => {
		const { id, x, y } = piece;
		const own = shown[i] ? label : undefined;
		const key = new Fingerprint()
			.addString(JSON.stringify(drawnAs))
			.addNumber(x)
			.addNumber(y)
			.addNumber(heightM)
			.addNumber(aside.x)
			.addNumber(aside.y)
			.addString(own?.key ?? '')
			.digest();
		return {
			id: `${PIECE}/${id}`,
			provenance: [id],
			key,
			x,
			y,
			heightM,
			aside,
			...drawnAs,
			...(own ? { label: own } : {}),
		};
	});
}

/** What a name covers of the page, its piece's foot being at a point of it. */
function nameBox({ minX, minY, maxX, maxY }: Box, { x, y }: { x: number; y: number }): Box {
	return { minX: x + minX, minY: y + minY, maxX: x + maxX, maxY: y + maxY };
}
