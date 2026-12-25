import { describe, expect, it } from 'vitest';
import { TIER_ENTITLEMENTS } from '../account/limits';
import { SUPPORTER_ADDS } from './plan-rows';

describe('what Supporter adds', () => {
	it('is each thing it holds more of than the free plan, as Pricing says it', () => {
		const added = SUPPORTER_ADDS.map((row) => [
			row.feature,
			row.value(TIER_ENTITLEMENTS.supporter),
		]);
		expect(Object.fromEntries(added)).toEqual({
			'Worlds in the cloud': '50',
			'Editors on each world': '10',
			'PNG export': 'Up to 8K',
			'SVG export': 'Yes',
			History: 'All of it',
			'Use of what you export': 'Personal and commercial',
		});
	});
});
