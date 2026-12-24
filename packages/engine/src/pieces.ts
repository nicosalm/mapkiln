// Pieces (PLAN D161): what people stand on the map and move about on it, a party, an army, a
// dragon. A piece changes nothing else: no name gives way to one and nothing is derived from
// one, so moving it costs the map nothing but its own drawing. It stands where it was put, on the
// ground as the derive made it and clear of the pieces beside it, with its name under its foot.
import {
	type ClassId,
	DEFAULT_PIECE_TONE,
	type PieceClass,
	type PieceTone,
	type StylePack,
} from '@map/packs';
import type { ColorRole, LabelItem, PieceItem } from '@map/scene';
import { Fingerprint } from '@map/shared';
import { type FaceSet, faceIdOf, shape, type Typeface } from '@map/text';
import type { LabelOverrides } from './label-overrides';
import { standApart } from './piece-standing';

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
	/** What it is made in where it belongs to none: the light unless it was given the other. */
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
	style: StylePack,
): ColorRole {
	const realm = color === undefined ? undefined : style.terrain.realm.colors[color - 1];
	return realm ?? TONE_ROLES[tone ?? DEFAULT_PIECE_TONE];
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
		color: roleOf(piece, style),
		sizeM: style.pieces.sizeMm * metersPerMm,
	};
}

/**
 * A name in one line, or in two where it is wider than `mostM`: parted between the words where the
 * wider of the two is narrowest.
 */
function linesOf(text: string, widthOf: (line: string) => number, mostM: number): string[] {
	if (widthOf(text) <= mostM) return [text];
	const words = text.split(' ').filter(Boolean);
	let best = [text];
	let narrowest = Number.POSITIVE_INFINITY;
	for (let k = 1; k < words.length; k++) {
		const pair = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
		const widest = Math.max(...pair.map(widthOf));
		if (widest >= narrowest) continue;
		narrowest = widest;
		best = pair;
	}
	return best;
}

type NameSet = Pick<LabelItem, 'text' | 'face' | 'emM' | 'color' | 'halo' | 'glyphs' | 'bounds'>;

/** A piece's name, set straight and centered under a foot, a long one in two lines. */
function setName(
	text: string,
	{ style, faces, typeface, metersPerMm, look }: PiecesInput,
): NameSet | undefined {
	const rule = style.pieces.label;
	const faceId = faceIdOf(typeface, rule.face);
	const face = faces?.get(faceId);
	if (!face) return undefined;
	const emMm = (rule.lettersMm * face.unitsPerEm) / face.xHeight;
	const emM = emMm * metersPerMm;
	const scale = emM / face.unitsPerEm;
	const capM = face.capHeight * scale;
	const widthOf = (line: string) => shape(face, line).advance * scale;
	const lines = linesOf(text, widthOf, rule.wrapMm * metersPerMm);
	const first = rule.gap[look] * style.pieces.sizeMm * metersPerMm + capM;
	const last = first + (lines.length - 1) * rule.leading * emM;
	const { ofEm, leastMm, mostMm } = style.labels.halo;
	const haloM = Math.min(mostMm, Math.max(leastMm, emMm * ofEm)) * metersPerMm;
	const glyphs: number[] = [];
	let halfM = 0;
	lines.forEach((line, row) => {
		const setting = shape(face, line);
		const half = setting.advance * scale * HALF;
		halfM = Math.max(halfM, half);
		setting.glyphs.forEach((glyph, index) => {
			const along = (setting.offsets[index] ?? 0) * scale - half;
			glyphs.push(glyph, along, first + row * rule.leading * emM, 1, 0);
		});
	});
	return {
		text,
		face: faceId,
		emM,
		color: rule.color,
		halo: { color: rule.halo, widthM: haloM },
		glyphs: Float64Array.from(glyphs),
		bounds: {
			minX: -halfM - haloM,
			minY: first - capM - haloM,
			maxX: halfM + haloM,
			maxY: last + (emM - capM) * HALF + haloM,
		},
	};
}

/** A name as the scene draws it, under the foot of the piece it is of. */
function nameItem(
	id: string,
	at: { x: number; y: number; heightM: number },
	name: NameSet,
): LabelItem {
	const key = new Fingerprint()
		.addString(name.text)
		.addString(name.face)
		.addNumber(name.emM)
		.addNumber(at.x)
		.addNumber(at.y)
		.addNumber(at.heightM)
		.addString(name.color)
		.addString(name.halo?.color ?? '')
		.addNumber(name.halo?.widthM ?? 0);
	for (const value of name.glyphs) key.addNumber(value);
	return { id: `label/${id}`, provenance: [id], key: key.digest(), ...at, ...name };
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
		const text = labels[piece.id]?.hidden ? undefined : names[piece.id];
		const name = text ? setName(text, input) : undefined;
		const page = { x: piece.x, y: piece.y - heightM * liftPerM };
		return [{ piece, drawnAs, heightM, page, name }];
	});
	const feet = new Map(
		standApart(
			placed.map(({ piece, page, name }) => ({
				id: piece.id,
				...page,
				...(name ? { name: name.bounds } : {}),
			})),
			look,
			sideM,
		).map((foot) => [foot.id, foot]),
	);
	const standing = placed
		.map((each) => {
			const { piece, heightM, page, name } = each;
			const foot = feet.get(piece.id) ?? page;
			const aside = { x: foot.x - page.x, y: foot.y - page.y };
			const under = { x: piece.x + aside.x, y: piece.y + aside.y, heightM };
			const label = name && nameItem(piece.id, under, name);
			return { ...each, foot, aside, label };
		})
		.sort(
			(a, b) =>
				a.foot.y - b.foot.y || (a.piece.id < b.piece.id ? -1 : a.piece.id > b.piece.id ? 1 : 0),
		);
	return standing.map(({ piece, drawnAs, heightM, aside, label }): PieceItem => {
		const { id, x, y } = piece;
		const key = new Fingerprint()
			.addString(JSON.stringify(drawnAs))
			.addNumber(x)
			.addNumber(y)
			.addNumber(heightM)
			.addNumber(aside.x)
			.addNumber(aside.y)
			.addString(label?.key ?? '')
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
			...(label ? { label } : {}),
		};
	});
}
