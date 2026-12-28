import { type ColorRole, type ColorScheme, FIELDS, REALMS, SURFACE_MARGIN } from '@map/scene';
import { apart as looksApart, type Vision } from '@map/shared/color-vision';
import { FACE_STYLES } from '@map/text';
import { describe, expect, it } from 'vitest';
import { fantasyPack } from '../content/fantasy';
import { terrainGenerator } from '../content/terrain';
import { STYLE_PACKS } from '../registry';
import { atlasStyle as COLOR_STYLE } from './atlas';
import { inkStyle } from './ink';
import { parchmentStyle } from './parchment';
import type { StylePack, SymbolShape } from './types';

const SCHEMES: readonly ColorScheme[] = ['light', 'dark'];
const HEX_COLOR = /^#[0-9a-f]{6}$/;
const CHANNELS = [1, 3, 5] as const;
/** Two tones this far apart, across their red, green and blue of 255, read as different things. */
const TELLS_APART = 30;
/** A grain stronger than this stops reading as texture and starts reading as noise. */
const MOST_GRAIN = 0.06;
/** Water shades from the shore out to the deep by at least this, of 255, whichever way it runs. */
const TELLS_WATER_APART = 20;
/** Low ground is a quiet tone: it differs from the land around it by at least this, of 255. */
const TELLS_LOW_APART = 8;
/** Neighboring bands of water differ by at least this, across red, green and blue of 255. */
const TELLS_BANDS_APART = 4;
/** How strongly each of red, green and blue counts toward how light a color looks. */
const LIGHTNESS_SHARES = [0.2126, 0.7152, 0.0722] as const;
/** Two realms' bands, where each is strongest, differ by at least this, of 255. */
const TELLS_REALMS_APART = 25;
const VISIONS: readonly Vision[] = ['normal', 'protan', 'deutan', 'tritan'];
/** Any two realm colors look at least this far apart to each kind of vision. Avatars meet the same bar. */
const COLORS_LOOK_APART: Record<Vision, number> = { normal: 10, protan: 8, deutan: 8, tritan: 6 };
/** The bands of any two realms look at least this far apart on the same ground. About 2 is barely visible. */
const BANDS_LOOK_APART: Record<Vision, number> = { normal: 5, protan: 5, deutan: 5, tritan: 3 };
/** The ink of river names looks at least this far from the ink of other names. */
const RIVER_LOOKS_APART = 10;
/** A mark's ink and what it lies on differ by at least this, across red, green and blue of 255. */
const TELLS_MARKS_APART = 120;
/** A white with more than this between its strongest channel and its weakest, of 255, reads as cream. */
const MOST_TINGE = 14;
/** A tone that follows the climate differs between a mild one and a cold or a hot one by at least this, of 255. */
const TELLS_CLIMATES_APART = 8;
/** A sea lane differs from the water it is drawn over by at least this, across red, green and blue of 255... */
const LANE_SHOWS_APART = 50;
/** ...and by less than this share of what a name's ink there does. */
const QUIETER_THAN_NAMES = 0.7;
/** A name's ink this far from the water it lies on reads by itself, with no help from its halo. */
const NAME_READS_APART = 100;
const MM_PER_INCH = 25.4;
const PT_PER_INCH = 72;
/** An area's name never stands further off the line between its ends than this share of its length. */
const MOST_AREA_BEND = 0.15;
/** No shape of a mark reaches farther from its point than this, on paper. */
const MOST_MARK_REACH_MM = 2;
/** No route's line is wider than this, on paper: a line is finer than the smallest settlement's mark. */
const MOST_LINE_WIDTH_MM = 0.4;
/** A river of middling width, on paper. */
const RIVER_MM = 0.2;
/** A round shape's edge is tried at this many points round it. */
const EDGE_POINTS = 32;
/** A star has this many points, and a corner between each two. */
const STAR_POINTS = 5;
/** Lengths that are meant to be alike differ by no more than this share. */
const ALIKE = 0.002;
const FULL_TURN_DEG = 360;
/** Corners that are meant to be evenly turned are within this of it, in degrees. */
const EVENLY_DEG = 0.1;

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

/** How much color a tone has: what lies between its strongest channel and its weakest. */
function tinge(color: Rgb): number {
	return Math.max(...color) - Math.min(...color);
}

/** How much bluer a color is than it is red. */
function blueness([red, , blue]: Rgb): number {
	return blue - red;
}

/** Whether a point lies on a shape of a mark: in a disc or a polygon, on a ring's line. */
function covers(shape: SymbolShape, x: number, y: number): boolean {
	const out = Math.sqrt(x * x + y * y);
	if (shape.kind === 'disc') return out <= shape.radiusMm;
	if (shape.kind === 'ring') return Math.abs(out - shape.radiusMm) <= shape.widthMm / 2;
	let inside = false;
	const corners = shape.pointsMm;
	for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
		const [ax, ay] = corners[i] ?? [0, 0];
		const [bx, by] = corners[j] ?? [0, 0];
		if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}

