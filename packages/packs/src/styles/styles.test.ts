import type { ColorRole, ColorScheme } from '@map/scene';
import { describe, expect, it } from 'vitest';
import { fantasyPack } from '../content/fantasy';
import { COLOR_STYLE, DEFAULT_STYLE, STYLE_PACKS } from '../registry';
import type { StylePack } from './types';

const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];
const HEX_COLOR = /^#[0-9a-f]{6}$/;
const CHANNELS = [1, 3, 5] as const;
/** Two tones this far apart, across their red, green and blue of 255, read as different things. */
const TELLS_APART = 30;
/** A grain stronger than this stops reading as texture and starts reading as noise. */
const MOST_GRAIN = 0.06;
/** Low ground is a quiet tone: it differs from the land around it by at least this, of 255. */
const TELLS_LOW_APART = 8;
/** Neighboring bands of water differ by at least this, across red, green and blue of 255. */
const TELLS_BANDS_APART = 4;
/** How strongly each of red, green and blue counts toward how light a color looks. */
const LIGHTNESS_SHARES = [0.2126, 0.7152, 0.0722] as const;
/** Two realms' bands, where each is strongest, differ by at least this, of 255. */
const TELLS_REALMS_APART = 25;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
	return CHANNELS.map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
	return from.map((channel, k) => channel + ((to[k] ?? 0) - channel) * amount) as Rgb;
}

function apart(a: Rgb, b: Rgb): number {
	return Math.sqrt(a.reduce((sum, channel, k) => sum + (channel - (b[k] ?? 0)) ** 2, 0));
}

function lightness(color: Rgb): number {
	return color.reduce((sum, channel, k) => sum + channel * (LIGHTNESS_SHARES[k] ?? 0), 0);
}

/** The ground as a style shows it on level lowland: dry, and soaked. */
function ground({ palette, terrain }: StylePack, scheme: ColorScheme): { dry: Rgb; wet: Rgb } {
	const dry = rgb(palette[scheme].paper);
	return { dry, wet: mix(dry, rgb(palette[scheme][terrain.wet.color]), terrain.wet.opacity) };
}

