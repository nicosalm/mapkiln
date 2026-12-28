import { describe, expect, it } from 'vitest';
import { BADGE_KINDS, BADGES, earnedBadges } from './badges';

const NONE = { karma: 0, listed: 0, favorite: 0, coeditors: 0 };

describe('the badges a profile has earned', () => {
	it('are none until a count reaches a kind’s first level', () => {
		expect(earnedBadges(NONE)).toEqual([]);
		expect(earnedBadges({ ...NONE, karma: BADGES.karma.levels[1].threshold - 1 })).toEqual([]);
	});

	it('are each kind at the highest level its count reaches, one of each', () => {
		const earned = earnedBadges({ karma: 120, listed: 30, favorite: 10, coeditors: 0 });
		expect(earned.map(({ kind, level }) => [kind, level])).toEqual([
			['karma', 2],
			['listed', 4],
			['favorite', 1],
		]);
	});

	it('say how far each has come, and what the next level takes until there is none', () => {
		const earned = earnedBadges({ karma: 397, listed: 30, favorite: 0, coeditors: 0 });
		expect(earned.map(({ progress }) => progress)).toEqual([
			{ count: 397, next: BADGES.karma.levels[3].threshold, unit: 'karma' },
			{ count: 30, unit: 'worlds' },
		]);
	});

	it('rise through every level in order of their thresholds', () => {
		for (const kind of BADGE_KINDS) {
			const thresholds = Object.values(BADGES[kind].levels).map((level) => level.threshold);
			expect(thresholds).toEqual([...thresholds].sort((a, b) => a - b));
			for (const [index, threshold] of thresholds.entries())
				expect(earnedBadges({ ...NONE, [kind]: threshold })[0]?.level).toBe(index + 1);
		}
	});
});