/** Points along the outer edge of a shape: a round one's at even turns, a polygon's corners. */
function edgeOf(shape: SymbolShape): (readonly [number, number])[] {
	if (shape.kind === 'polygon') return [...shape.pointsMm];
	const out = shape.kind === 'disc' ? shape.radiusMm : shape.radiusMm + shape.widthMm / 2;
	return Array.from({ length: EDGE_POINTS }, (_, k) => {
		const turn = (k / EDGE_POINTS) * Math.PI * 2;
		return [Math.cos(turn) * out, Math.sin(turn) * out] as const;
	});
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
			terrain.tint.cold,
			terrain.tint.hot,
			terrain.water.cold,
			terrain.water.hot,
			terrain.dunes.color,
			terrain.dunes.cold,
			terrain.dunes.hot,
			style.sheet.paper,
			...tones.map((tone) => tone.color),
			...terrain.realm.colors,
			terrain.realm.line.color,
			...Object.values(style.symbols).flatMap((shapes) => shapes.map(({ color }) => color)),
			...Object.values(style.routes).flatMap(({ color, rim }) => [
				color,
				...(rim ? [rim.color] : []),
			]),
			style.bridge.color,
			...Object.values(style.labels.points).flatMap(({ color, halo }) => [color, halo]),
			...Object.values(style.labels.lines).flatMap(({ color, halo }) => [color, halo]),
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

		it('keeps its snow white by day: a tinge would read as dirt', () => {
			expect(tinge(rgb(palette.light[terrain.snow.color]))).toBeLessThanOrEqual(MOST_TINGE);
		});

		it('bares rock on ground too steep for hills, and never on all of it', () => {
			expect(terrain.tint.steepest).toBeGreaterThan(0);
			expect(terrain.tint.onSteep).toBeGreaterThanOrEqual(0);
			expect(terrain.tint.onSteep).toBeLessThan(1);
		});

		it.each(SCHEMES)('tells shallow water from deep in the %s scheme', (scheme) => {
			const shallow = rgb(palette[scheme][terrain.water.shallow]);
			const deep = rgb(palette[scheme][terrain.water.deep]);
			expect(apart(shallow, deep)).toBeGreaterThanOrEqual(TELLS_WATER_APART);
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
			// A color past as many as every backend holds would be drawn by none.
			expect(colors.length).toBeLessThanOrEqual(REALMS.mostColors);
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

		// Regression: with red-green color blindness, violet looked like blue and teal like orchid.
		it.each(SCHEMES.flatMap((scheme) => VISIONS.map((vision) => ({ scheme, vision }))))(
			'keeps any two realms distinct to $vision vision in the $scheme scheme, on any ground',
			({ scheme, vision }) => {
				const { colors } = terrain.realm;
				for (const [index, one] of colors.entries()) {
					for (const other of colors.slice(index + 1)) {
						const pair = `${one} and ${other}`;
						expect(
							looksApart(vision, rgb(palette[scheme][one]), rgb(palette[scheme][other])),
							pair,
						).toBeGreaterThanOrEqual(COLORS_LOOK_APART[vision]);
						for (const land of groundsOf(scheme)) {
							expect(
								looksApart(vision, bandOn(scheme, one, land), bandOn(scheme, other, land)),
								`the bands of ${pair}`,
							).toBeGreaterThanOrEqual(BANDS_LOOK_APART[vision]);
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

		it('has a mark for every settlement and site the content pack offers', () => {
			for (const { id } of fantasyPack.points.classes) {
				expect(style.symbols[id]?.length, id).toBeGreaterThan(0);
			}
		});

		it('gives every mark shapes with a size, each no larger than a name beside it could clear', () => {
			for (const [classId, shapes] of Object.entries(style.symbols)) {
				for (const shape of shapes) {
					// A polygon is sized by the corner farthest from its point.
					const sizes =
						shape.kind === 'disc'
							? [shape.radiusMm]
							: shape.kind === 'ring'
								? [shape.radiusMm, shape.widthMm]
								: [Math.max(...shape.pointsMm.map(([x, y]) => Math.sqrt(x * x + y * y)))];
					for (const size of sizes) {
						expect(size, classId).toBeGreaterThan(0);
						expect(size, classId).toBeLessThanOrEqual(MOST_MARK_REACH_MM);
					}
					if (shape.kind === 'ring') expect(shape.widthMm).toBeLessThan(shape.radiusMm * 2);
					if (shape.kind === 'polygon') expect(shape.pointsMm.length).toBeGreaterThanOrEqual(3);
				}
			}
		});

		it('lays every mark’s ink on its paper, no edge or corner of it over the paper’s edge', () => {
			for (const [classId, shapes] of Object.entries(style.symbols)) {
				const paper = shapes.filter(({ color }) => color === 'symbol-halo');
				const ink = shapes.filter(({ color }) => color === 'symbol');
				expect(ink.length, classId).toBeGreaterThan(0);
				for (const [x, y] of ink.flatMap(edgeOf)) {
					expect(
						paper.some((under) => covers(under, x, y)),
						`${classId} at ${x}, ${y}`,
					).toBe(true);
				}
			}
		});

		it('marks a capital with a star inside its ring: one point up, its five points alike', () => {
			const shapes = style.symbols.capital ?? [];
			const star = shapes.find((shape) => shape.kind === 'polygon');
			const ring = shapes.find((shape) => shape.kind === 'ring');
			if (star?.kind !== 'polygon' || ring?.kind !== 'ring') throw new Error('no star in a ring');
			const corners = star.pointsMm.map(([x, y]) => ({
				out: Math.sqrt(x * x + y * y),
				turnDeg: (Math.atan2(y, x) * FULL_TURN_DEG) / (Math.PI * 2),
			}));
			expect(corners).toHaveLength(STAR_POINTS * 2);
			const [top] = star.pointsMm;
			expect(top?.[0]).toBe(0);
			expect(top?.[1]).toBeLessThan(0);
			const tips = corners.filter((_, k) => k % 2 === 0);
			const inner = corners.filter((_, k) => k % 2 === 1);
			const [tip] = tips;
			const [waist] = inner;
			if (!tip || !waist) throw new Error('no corners');
			expect(waist.out).toBeLessThan(tip.out);
			for (const { out } of tips) expect(Math.abs(out / tip.out - 1)).toBeLessThan(ALIKE);
			for (const { out } of inner) expect(Math.abs(out / waist.out - 1)).toBeLessThan(ALIKE);
			// Each corner is a tenth of a turn on from the last, clockwise down the page.
			const step = FULL_TURN_DEG / corners.length;
			corners.forEach(({ turnDeg }, k) => {
				const from = corners[(k + corners.length - 1) % corners.length]?.turnDeg ?? 0;
				const turned = (turnDeg - from + FULL_TURN_DEG) % FULL_TURN_DEG;
				expect(Math.abs(turned - step)).toBeLessThan(EVENLY_DEG);
			});
			// The ring is drawn round the star, not through it.
			expect(tip.out).toBeLessThanOrEqual(ring.radiusMm - ring.widthMm / 2);
		});

		it('draws every class of route the content pack offers, each in a line with a size and dashes that show', () => {
			for (const { id } of fantasyPack.routes.classes) {
				const line = style.routes[id];
				if (!line) throw new Error(`no line for ${id}`);
				expect(line.widthMm, id).toBeGreaterThan(0);
				expect(line.widthMm, id).toBeLessThanOrEqual(MOST_LINE_WIDTH_MM);
				for (const { dashMm = [1, 1], widthMm, rim } of [line, { ...line, ...line.afloat }]) {
					const [dash, gap] = dashMm;
					expect(dash, id).toBeGreaterThan(0);
					// The round ends of two dashes and of their rims close a narrower gap.
					expect(gap, id).toBeGreaterThan(widthMm + 2 * (rim?.widthMm ?? 0));
				}
				// Over water a route is told apart: its dashes there are not its dashes on land.
				expect(line.afloat.dashMm).not.toEqual(line.dashMm);
				// Dashes are of ink on paper: of paper on ink, a line reads as a railway. A line drawn
				// over water alone is in the water's ink.
				expect({ ...line, ...line.afloat }.color, id).toBe(
					line.onlyAfloat ? 'water-ink' : 'symbol',
				);
				if (line.rim) expect(line.rim.widthMm, id).toBeGreaterThan(0);
			}
		});

		// Regression: a sea lane was drawn in the names' own ink at full strength, and stood out over
		// shallow water more than the coast did.
		it.each(SCHEMES)(
			'draws a sea lane that shows over shallow water and deep, more quietly than the names there, in the %s scheme',
			(scheme) => {
				const lane = style.routes['sea-lane'];
				const ink = rgb(palette[scheme][lane?.color ?? 'paper']);
				const opacity = lane?.opacity ?? 1;
				for (const role of [terrain.water.shallow, terrain.water.deep]) {
					const water = rgb(palette[scheme][role]);
					const shown = apart(mix(water, ink, opacity), water);
					expect(shown, role).toBeGreaterThanOrEqual(LANE_SHOWS_APART);
					expect(shown, role).toBeLessThan(apart(ink, water) * QUIETER_THAN_NAMES);
				}
			},
		);

		it('tells the classes of route apart by their lines', () => {
			const lines = fantasyPack.routes.classes.map(({ id }) => {
				const { widthMm, dashMm, afloat } = style.routes[id] ?? { widthMm: 0 };
				return JSON.stringify([widthMm, dashMm, afloat]);
			});
			expect(new Set(lines).size).toBe(lines.length);
		});

		it('draws a road no heavier than a trail, and about as wide', () => {
			const [road, trail] = [style.routes.road, style.routes.trail];
			const edgeMm = road?.rim?.widthMm ?? 0;
			const across = (line: typeof road) => (line?.widthMm ?? 0) + 2 * (line?.rim?.widthMm ?? 0);
			expect(edgeMm).toBeGreaterThan(0);
			expect(2 * edgeMm).toBeLessThanOrEqual((trail?.widthMm ?? 0) + 1e-9);
			expect(Math.abs(across(road) - across(trail))).toBeLessThan(edgeMm);
		});

		it('marks a bridge with a parapet that shows and posts that stand out past it, clear of its road’s ends', () => {
			const { bridge } = style;
			const { parapetMm, postMm, pastMm, leastMm, clearMm } = bridge;
			expect(parapetMm).toBeGreaterThan(0);
			expect(postMm).toBeGreaterThan(parapetMm);
			// A parapet lies on the road's edge, so it has to add enough width to show.
			expect(parapetMm).toBeGreaterThanOrEqual((style.routes.road?.rim?.widthMm ?? 0) / 2);
			expect(pastMm).toBeGreaterThan(postMm);
			// Its two posts on a side stand apart.
			expect(leastMm).toBeGreaterThan(postMm * 2);
			// A bridge as short as they come lies wholly within its road, clear of its ends.
			expect(clearMm).toBeGreaterThan((leastMm + postMm) / 2);
		});

		it('draws a road’s edges and its bridges in one ink, which its track is told from', () => {
			const { road } = style.routes;
			expect(style.bridge.color).toBe(road?.rim?.color);
			for (const scheme of SCHEMES) {
				const [track, edge] = [road?.color, road?.rim?.color].map((role) =>
					rgb(palette[scheme][role ?? 'paper']),
				) as [Rgb, Rgb];
				expect(apart(track, edge), scheme).toBeGreaterThanOrEqual(TELLS_MARKS_APART);
			}
		});

		it('sets the name of every class of point feature, in a face there is, a larger settlement’s first and no smaller', () => {
			const { points, gapMm, spacingMm, halo } = style.labels;
			for (const { id } of fantasyPack.points.classes) {
				const rule = points[id];
				if (!rule) throw new Error(`no label for ${id}`);
				expect(FACE_STYLES).toContain(rule.face);
				expect(rule.sizePt).toBeGreaterThan(0);
				expect(rule.clearMm).toBeGreaterThan(0);
				// Two names never come so near that their halos touch.
				expect(spacingMm + 2 * rule.clearMm).toBeGreaterThanOrEqual(2 * halo.mostMm);
			}
			const ranked = Object.values(points).sort((a, b) => a.rank - b.rank);
			expect(new Set(ranked.map(({ rank }) => rank)).size).toBe(ranked.length);
			for (let k = 1; k < ranked.length; k++) {
				expect(ranked[k]?.sizePt ?? 0).toBeLessThanOrEqual(ranked[k - 1]?.sizePt ?? 0);
			}
			expect(gapMm).toBeGreaterThan(0);
		});

		it('sets the name of rivers and of every class of route along them, in a face there is, a river’s first', () => {
			const { lines, spacingMm, halo } = style.labels;
			const classes = ['watercourse', ...fantasyPack.routes.classes.map(({ id }) => id)];
			for (const id of classes) {
				const rule = lines[id];
				if (!rule) throw new Error(`no label for ${id}`);
				expect(FACE_STYLES).toContain(rule.face);
				expect(rule.sizePt).toBeGreaterThan(0);
				expect(rule.trackingEm).toBeGreaterThanOrEqual(rule.leastTrackingEm ?? rule.trackingEm);
				expect(rule.leastTrackingEm ?? 0).toBeGreaterThanOrEqual(0);
				expect(rule.sides.length).toBeGreaterThan(0);
				expect(new Set(rule.sides).size).toBe(rule.sides.length);
				expect(rule.gapMm).toBeGreaterThanOrEqual(0);
				expect(rule.repeatMm).toBeGreaterThan(0);
				expect(rule.smallestPt ?? rule.sizePt).toBeGreaterThan(0);
				expect(rule.smallestPt ?? rule.sizePt).toBeLessThanOrEqual(rule.sizePt);
				expect(rule.runOnMm ?? 0).toBeGreaterThanOrEqual(0);
				expect(rule.steepest).toBeGreaterThan(0);
				expect(rule.clearMm).toBeGreaterThan(0);
				expect(spacingMm + 2 * rule.clearMm).toBeGreaterThanOrEqual(2 * halo.mostMm);
			}
			const river = lines.watercourse;
			for (const { id } of fantasyPack.routes.classes) {
				expect(river?.rank).toBeLessThan(lines[id]?.rank ?? 0);
			}
		});

		it.each(SCHEMES)(
			'tells a mark’s ink from the paper round it, and that paper or the ink from every ground, in the %s scheme',
			(scheme) => {
				const ink = rgb(palette[scheme].symbol);
				const rim = rgb(palette[scheme]['symbol-halo']);
				expect(apart(ink, rim)).toBeGreaterThanOrEqual(TELLS_MARKS_APART);
				const water = [terrain.water.shallow, terrain.water.deep].map((role) =>
					rgb(palette[scheme][role]),
				);
				// On ground the ink is as dark or light as, the rim still sets the mark off.
				for (const land of [...groundsOf(scheme), ...water]) {
					expect(Math.max(apart(ink, land), apart(rim, land))).toBeGreaterThanOrEqual(
						TELLS_MARKS_APART,
					);
				}
			},
		);

		it('sets the name of every class of area the content pack offers, in a face there is, growing with its area', () => {
			const { areas, spacingMm, halo } = style.labels;
			const classes = [
				'landmass',
				'sea',
				'lake',
				...[
					...fantasyPack.relief,
					...fantasyPack.cover,
					...fantasyPack.zones,
					...fantasyPack.polities,
				].map(({ id }) => id),
			];
			for (const id of classes) {
				const rule = areas[id];
				if (!rule) throw new Error(`no label for ${id}`);
				expect(FACE_STYLES).toContain(rule.face);
				expect(rule.sizePt.least).toBeGreaterThan(0);
				expect(rule.sizePt.most).toBeGreaterThanOrEqual(rule.sizePt.least);
				expect(rule.extentMm.most).toBeGreaterThan(rule.extentMm.least);
				expect(rule.trackingEm.least).toBeGreaterThanOrEqual(0);
				expect(rule.trackingEm.most).toBeGreaterThanOrEqual(rule.trackingEm.least);
				expect(rule.spread).toBeGreaterThan(0);
				expect(rule.spread).toBeLessThanOrEqual(1);
				expect(rule.bend).toBeGreaterThanOrEqual(0);
				expect(rule.bend).toBeLessThanOrEqual(MOST_AREA_BEND);
				expect(rule.steepest).toBeGreaterThan(0);
				expect(rule.insetMm).toBeGreaterThanOrEqual(0);
				expect(rule.overflow ?? 0).toBeGreaterThanOrEqual(0);
				expect(rule.smallest?.sizePt ?? rule.sizePt.least).toBeGreaterThan(0);
				expect(rule.smallest?.sizePt ?? rule.sizePt.least).toBeLessThanOrEqual(rule.sizePt.least);
				expect(rule.smallest?.trackingEm ?? 0).toBeGreaterThanOrEqual(0);
				// A name that shrinks runs on only at its smallest, as far as it needs.
				if (rule.smallest) expect(rule.overflow).toBeUndefined();
				expect(rule.clearMm).toBeGreaterThan(0);
				expect(spacingMm + 2 * rule.clearMm).toBeGreaterThanOrEqual(2 * halo.mostMm);
			}
			// Names on water use a dark ink, and river names, on land, a blue one. A realm's name is set before those in it.
			expect(areas.sea?.color).toBe('water-ink');
			expect(areas.lake?.color).toBe('water-ink');
			expect(style.labels.lines.watercourse?.color).toBe('river-ink');
			const [realm] = fantasyPack.polities;
			for (const id of classes.filter((each) => each !== realm?.id && each !== 'sea')) {
				expect(areas[realm?.id ?? '']?.rank).toBeLessThan(areas[id]?.rank ?? 0);
			}
		});

		// Regression: every halo was 0.3 mm wide, so a road's name was stroked three times as heavily
		// for its size as a land's.
		it('strokes the names on the map alike, whatever their size', () => {
			const { points, lines, areas, halo } = style.labels;
			const sizes = [
				...Object.values(points).map(({ sizePt }) => sizePt),
				...Object.values(lines).flatMap(({ sizePt, smallestPt = sizePt }) => [sizePt, smallestPt]),
				...Object.values(areas).flatMap(({ sizePt, smallest }) => [
					smallest?.sizePt ?? sizePt.least,
					sizePt.most,
				]),
			];
			for (const sizePt of sizes) {
				const emMm = (sizePt * MM_PER_INCH) / PT_PER_INCH;
				const widthMm = Math.min(Math.max(halo.ofEm * emMm, halo.leastMm), halo.mostMm);
				expect(widthMm / emMm / halo.ofEm, `${sizePt} pt`).toBeGreaterThan(0.85);
				expect(widthMm / emMm / halo.ofEm, `${sizePt} pt`).toBeLessThan(1.15);
			}
		});

		it('sets the overview’s names larger than the map does, a land’s largest, with room for their halos', () => {
			const { areas, overview, halo } = style.labels;
			for (const [id, otherwise] of Object.entries(overview.areas)) {
				const rule = areas[id];
				if (!rule) throw new Error(`the overview shows ${id}, which has no label`);
				const afar = { ...rule, ...otherwise };
				expect(afar.sizePt.least).toBeGreaterThan(rule.sizePt.least);
				expect(afar.smallest?.sizePt).toBeLessThanOrEqual(afar.sizePt.least);
				expect(overview.spacingMm + 2 * afar.clearMm).toBeGreaterThanOrEqual(2 * halo.mostMm);
			}
			const { landmass, ...rest } = overview.areas;
			for (const { sizePt, rank } of Object.values(rest)) {
				expect(landmass?.sizePt?.most).toBeGreaterThan(sizePt?.most ?? 0);
				expect(landmass?.rank).toBeLessThan(rank ?? 0);
			}
		});

		it('sets the names of small ranges, forests and roads smaller, and runs them on, but keeps a river’s to its course', () => {
			const { areas, lines } = style.labels;
			for (const { id } of [...fantasyPack.relief, ...fantasyPack.cover]) {
				expect(areas[id]?.smallest).toBeDefined();
			}
			for (const { id } of fantasyPack.routes.classes) {
				expect(lines[id]?.smallestPt).toBeLessThan(lines[id]?.sizePt ?? 0);
				expect(lines[id]?.runOnMm).toBeGreaterThan(0);
			}
			expect(lines.watercourse?.runOnMm).toBeUndefined();
		});

		it.each(SCHEMES)(
			'tells a realm’s or an area’s name from the paper round it, as a mark’s ink is told, in the %s scheme',
			(scheme) => {
				const ink = rgb(palette[scheme]['area-ink']);
				const rim = rgb(palette[scheme]['symbol-halo']);
				expect(apart(ink, rim)).toBeGreaterThanOrEqual(TELLS_MARKS_APART);
				for (const land of groundsOf(scheme)) {
					expect(Math.max(apart(ink, land), apart(rim, land))).toBeGreaterThanOrEqual(
						TELLS_MARKS_APART,
					);
				}
			},
		);

		it.each(SCHEMES)(
			'tells a sea’s or a lake’s name from the shallows round it, and those from the deep, in the %s scheme',
			(scheme) => {
				for (const id of ['sea', 'lake']) {
					const rule = style.labels.areas[id];
					if (!rule) throw new Error(`No rule for ${id}'s name`);
					const ink = rgb(palette[scheme][rule.color]);
					const halo = rgb(palette[scheme][rule.halo]);
					expect(apart(ink, halo)).toBeGreaterThanOrEqual(TELLS_MARKS_APART);
					for (const role of [terrain.water.shallow, terrain.water.deep]) {
						const water = rgb(palette[scheme][role]);
						expect(Math.max(apart(ink, water), apart(halo, water))).toBeGreaterThanOrEqual(
							TELLS_APART,
						);
					}
				}
			},
		);

		// Regression: Atlas by day set water's names in an ink 61 from its deep water, so a sea's
		// name over open water showed as its halo alone, hollow.
		it.each(SCHEMES)(
			'sets a sea’s or a lake’s name in an ink that reads on the water itself, shallow or deep, in the %s scheme',
			(scheme) => {
				for (const id of ['sea', 'lake']) {
					const rule = style.labels.areas[id];
					if (!rule) throw new Error(`No rule for ${id}'s name`);
					const ink = rgb(palette[scheme][rule.color]);
					for (const role of [terrain.water.shallow, terrain.water.deep]) {
						expect(apart(ink, rgb(palette[scheme][role]))).toBeGreaterThanOrEqual(NAME_READS_APART);
					}
				}
			},
		);

		it.each(SCHEMES)(
			'tells a river’s name from the paper round it, as a mark’s ink is told, in the %s scheme',
			(scheme) => {
				const ink = rgb(palette[scheme]['river-ink']);
				const rim = rgb(palette[scheme]['symbol-halo']);
				expect(apart(ink, rim)).toBeGreaterThanOrEqual(TELLS_MARKS_APART);
				for (const land of groundsOf(scheme)) {
					expect(Math.max(apart(ink, land), apart(rim, land))).toBeGreaterThanOrEqual(
						TELLS_MARKS_APART,
					);
				}
			},
		);

		// Regression: in three styles, river names were almost black by day.
		it.each(SCHEMES)(
			'sets river names in a blue that stands out from the ink of other names in the %s scheme',
			(scheme) => {
				const ink = rgb(palette[scheme]['river-ink']);
				const land = rgb(palette[scheme].symbol);
				expect(blueness(ink)).toBeGreaterThan(blueness(land));
				expect(looksApart('normal', ink, land)).toBeGreaterThanOrEqual(RIVER_LOOKS_APART);
			},
		);
	},
);

describe('water by the shore', () => {
	const darker = (style: StylePack, scheme: ColorScheme) =>
		lightness(rgb(style.palette[scheme][style.terrain.water.deep])) <
		lightness(rgb(style.palette[scheme][style.terrain.water.shallow]));

	it('deepens away from the shore in Ink and Atlas, by day and by night', () => {
		for (const style of [inkStyle, COLOR_STYLE]) {
			for (const scheme of SCHEMES) expect(darker(style, scheme)).toBe(true);
		}
	});

	// Parchment as picked (2026-12-02): teal water darkest at the coast, an old map's shading.
	it('is darkest at the coast in Parchment by day, and deepens away from it by night', () => {
		expect(darker(parchmentStyle, 'light')).toBe(false);
		expect(darker(parchmentStyle, 'dark')).toBe(true);
	});
});

describe('the styles together', () => {
	it('have ids and names of their own', () => {
		expect(new Set(STYLE_PACKS.map((style) => style.id)).size).toBe(STYLE_PACKS.length);
		expect(new Set(STYLE_PACKS.map((style) => style.name)).size).toBe(STYLE_PACKS.length);
	});

	it('tilt and light every style alike and draw the same cover, so a map keeps its place and its names between them', () => {
		for (const style of STYLE_PACKS) {
			expect(style.terrain.liftMmPerKm).toBe(inkStyle.terrain.liftMmPerKm);
			expect(style.terrain.light).toEqual(inkStyle.terrain.light);
			expect(style.cover).toEqual(inkStyle.cover);
		}
	});

	it('shape the surface alike in every printed style, so switching between them changes tones only', () => {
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
		// An inked style draws the surface in shapes of its own (PLAN D129): light in steps, larger crowns, fewer bands.
		const printed = STYLE_PACKS.filter((style) => !style.terrain.inked);
		expect(printed.length).toBeGreaterThan(1);
		for (const style of printed) expect(shape(style)).toEqual(shape(inkStyle));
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
				expect(told(inkStyle)).toBe(0);
			}
		}
	});

	it('color forest and low ground by the rain far more strongly in color than without', () => {
		for (const part of ['canopy', 'flat'] as const) {
			const told = ({ palette, terrain }: StylePack) =>
				apart(rgb(palette.light[terrain[part].dry]), rgb(palette.light[terrain[part].color]));
			expect(told(COLOR_STYLE)).toBeGreaterThan(told(inkStyle) * 2);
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
			expect(told(inkStyle, scheme)).toBe(0);
		}
	});

	it('color dunes, bare rock and the shallows by warmth in color; without, each is one tone', () => {
		const told = ({ palette, terrain }: StylePack, scheme: ColorScheme) =>
			[
				{ mild: terrain.dunes.color, ...terrain.dunes },
				{ mild: terrain.tint.color, ...terrain.tint },
				{ mild: terrain.water.shallow, ...terrain.water },
			].flatMap(({ mild, cold, hot }) =>
				[cold, hot].map((role) => apart(rgb(palette[scheme][role]), rgb(palette[scheme][mild]))),
			);
		for (const scheme of SCHEMES) {
			expect(Math.min(...told(COLOR_STYLE, scheme))).toBeGreaterThanOrEqual(TELLS_CLIMATES_APART);
			expect(Math.max(...told(inkStyle, scheme))).toBe(0);
		}
	});

	// Cream halos and a tan border made a map in natural color look like an old one (2026-12-23).
	it('set names, routes and the sheet in white by day, but for Parchment, whose white is its paper', () => {
		for (const { id, palette, sheet } of STYLE_PACKS) {
			if (id === parchmentStyle.id) continue;
			expect(tinge(rgb(palette.light['symbol-halo'])), id).toBeLessThanOrEqual(MOST_TINGE);
			expect(tinge(rgb(palette.light['route-track'])), id).toBeLessThanOrEqual(MOST_TINGE);
			expect(tinge(rgb(palette.light[sheet.paper])), id).toBeLessThanOrEqual(MOST_TINGE);
		}
	});

	// By night its low ground was navy and read as a lake (2026-12-23).
	it.each(SCHEMES)('keep blue for water in Ink, in the %s scheme', (scheme) => {
		const { palette, terrain } = inkStyle;
		const { ground, canopy, flat, fields, dunes, tint, water } = terrain;
		const blue = (role: ColorRole) => blueness(rgb(palette[scheme][role]));
		const land: ColorRole[] = [
			'paper',
			terrain.wet.color,
			...Object.values({ ...ground.cold, wetHot: ground.hot.wet, dryHot: ground.hot.dry }),
			...[canopy, flat].flatMap(({ color, dry, cold, hot }) => [color, dry, cold, hot]),
			...[fields.leaf, fields.grain, fields.plowed, fields.line, dunes.color, tint.color],
		];
		const waters: ColorRole[] = [water.shallow, water.cold, water.hot, water.deep];
		expect(Math.min(...waters.map(blue))).toBeGreaterThan(Math.max(...land.map(blue)));
	});

	it('read warmth alike: the same land is cold, mild or hot in each, and snowed on in each', () => {
		for (const style of STYLE_PACKS) {
			expect(style.terrain.ground).toMatchObject({
				coldAt: inkStyle.terrain.ground.coldAt,
				coolAt: inkStyle.terrain.ground.coolAt,
				warmAt: inkStyle.terrain.ground.warmAt,
				hotAt: inkStyle.terrain.ground.hotAt,
			});
			expect(style.terrain.snow).toMatchObject({
				below: inkStyle.terrain.snow.below,
				band: inkStyle.terrain.snow.band,
				steepest: inkStyle.terrain.snow.steepest,
				shed: inkStyle.terrain.snow.shed,
			});
			expect(style.terrain.ice.below).toBe(inkStyle.terrain.ice.below);
		}
	});

	it('tone wet land far more strongly in color than without', () => {
		const told = (style: StylePack) => {
			const { dry, wet } = ground(style, 'light');
			return apart(dry, wet);
		};
		expect(told(COLOR_STYLE)).toBeGreaterThan(told(inkStyle) * 4);
		expect(told(inkStyle)).toBeGreaterThan(0);
	});

	// Regression: the ink of its two banks filled a river, so rivers in Canvas were solid black.
	it('leave at least half of a river its water where banks are solid ink', () => {
		const inked = STYLE_PACKS.filter(({ terrain }) => terrain.inked);
		expect(inked.length).toBeGreaterThan(0);
		for (const { id, terrain } of inked) {
			const { widthMm, litShare, riverShare = 1 } = terrain.coast;
			// One bank is in shade, and the other is lit.
			const inkMm = widthMm * riverShare * (1 + litShare);
			expect(inkMm, id).toBeLessThanOrEqual(RIVER_MM / 2);
		}
	});

	it('mutes farmland in the cold in every style, and hides it in no climate', () => {
		for (const { id, terrain } of STYLE_PACKS) {
			const { coldCast, hotCast } = terrain.fields;
			expect(coldCast, id).toBeGreaterThan(0);
			for (const cast of [coldCast, hotCast]) {
				expect(cast, id).toBeGreaterThanOrEqual(0);
				expect(cast, id).toBeLessThan(0.75);
			}
		}
	});

	// Regression: the screen checks whether a field is worked at its middle, using the samples of one
	// tile. When the middle was too far away, two tiles could disagree and the field was cut.
	it('have no field too large for the samples of a tile', () => {
		for (const { terrain } of STYLE_PACKS) {
			const farthestMm = terrain.fields.largestMm * (0.5 + FIELDS.stray * Math.SQRT2);
			expect(farthestMm / terrainGenerator.cellMm).toBeLessThanOrEqual(SURFACE_MARGIN);
		}
	});

	// Regression: straw was the most vivid color on the map, and farmland looked like orange confetti.
	it.each(SCHEMES)(
		'have no crop more vivid than the land and trees around it, in the %s scheme',
		(scheme) => {
			for (const { id, palette, terrain } of STYLE_PACKS) {
				const { fields, ground, canopy, wet } = terrain;
				const vivid = (role: ColorRole) => tinge(rgb(palette[scheme][role]));
				const around: ColorRole[] = [
					...['paper' as const, wet.color, ground.hot.dry, ground.hot.wet],
					...[canopy.color, canopy.dry, canopy.hot],
				];
				const most = Math.max(MOST_TINGE, ...around.map(vivid));
				for (const crop of [fields.leaf, fields.grain, fields.plowed]) {
					expect(vivid(crop), `${id} ${crop}`).toBeLessThanOrEqual(most);
				}
			}
		},
	);
});
