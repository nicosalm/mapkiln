// Flags as the editor draws and makes them (PLAN D160): a realm's colors looked up in the style, its
// symbols' pixels read when a flag that bears one is first shown, and one made at random.
import type { Flag, FlagColor } from '@map/doc';
import { FLAG_SYMBOL_GROUPS, type StylePack } from '@map/packs';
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

/** A flag as it is drawn and made: its realm's own color, which is its first, and the rest of it. */
export interface FlagLook {
	color: number;
	flag: Flag;
}

/** A flag of its realm's color alone: what a new one starts as. */
export const PLAIN_FLAG: Flag = { layout: 'plain', second: 'white', third: 'black' };

/** The white and the black of a flag are the same in every style and scheme. */
const NEUTRALS = { white: '#f6f4ee', black: '#23262b' } as const;
const NEUTRAL_NAMES = { white: 'White', black: 'Black' } as const;
/** What the realm colors are called, in the order a style lists them. */
const REALM_COLOR_NAMES = ['Rose', 'Amber', 'Violet', 'Teal', 'Blue', 'Rust', 'Orchid', 'Wine'];

/** The colors a flag may have, in the order they are offered: the style's realm colors, then white and black. */
export function flagColors(style: StylePack): FlagColor[] {
	return [...style.terrain.realm.colors.map((_, index) => index + 1), 'white', 'black'];
}

export function flagColorName(color: FlagColor): string {
	if (typeof color !== 'number') return NEUTRAL_NAMES[color];
	return REALM_COLOR_NAMES[color - 1] ?? `Color ${color}`;
}

/** A flag's color in a style and a scheme, as `#rrggbb`: a realm color the style lacks is its first. */
export function flagColorHex(color: FlagColor, style: StylePack, scheme: ColorScheme): string {
	if (typeof color !== 'number') return NEUTRALS[color];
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
	{ color, flag }: FlagLook,
	style: StylePack,
	scheme: ColorScheme,
	artOf: SymbolArtOf | undefined,
): FlagDrawing {
	const hexOf = (each: FlagColor) => rgbOfHex(flagColorHex(each, style, scheme));
	const art = flag.symbol && artOf?.(flag.symbol.id);
	return {
		layout: flag.layout,
		colors: [hexOf(color), hexOf(flag.second), hexOf(flag.third)],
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

/** A symbol is seen on a field when its color is none of those it may lie on. White is tried first. */
export function symbolColorFor({ color, flag }: FlagLook): FlagColor {
	const shown = [color, flag.second, flag.third].slice(0, flagLayout(flag.layout).colors);
	const tried: FlagColor[] = ['white', 'black', 2, 5];
	return tried.find((each) => !shown.includes(each)) ?? 'white';
}

/** Of random flags, this share bear a symbol: most real ones are told by their bars alone. */
const WITH_SYMBOL = 0.45;
/** Of random second colors, this share are white or black, which part any two others well. */
const NEUTRAL_SECOND = 0.7;

/**
 * A flag at random. A group of layouts is drawn first and a layout from it, so that bars, columns
 * and diagonals come up as often as each other; no two neighboring colors are alike; and a symbol
 * is left off a layout too busy to carry one.
 */
export function randomLook(style: StylePack, random: () => number = Math.random): FlagLook {
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T;
	const layout = pick(layoutsOf(pick(FLAG_LAYOUT_GROUPS)));
	const realmColors = flagColors(style).filter((each) => typeof each === 'number');
	const color = pick(realmColors);
	const others = realmColors.filter((each) => each !== color);
	const second: FlagColor =
		random() < NEUTRAL_SECOND ? pick(['white', 'white', 'black']) : pick(others);
	const third = pick(
		([...others, 'white', 'black'] as FlagColor[]).filter(
			(each) => each !== second && each !== color,
		),
	);
	const look: FlagLook = { color, flag: { layout: layout.id, second, third } };
	if (BUSY_LAYOUTS.has(layout.id) || random() >= WITH_SYMBOL) return look;
	const symbol = pick(pick(FLAG_SYMBOL_GROUPS).symbols);
	const arrangement = pick(
		FLAG_ARRANGEMENTS.filter(
			({ id }) => id !== 'corner' || layout.id === 'plain' || layout.id === 'corner',
		),
	);
	return {
		color,
		flag: {
			...look.flag,
			symbol: { id: symbol.id, color: symbolColorFor(look), arrangement: arrangement.id },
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

/** Whether two looks draw the same. */
export const sameLook = (a: FlagLook, b: FlagLook): boolean =>
	a.color === b.color && JSON.stringify(a.flag) === JSON.stringify(b.flag);
