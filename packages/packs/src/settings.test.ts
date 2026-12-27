import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { climateGenerator } from './content/climate';
import { edgeGenerator } from './content/edge';
import { pointGenerator } from './content/points';
import { politicalGenerator } from './content/political';
import { routeGenerator } from './content/routes';
import { terrainGenerator } from './content/terrain';
import { watercourseGenerator } from './content/watercourses';
import { SETTING_GROUPS, WORLD_SETTINGS, worldConfig } from './settings';
import { inkStyle } from './styles/ink';

const packs = worldConfig(inkStyle);
/** Steps are counted in floating point: this much off a whole step is rounding, not a value between steps. */
const STEP_TOLERANCE = 1e-9;

describe('world settings', () => {
	it('gives the packs’ own values when a world has set nothing', () => {
		expect(packs).toEqual({
			terrain: terrainGenerator,
			edges: edgeGenerator,
			watercourses: watercourseGenerator,
			climate: climateGenerator,
			political: politicalGenerator,
			points: pointGenerator,
			routes: routeGenerator,
			style: inkStyle,
		});
	});

	it('names every setting once, in a group that exists', () => {
		const ids = WORLD_SETTINGS.map((setting) => setting.id);
		expect(new Set(ids).size).toBe(ids.length);
		const groups = SETTING_GROUPS.map((group) => group.id);
		for (const setting of WORLD_SETTINGS) expect(groups).toContain(setting.group);
		for (const group of groups) {
			expect(WORLD_SETTINGS.some((setting) => setting.group === group)).toBe(true);
		}
	});

	// A slider snaps to its steps: a default between two steps would move the moment it is shown.
	it('keeps every pack value inside its setting’s range, on one of its steps', () => {
		for (const setting of WORLD_SETTINGS) {
			const value = setting.read(packs);
			expect(value).toBeGreaterThanOrEqual(setting.min);
			expect(value).toBeLessThanOrEqual(setting.max);
			const steps = value / setting.step;
			expect(Math.abs(steps - Math.round(steps))).toBeLessThan(STEP_TOLERANCE);
		}
	});

	// Such a setting reads as times what the packs give, to a tenth: each step then reads as 0.1× more.
	it('steps a setting that counts nothing by a tenth of what the packs give', () => {
		for (const setting of WORLD_SETTINGS.filter(({ counts, toggle }) => !counts && !toggle)) {
			expect(setting.step, setting.id).toBeCloseTo(setting.read(packs) / 10, 12);
		}
	});

	it('writes each setting where it reads it, and nowhere else', () => {
		for (const setting of WORLD_SETTINGS) {
			const value = setting.read(packs) === setting.max ? setting.min : setting.max;
			const changed = worldConfig(inkStyle, { [setting.id]: value });
			expect(setting.read(changed)).toBe(value);
			for (const other of WORLD_SETTINGS) {
				if (other !== setting) expect(other.read(changed)).toBe(other.read(packs));
			}
			// The packs' own objects are never written to.
			expect(setting.read(worldConfig(inkStyle))).toBe(setting.read(packs));
		}
	});

	it('keeps any value within its range, and ignores what is not a setting or not a number', () => {
		fc.assert(
			fc.property(
				fc.constantFrom(...WORLD_SETTINGS),
				fc.double({ noNaN: true, min: -1e9, max: 1e9 }),
				(setting, value) => {
					const read = setting.read(worldConfig(inkStyle, { [setting.id]: value }));
					expect(read).toBeGreaterThanOrEqual(setting.min);
					expect(read).toBeLessThanOrEqual(setting.max);
					// Zero is kept as zero whatever its sign, and `toBe` tells the two zeros apart.
					if (value >= setting.min && value <= setting.max) expect(read + 0).toBe(value + 0);
				},
			),
			// A range that starts at zero takes negative zero as within it: always among the cases.
			{ examples: WORLD_SETTINGS.filter(({ min }) => min === 0).map((setting) => [setting, -0]) },
		);
		expect(worldConfig(inkStyle, { 'weather.mood': 3, 'weather.rain': Number.NaN })).toEqual(packs);
	});
});