describe.each(STYLE_PACKS.map((style) => [style.name, style] as const))(
	'the %s style',
	(_, style) => {
		const { palette, terrain } = style;
		const tones = [
			terrain.shadow,
			terrain.highlight,
			terrain.wet,
			terrain.tint,
			terrain.canopy,
			terrain.flat,
			terrain.edge,
			terrain.coast,
		];
		const named: ColorRole[] = [
			'paper',
			terrain.water.shallow,
			terrain.water.deep,
			terrain.canopy.dry,
			terrain.flat.dry,
			terrain.ground.cold.dry,
			terrain.ground.cold.wet,
			terrain.ground.hot.dry,
			terrain.ground.hot.wet,
			terrain.snow.color,
			terrain.ice.color,
			terrain.canopy.cold,
			terrain.canopy.hot,
			terrain.flat.cold,
			terrain.flat.hot,
			...tones.map((tone) => tone.color),
			...terrain.realm.colors,
			terrain.realm.line.color,
		];
		/** Every ground a realm's band may lie on: a mild climate's, a cold one's and a hot one's, dry and soaked, and snow. */
		const groundsOf = (scheme: ColorScheme): Rgb[] => {
			const { cold, hot } = terrain.ground;
			const wetOver = (dry: ColorRole, wet: ColorRole) =>
				mix(rgb(palette[scheme][dry]), rgb(palette[scheme][wet]), terrain.wet.opacity);
			return [
				rgb(palette[scheme].paper),
				wetOver('paper', terrain.wet.color),
				rgb(palette[scheme][cold.dry]),
				wetOver(cold.dry, cold.wet),
				rgb(palette[scheme][hot.dry]),
				wetOver(hot.dry, hot.wet),
				rgb(palette[scheme][terrain.snow.color]),
			];
		};
		/** A realm's band on a ground, where it is strongest: at its very edge. */
		const bandOn = (scheme: ColorScheme, role: ColorRole, land: Rgb): Rgb =>
			mix(land, rgb(palette[scheme][role]), terrain.realm.band + terrain.realm.strip);

		it.each(SCHEMES)('gives every color it draws with in the %s scheme', (scheme) => {
			for (const role of named) expect(palette[scheme][role], role).toMatch(HEX_COLOR);
		});

		it('names the same roles in both schemes', () => {
			expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
		});

		it('keeps every tone between nothing and full strength', () => {
			for (const { opacity } of tones) {
				expect(opacity).toBeGreaterThanOrEqual(0);
				expect(opacity).toBeLessThanOrEqual(1);
			}
		});

		it.each(SCHEMES)('tells land from water in the %s scheme, wet land or dry', (scheme) => {
			const { dry, wet } = ground(style, scheme);
			for (const role of [terrain.water.shallow, terrain.water.deep]) {
				const water = rgb(palette[scheme][role]);
				expect(apart(dry, water), `dry land and ${role}`).toBeGreaterThanOrEqual(TELLS_APART);
				expect(apart(wet, water), `wet land and ${role}`).toBeGreaterThanOrEqual(TELLS_APART);
			}
		});

		it.each(SCHEMES)('deepens water away from the shore in the %s scheme', (scheme) => {
			const shallow = rgb(palette[scheme][terrain.water.shallow]);
			const deep = rgb(palette[scheme][terrain.water.deep]);
			expect(lightness(deep)).toBeLessThan(lightness(shallow));
		});

		it.each(SCHEMES)('lights slopes above their shade in the %s scheme', (scheme) => {
			const lit = rgb(palette[scheme][terrain.highlight.color]);
			const shaded = rgb(palette[scheme][terrain.shadow.color]);
			const { dry, wet } = ground(style, scheme);
			for (const land of [dry, wet]) {
				expect(lightness(lit)).toBeGreaterThan(lightness(land));
				expect(lightness(shaded)).toBeLessThan(lightness(land));
			}
		});

		it('is darker in the dark scheme: ground and water both', () => {
			const light = ground(style, 'light');
			const dark = ground(style, 'dark');
			expect(lightness(dark.dry)).toBeLessThan(lightness(light.dry));
			expect(lightness(dark.wet)).toBeLessThan(lightness(light.wet));
			for (const role of [terrain.water.shallow, terrain.water.deep]) {
				expect(lightness(rgb(palette.dark[role]))).toBeLessThan(
					lightness(rgb(palette.light[role])),
				);
			}
		});

		it('textures the surface with restraint: a grain that never drowns the tones', () => {
			expect(terrain.grain.strength).toBeGreaterThan(0);
			expect(terrain.grain.strength).toBeLessThanOrEqual(MOST_GRAIN);
			expect(terrain.grain.sizeMm).toBeGreaterThan(0);
			expect(terrain.hardness).toBeGreaterThanOrEqual(0);
			expect(terrain.hardness).toBeLessThanOrEqual(1);
		});

		it('deepens water in whole bands, whose edges wander by less than a band', () => {
			expect(Number.isInteger(terrain.water.bands)).toBe(true);
			expect(terrain.water.bands).toBeGreaterThanOrEqual(0);
			expect(terrain.water.wander).toBeGreaterThanOrEqual(0);
			expect(terrain.water.wander).toBeLessThan(1);
			expect(terrain.water.wanderMm).toBeGreaterThan(0);
		});

		it.each(SCHEMES)('tells the steps between bands of water apart in the %s scheme', (scheme) => {
			const shallow = rgb(palette[scheme][terrain.water.shallow]);
			const deep = rgb(palette[scheme][terrain.water.deep]);
			const bands = Math.max(1, terrain.water.bands);
			expect(apart(shallow, deep) / bands).toBeGreaterThanOrEqual(TELLS_BANDS_APART);
		});

		it.each(SCHEMES)(
			'keeps forest darker than the ground under it in the %s scheme, wet or dry',
			(scheme) => {
				const { dry, wet } = ground(style, scheme);
				const forest = (role: ColorRole, land: Rgb) =>
					mix(land, rgb(palette[scheme][role]), terrain.canopy.opacity);
				expect(lightness(forest(terrain.canopy.dry, dry))).toBeLessThan(lightness(dry));
				expect(lightness(forest(terrain.canopy.color, wet))).toBeLessThan(lightness(wet));
			},
		);

		it.each(SCHEMES)(
			'tells low ground from the ground around it in the %s scheme, wet or dry',
			(scheme) => {
				const { dry, wet } = ground(style, scheme);
				const low = (role: ColorRole, land: Rgb) =>
					mix(land, rgb(palette[scheme][role]), terrain.flat.opacity);
				expect(apart(low(terrain.flat.dry, dry), dry)).toBeGreaterThanOrEqual(TELLS_LOW_APART);
				expect(apart(low(terrain.flat.color, wet), wet)).toBeGreaterThanOrEqual(TELLS_LOW_APART);
			},
		);

		it('reads warmth in order: all cold, then mild from cool to warm, then all hot', () => {
			const { coldAt, coolAt, warmAt, hotAt } = terrain.ground;
			expect(coldAt).toBeGreaterThanOrEqual(0);
			expect(coolAt).toBeGreaterThan(coldAt);
			expect(warmAt).toBeGreaterThan(coolAt);
			expect(hotAt).toBeGreaterThan(warmAt);
			expect(hotAt).toBeLessThanOrEqual(1);
		});

		it('lays snow only in the cold, and thins it out over a band of its own', () => {
			expect(terrain.snow.below).toBeLessThanOrEqual(terrain.ground.coolAt);
			expect(terrain.snow.below).toBeGreaterThan(0);
			expect(terrain.snow.band).toBeGreaterThan(0);
			expect(terrain.snow.opacity).toBeGreaterThan(0);
		});

		it('lets steep ground shed some of its snow, never more than all of it', () => {
			expect(terrain.snow.steepest).toBeGreaterThan(0);
			expect(terrain.snow.shed).toBeGreaterThanOrEqual(0);
			expect(terrain.snow.shed).toBeLessThanOrEqual(1);
		});

		it('freezes water only where it is colder than snow needs: the sea is the last to freeze', () => {
			expect(terrain.ice.below).toBeGreaterThan(0);
			expect(terrain.ice.below).toBeLessThanOrEqual(terrain.snow.below);
			expect(terrain.ice.opacity).toBeGreaterThan(0);
		});

		it.each(SCHEMES)(
			'tells ice from open water and makes it the lighter in the %s scheme',
			(scheme) => {
				const ice = (water: Rgb) =>
					mix(water, rgb(palette[scheme][terrain.ice.color]), terrain.ice.opacity);
				for (const role of [terrain.water.shallow, terrain.water.deep]) {
					const water = rgb(palette[scheme][role]);
					expect(apart(ice(water), water)).toBeGreaterThanOrEqual(TELLS_APART);
					expect(lightness(ice(water))).toBeGreaterThan(lightness(water));
				}
			},
		);

		it.each(SCHEMES)(
			'keeps forest darker than its ground in every climate in the %s scheme',
			(scheme) => {
				const { cold, hot } = terrain.ground;
				const forest = (role: ColorRole, land: Rgb) =>
					mix(land, rgb(palette[scheme][role]), terrain.canopy.opacity);
				const wetOver = (dry: ColorRole, wet: ColorRole) =>
					mix(rgb(palette[scheme][dry]), rgb(palette[scheme][wet]), terrain.wet.opacity);
				const coldLand = wetOver(cold.dry, cold.wet);
				const hotLand = wetOver(hot.dry, hot.wet);
				expect(lightness(forest(terrain.canopy.cold, coldLand))).toBeLessThan(lightness(coldLand));
				expect(lightness(forest(terrain.canopy.hot, hotLand))).toBeLessThan(lightness(hotLand));
			},
		);

		it.each(SCHEMES)('makes snow the lightest ground there is in the %s scheme', (scheme) => {
			const snow = rgb(palette[scheme][terrain.snow.color]);
			const grounds = [
				'paper',
				terrain.wet.color,
				terrain.ground.cold.dry,
				terrain.ground.cold.wet,
				terrain.ground.hot.dry,
				terrain.ground.hot.wet,
			] as const;
			for (const role of grounds) {
				expect(lightness(snow), role).toBeGreaterThanOrEqual(lightness(rgb(palette[scheme][role])));
			}
		});

		it.each(SCHEMES)('tells every climate’s ground from water in the %s scheme', (scheme) => {
			const { cold, hot } = terrain.ground;
			const wetOver = (dry: ColorRole, wet: ColorRole) =>
				mix(rgb(palette[scheme][dry]), rgb(palette[scheme][wet]), terrain.wet.opacity);
			const lands = [
				rgb(palette[scheme][cold.dry]),
				wetOver(cold.dry, cold.wet),
				rgb(palette[scheme][hot.dry]),
				wetOver(hot.dry, hot.wet),
				rgb(palette[scheme][terrain.snow.color]),
			];
			for (const role of [terrain.water.shallow, terrain.water.deep]) {
				const water = rgb(palette[scheme][role]);
				for (const land of lands) expect(apart(land, water)).toBeGreaterThanOrEqual(TELLS_APART);
			}
		});

		it('lays a realm’s band inside its edge: a strip at the edge, within a band that fades out', () => {
			const { band, bandMm, strip, stripMm, line, colors } = terrain.realm;
			expect(band).toBeGreaterThan(0);
			expect(strip).toBeGreaterThan(0);
			expect(band + strip).toBeLessThanOrEqual(1);
			expect(stripMm).toBeGreaterThan(0);
			expect(bandMm).toBeGreaterThan(stripMm);
			expect(line.widthMm).toBeGreaterThan(0);
			expect(line.widthMm).toBeLessThan(stripMm);
			expect(line.opacity).toBeGreaterThan(0);
			expect(line.opacity).toBeLessThanOrEqual(1);
			expect(colors.length).toBeGreaterThan(1);
			expect(new Set(colors).size).toBe(colors.length);
		});

		it.each(SCHEMES)(
			'tells every realm’s band from the ground it lies on in the %s scheme, in every climate',
			(scheme) => {
				for (const land of groundsOf(scheme)) {
					for (const role of terrain.realm.colors) {
						expect(apart(bandOn(scheme, role, land), land), role).toBeGreaterThanOrEqual(
							TELLS_APART,
						);
					}
				}
			},
		);

		it.each(SCHEMES)(
			'tells any two realms’ bands apart in the %s scheme, on any ground',
			(scheme) => {
				const { colors } = terrain.realm;
				for (const land of groundsOf(scheme)) {
					for (const [index, one] of colors.entries()) {
						for (const other of colors.slice(index + 1)) {
							expect(
								apart(bandOn(scheme, one, land), bandOn(scheme, other, land)),
								`${one} and ${other}`,
							).toBeGreaterThanOrEqual(TELLS_REALMS_APART);
						}
					}
				}
			},
		);

		it.each(SCHEMES)(
			'draws a border’s line darker than the ground and than any band beside it in the %s scheme',
			(scheme) => {
				const { line, colors } = terrain.realm;
				const lined = (under: Rgb) => mix(under, rgb(palette[scheme][line.color]), line.opacity);
				for (const land of groundsOf(scheme)) {
					expect(lightness(lined(land))).toBeLessThan(lightness(land));
					expect(apart(lined(land), land)).toBeGreaterThanOrEqual(TELLS_APART);
					for (const role of colors) {
						const band = bandOn(scheme, role, land);
						expect(lightness(lined(band)), role).toBeLessThan(lightness(band));
						expect(apart(lined(band), band), role).toBeGreaterThanOrEqual(TELLS_APART);
					}
				}
			},
		);

		it('styles every class the content pack offers', () => {
			for (const cls of fantasyPack.cover) expect(style.cover[cls.id]).toBeDefined();
		});
	},
);

