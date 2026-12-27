import { inkStyle, WORLD_SETTINGS, worldConfig } from '@map/packs';
import { describe, expect, it } from 'vitest';
import type { DistanceUnits } from './scale';
import { settingReadout, sliderEnds } from './setting-readout';

const packs = worldConfig(inkStyle);

function setting(id: string) {
	const found = WORLD_SETTINGS.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`the packs list ${id}`);
	return found;
}

const read = (id: string, value: number, units: DistanceUnits = 'km') =>
	settingReadout(setting(id), value, setting(id).read(packs), units);

describe('a setting’s readout', () => {
	it('writes heights and widths on the ground, in the world’s units', () => {
		expect(read('relief.peakHeight', 5_000)).toBe('5,000 m');
		expect(read('relief.peakHeight', 5_000, 'mi')).toBe('16,400 ft');
		expect(read('relief.peakSize', 6.4)).toBe('64 km');
		expect(read('relief.peakSize', 6.4, 'mi')).toBe('40 mi');
		expect(read('rivers.meander', 0.55)).toBe('5.5 km');
	});

	it('names the side of the equator, and the point of the compass a bearing is nearest', () => {
		expect(read('climate.latitude', -45)).toBe('45° S');
		expect(read('climate.latitude', 0)).toBe('0°');
		expect(read('weather.windFrom', 270)).toBe('270° W');
		expect(read('light.from', 350)).toBe('350° N');
	});

	it('writes a setting that counts nothing as times its usual value', () => {
		expect(read('weather.rain', setting('weather.rain').read(packs))).toBe('1.0×');
		expect(read('weather.rain', 0)).toBe('0.0×');
		expect(read('rivers.threshold', 60)).toBe('5.0×');
	});

	it.each(['km', 'mi'] as const)('reads every step of every slider apart, in %s', (units) => {
		for (const each of WORLD_SETTINGS.filter(({ toggle }) => !toggle)) {
			const { min, max } = sliderEnds(each);
			const steps = Math.round((max - min) / each.step);
			const shown = new Set<string>();
			for (let step = 0; step <= steps; step++)
				shown.add(read(each.id, min + step * each.step, units));
			expect(shown.size, each.id).toBe(steps + 1);
		}
	});

	it('keeps a slider to whole steps inside the setting’s range', () => {
		for (const each of WORLD_SETTINGS) {
			const { min, max } = sliderEnds(each);
			expect(min).toBeGreaterThanOrEqual(each.min);
			expect(max).toBeLessThanOrEqual(each.max);
			expect(each.max - max).toBeLessThan(each.step);
		}
	});
});
