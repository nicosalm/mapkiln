// Flags as the editor draws and makes them (PLAN D160): a realm's colors looked up in the style, its
// symbols' pixels read when a flag that bears one is first shown, and one made at random.
import type { Flag, FlagColor } from '@map/doc';
import { FLAG_PALETTE, FLAG_SYMBOL_GROUPS, type StylePack } from '@map/packs';
import {
	type ColorScheme,
	FLAG_ARRANGEMENTS,
	FLAG_LAYOUT_GROUPS,
	FLAG_LAYOUTS,
	type FlagDrawing,
	type FlagLayout,
	type FlagLayoutGroup,
	type FlagRgb,
	type FlagSymbolArt,
	flagLayout,
} from '@map/scene';
import { contrast } from '../theme/contrast';

/** A flag as it is drawn: its realm's color, which its first follows unless it has one of its own, and the flag. */
export interface FlagLook {
	color: number;
	flag: Flag;
}

/** A flag of its realm's color alone: what a new one starts as. */
export const PLAIN_FLAG: Flag = { layout: 'plain', second: 'white', third: 'black' };

/** The white and the black of a flag are the same in every style and scheme. */
const NEUTRALS = { white: '#f6f4ee', black: '#23262b' } as const;
type Neutral = keyof typeof NEUTRALS;
const isNeutral = (color: FlagColor): color is Neutral => color in NEUTRALS;
/** What the realm colors are called, by the number a style lists each under. */
const REALM_COLOR_NAMES = ['Rose', 'Amber', 'Violet', 'Teal', 'Blue', 'Rust', 'Orchid', 'Wine'];
/** The order they are shown in, round the color wheel, the flag's palette under them. */
const REALM_COLOR_ORDER = ['Wine', 'Rust', 'Amber', 'Teal', 'Blue', 'Violet', 'Orchid', 'Rose'];

/** A color as it is offered: what it is kept as, what it is called and what it is drawn in. */
export interface OfferedColor<Kept extends FlagColor = FlagColor> {
	color: Kept;
	name: string;
	hex: string;
}

/** A flag's first color: its realm's, for as long as it is given none of its own. */
export const firstOf = ({ color, flag }: FlagLook): FlagColor => flag.first ?? color;

/** The colors a style has for realms, by number. */
export function realmColors(style: StylePack, scheme: ColorScheme): OfferedColor<number>[] {
	const place = ({ name }: OfferedColor) => {
		const at = REALM_COLOR_ORDER.indexOf(name);
		return at < 0 ? REALM_COLOR_ORDER.length : at;
	};
	return style.terrain.realm.colors
		.map((_, index) => {
			const color = index + 1;
			const name = REALM_COLOR_NAMES[index] ?? `Color ${color}`;
			return { color, name, hex: flagColorHex(color, style, scheme) };
		})
		.toSorted((a, b) => place(a) - place(b));
}

/** Every color a flag is offered: the realm colors, white and black, and under them the flag's own. */
export function flagColors(style: StylePack, scheme: ColorScheme): OfferedColor[] {
	return [
		...realmColors(style, scheme),
		{ color: 'white', name: 'White', hex: NEUTRALS.white },
		{ color: 'black', name: 'Black', hex: NEUTRALS.black },
		...FLAG_PALETTE.map(({ name, hex }) => ({ color: hex, name, hex })),
	];
}

/**
 * A look with its first color changed. A realm color is the realm's own to have, so its land takes it
 * and the flag goes with it; any other is the flag's alone.
 */
export function withFirst({ color, flag }: FlagLook, chosen: FlagColor): FlagLook {
	if (typeof chosen !== 'number') return { color, flag: { ...flag, first: chosen } };
	const { first: _, ...following } = flag;
	return { color: chosen, flag: following };
}

/** A flag's color in a style and a scheme, as `#rrggbb`: a realm color the style lacks is its first. */
export function flagColorHex(color: FlagColor, style: StylePack, scheme: ColorScheme): string {
	if (typeof color !== 'number') return isNeutral(color) ? NEUTRALS[color] : color;
	const { colors } = style.terrain.realm;
	const role = colors[color - 1] ?? colors[0];
	return role ? style.palette[scheme][role] : NEUTRALS.black;
}