describe('the styles together', () => {
	it('have ids and names of their own', () => {
		expect(new Set(STYLE_PACKS.map((style) => style.id)).size).toBe(STYLE_PACKS.length);
		expect(new Set(STYLE_PACKS.map((style) => style.name)).size).toBe(STYLE_PACKS.length);
	});

	it('shape the surface alike with color on or off, so switching changes tones only', () => {
		const shape = ({ terrain }: StylePack) => ({
			liftMmPerKm: terrain.liftMmPerKm,
			light: terrain.light,
			shading: terrain.shading,
			grainMm: terrain.canopy.grainMm,
			hardness: terrain.hardness,
			bands: terrain.water.bands,
			wander: terrain.water.wander,
			wanderMm: terrain.water.wanderMm,
			grainSizeMm: terrain.grain.sizeMm,
			coverEdgeMm: terrain.coverEdgeMm,
			coverWanderMm: terrain.coverWanderMm,
			coverWanderWavelengthMm: terrain.coverWanderWavelengthMm,
			coverSteepest: terrain.coverSteepest,
			realm: {
				band: terrain.realm.band,
				bandMm: terrain.realm.bandMm,
				strip: terrain.realm.strip,
				stripMm: terrain.realm.stripMm,
				lineMm: terrain.realm.line.widthMm,
				colors: terrain.realm.colors,
			},
		});
		expect(shape(COLOR_STYLE)).toEqual(shape(DEFAULT_STYLE));
		expect(COLOR_STYLE.cover).toEqual(DEFAULT_STYLE.cover);
	});

	it('color forest and low ground by warmth in color; without, each keeps its tone in every climate', () => {
		for (const part of ['canopy', 'flat'] as const) {
			for (const scheme of SCHEMES) {
				const told = ({ palette, terrain }: StylePack) => {
					const mild = rgb(palette[scheme][terrain[part].color]);
					return Math.min(
						apart(rgb(palette[scheme][terrain[part].cold]), mild),
						apart(rgb(palette[scheme][terrain[part].hot]), mild),
					);
				};
				expect(told(COLOR_STYLE)).toBeGreaterThan(0);
				expect(told(DEFAULT_STYLE)).toBe(0);
			}
		}
	});

	it('color forest and low ground by the rain far more strongly in color than without', () => {
		for (const part of ['canopy', 'flat'] as const) {
			const told = ({ palette, terrain }: StylePack) =>
				apart(rgb(palette.light[terrain[part].dry]), rgb(palette.light[terrain[part].color]));
			expect(told(COLOR_STYLE)).toBeGreaterThan(told(DEFAULT_STYLE) * 2);
		}
	});

	it('tell a cold land, a mild one and a hot one apart in color; without, the ground is one paper', () => {
		const told = ({ palette, terrain }: StylePack, scheme: ColorScheme) => {
			const mild = rgb(palette[scheme].paper);
			return Math.min(
				apart(rgb(palette[scheme][terrain.ground.cold.dry]), mild),
				apart(rgb(palette[scheme][terrain.ground.hot.dry]), mild),
			);
		};
		for (const scheme of SCHEMES) {
			expect(told(COLOR_STYLE, scheme)).toBeGreaterThanOrEqual(TELLS_APART);
			expect(told(DEFAULT_STYLE, scheme)).toBe(0);
		}
	});

	it('read warmth alike: the same land is cold, mild or hot in either, and snowed on in either', () => {
		expect(COLOR_STYLE.terrain.ground).toMatchObject({
			coldAt: DEFAULT_STYLE.terrain.ground.coldAt,
			coolAt: DEFAULT_STYLE.terrain.ground.coolAt,
			warmAt: DEFAULT_STYLE.terrain.ground.warmAt,
			hotAt: DEFAULT_STYLE.terrain.ground.hotAt,
		});
		expect(COLOR_STYLE.terrain.snow).toMatchObject({
			below: DEFAULT_STYLE.terrain.snow.below,
			band: DEFAULT_STYLE.terrain.snow.band,
			steepest: DEFAULT_STYLE.terrain.snow.steepest,
			shed: DEFAULT_STYLE.terrain.snow.shed,
		});
		expect(COLOR_STYLE.terrain.ice.below).toBe(DEFAULT_STYLE.terrain.ice.below);
	});

	it('tone wet land far more strongly in color than without', () => {
		const told = (style: StylePack) => {
			const { dry, wet } = ground(style, 'light');
			return apart(dry, wet);
		};
		expect(told(COLOR_STYLE)).toBeGreaterThan(told(DEFAULT_STYLE) * 4);
		expect(told(DEFAULT_STYLE)).toBeGreaterThan(0);
	});
});
