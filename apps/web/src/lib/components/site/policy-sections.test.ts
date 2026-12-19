import { describe, expect, it } from 'vitest';
import { sectionNumber } from './policy-sections';

const SECTIONS = [{ id: 'account' }, { id: 'maps' }];

describe('a policy section’s number', () => {
	it('counts from 1 in the page’s order, and is none where the page numbers nothing or lists it not', () => {
		expect(sectionNumber({ sections: SECTIONS, numbered: true }, 'maps')).toBe(2);
		expect(sectionNumber({ sections: SECTIONS, numbered: false }, 'maps')).toBeUndefined();
		expect(sectionNumber({ sections: SECTIONS, numbered: true }, 'elsewhere')).toBeUndefined();
		expect(sectionNumber(undefined, 'maps')).toBeUndefined();
	});
});