const HEX_RADIX = 16;
export function rgbOfHex(hex: string): FlagRgb {
	const value = Number.parseInt(hex.slice(1), HEX_RADIX);
	return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** A symbol's pixels by its id. */
export type SymbolArtOf = (id: string) => FlagSymbolArt | undefined;

let reading: Promise<SymbolArtOf> | undefined;

/** The symbols' pixels, read once, apart from the editor's own code. A read that fails is tried again. */
export function symbolArt(): Promise<SymbolArtOf> {
	reading ??= import('@map/packs/flag-symbols').then(
		({ flagSymbolArt }) => flagSymbolArt,
		(error: unknown) => {
			reading = undefined;
			throw error;
		},
	);
	return reading;
}

/** A realm's flag as it is drawn, without its symbol until the symbols' pixels are read. */
export function flagDrawing(
	look: FlagLook,
	style: StylePack,
	scheme: ColorScheme,
	artOf: SymbolArtOf | undefined,
): FlagDrawing {
	const { flag } = look;
	const hexOf = (each: FlagColor) => rgbOfHex(flagColorHex(each, style, scheme));
	const art = flag.symbol && artOf?.(flag.symbol.id);
	return {
		layout: flag.layout,
		colors: [hexOf(firstOf(look)), hexOf(flag.second), hexOf(flag.third)],
		...(flag.symbol && art
			? {
					symbol: {
						art,
						color: hexOf(flag.symbol.color),
						arrangement: flag.symbol.arrangement,
					},
				}
			: {}),
	};
}

/** What the builder's layouts are listed under. */
export const LAYOUT_GROUP_LABELS: Record<FlagLayoutGroup, string> = {
	horizontal: 'Bars',
	vertical: 'Columns',
	diagonal: 'Diagonals',
	cross: 'Crosses',
	shape: 'Shapes',
};

export const layoutsOf = (group: FlagLayoutGroup): readonly FlagLayout[] =>
	FLAG_LAYOUTS.filter((layout) => layout.group === group);

/** The group a flag's layout is listed under. */
export const layoutGroupOf = (flag: Flag): FlagLayoutGroup => flagLayout(flag.layout).group;

/** The group a symbol is listed under: the first for one this app does not have. */
export function symbolGroupOf(id: string | undefined): string {
	const own = FLAG_SYMBOL_GROUPS.find(({ symbols }) => symbols.some((symbol) => symbol.id === id));
	return (own ?? FLAG_SYMBOL_GROUPS[0])?.id ?? '';
}

const GOLD = '#f4c423';
const RED = '#ce2324';
/** What a mark on a color is drawn in, white or black, by which is seen better on it. */
export const inkOn = (hex: string): string =>
	contrast(rgbOfHex(NEUTRALS.white), rgbOfHex(hex)) >
	contrast(rgbOfHex(NEUTRALS.black), rgbOfHex(hex))
		? NEUTRALS.white
		: NEUTRALS.black;

/** What a symbol is tried in, the first that is seen on the flag winning. */
const SYMBOL_COLORS: readonly FlagColor[] = ['white', 'black', GOLD, RED];
/** A color this much lighter or darker than another, as WCAG reckons contrast, is plainly seen on it. */
const SEEN_CONTRAST = 2;

const contrastOf = (a: FlagColor, b: FlagColor, style: StylePack) =>
	contrast(rgbOfHex(flagColorHex(a, style, 'light')), rgbOfHex(flagColorHex(b, style, 'light')));

/** Whether a color is plainly seen on another. */
export const isSeenOn = (color: FlagColor, field: FlagColor, style: StylePack): boolean =>
	contrastOf(color, field, style) >= SEEN_CONTRAST;

/**
 * A color a symbol is seen in on every color its flag shows. Where none is plainly seen on all of
 * them, as on white beside black, the one that stands out most.
 */
export function symbolColorFor(look: FlagLook, style: StylePack): FlagColor {
	const { flag } = look;
	const shown = [firstOf(look), flag.second, flag.third].slice(0, flagLayout(flag.layout).colors);
	const least = (color: FlagColor) =>
		Math.min(...shown.map((each) => contrastOf(color, each, style)));
	return (
		SYMBOL_COLORS.find((color) => least(color) >= SEEN_CONTRAST) ??
		SYMBOL_COLORS.reduce((best, color) => (least(color) > least(best) ? color : best))
	);
}

/** Of random flags, this share bear a symbol: most real ones are told by their bars alone. */
const WITH_SYMBOL = 0.45;
/** Of random second colors, this share are white, gold or black, which part any two others well. */
const PARTING_SECOND = 0.7;
const PARTING: readonly FlagColor[] = ['white', 'white', GOLD, 'black'];
/** Two colors side by side on a random flag are at least this far apart, over red, green and blue of 255. */
const LEAST_APART = 110;

const apart = (a: FlagColor, b: FlagColor, style: StylePack) => {
	const [one, other] = [a, b].map((color) => rgbOfHex(flagColorHex(color, style, 'light')));
	return one && other ? Math.hypot(...one.map((channel, k) => channel - (other[k] ?? 0))) : 0;
};

/**
 * The rest of a flag at random, about its first color, which stays as it is: its realm's, or its own.
 * A group of layouts is drawn first and a layout from it, so that bars, columns and diagonals come up
 * as often as each other; no two of its colors are alike; and a symbol is left off a layout too busy to
 * carry one.
 */
export function randomLook(
	{ color, flag: { first } }: FlagLook,
	style: StylePack,
	random: () => number = Math.random,
): FlagLook {
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T;
	const layout = pick(layoutsOf(pick(FLAG_LAYOUT_GROUPS)));
	const own = first ?? color;
	const clearOf = (from: readonly FlagColor[], ...others: FlagColor[]) =>
		from.filter((each) => others.every((other) => apart(each, other, style) >= LEAST_APART));
	const offered = flagColors(style, 'light').map((each) => each.color);
	const second = pick(clearOf(random() < PARTING_SECOND ? PARTING : offered, own));
	const third = pick(clearOf(offered, own, second));
	const flag: Flag = {
		layout: layout.id,
		...(first === undefined ? {} : { first }),
		second,
		third,
	};
	if (BUSY_LAYOUTS.has(layout.id) || random() >= WITH_SYMBOL) return { color, flag };
	const symbol = pick(pick(FLAG_SYMBOL_GROUPS).symbols);
	const arrangement = pick(
		FLAG_ARRANGEMENTS.filter(
			({ id }) => id !== 'corner' || layout.id === 'plain' || layout.id === 'corner',
		),
	);
	return {
		color,
		flag: {
			...flag,
			symbol: {
				id: symbol.id,
				color: symbolColorFor({ color, flag }, style),
				arrangement: arrangement.id,
			},
		},
	};
}

/** Layouts with so many divisions that a symbol over them would not be read. */
const BUSY_LAYOUTS: ReadonlySet<string> = new Set([
	'nine-stripes',
	'column-stripes',
	'rising-stripes',
	'falling-stripes',
	'corner-and-stripes',
	'checkers',
	'edged-side-cross',
	'saltire',
]);

/** Whether two flags are made the same. */
export const sameFlag = (a: Flag, b: Flag): boolean =>
	a.layout === b.layout &&
	a.first === b.first &&
	a.second === b.second &&
	a.third === b.third &&
	a.symbol?.id === b.symbol?.id &&
	a.symbol?.color === b.symbol?.color &&
	a.symbol?.arrangement === b.symbol?.arrangement;

/** Whether two looks are of the same flag on the same color of realm. */
export const sameLook = (a: FlagLook, b: FlagLook): boolean =>
	a.color === b.color && sameFlag(a.flag, b.flag);
