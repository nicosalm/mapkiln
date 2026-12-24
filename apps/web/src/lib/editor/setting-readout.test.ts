import { WORLD_SETTINGS } from '@map/packs';
import { describe, expect, it } from 'vitest';
import { settingReadout } from './setting-readout';

function setting(id: string) {
	const found = WORLD_SETTINGS.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`the packs list ${id}`);
	return found;
}

describe('a setting’s readout', () => {
	it('groups thousands', () => {
		expect(settingReadout(setting('relief.peakHeight'), 5_000)).toBe('5,000 m');
	});

	it('keeps a unit’s value to its step', () => {
		expect(settingReadout(setting('relief.peakSize'), 6.4)).toBe('6.4 mm');
		expect(settingReadout(setting('relief.hillHeight'), 200)).toBe('200 m');
		expect(settingReadout(setting('rivers.meander'), 0.5)).toBe('0.50 mm');
	});

	it('names the side of the equator, and the point of the compass a bearing is nearest', () => {
		expect(settingReadout(setting('climate.latitude'), -45)).toBe('45° S');
		expect(settingReadout(setting('climate.latitude'), 0)).toBe('0°');
		expect(settingReadout(setting('weather.windFrom'), 270)).toBe('270° W');
		expect(settingReadout(setting('light.from'), 350)).toBe('350° N');
	});

	it('shows every strength without a unit to two places, or more where its step needs them', () => {
		expect(settingReadout(setting('weather.rain'), 0.7)).toBe('0.70');
		expect(settingReadout(setting('relief.tilt'), 1)).toBe('1.00');
		expect(settingReadout(setting('relief.folds'), 0.12)).toBe('0.12');
		expect(settingReadout(setting('rivers.width'), 0.03)).toBe('0.030');
	});

	it('shows a whole-numbered setting without places', () => {
		expect(settingReadout(setting('rivers.threshold'), 20)).toBe('20');
	});

	it('reads every step of every slider apart', () => {
		for (const each of WORLD_SETTINGS.filter(({ toggle }) => !toggle)) {
			const steps = Math.round((each.max - each.min) / each.step);
			const shown = new Set<string>();
			for (let step = 0; step <= steps; step++) {
				shown.add(settingReadout(each, each.min + step * each.step));
			}
			expect(shown.size).toBe(steps + 1);
		}
	});
});
