import { describe, expect, it } from 'vitest';
import { JOIN_PATH, joinLink, joinTokenOf, viewLink, viewTokenOf } from './links';

const ORIGIN = 'https://mapkiln.test';

describe('sharing links', () => {
	it('keep their token after the #, and give it back', () => {
		const view = new URL(viewLink(ORIGIN, 'w1', 'tok-en_1'));
		expect(view.pathname).toBe('/w/w1');
		expect(view.search).toBe('');
		expect(viewTokenOf(view.hash)).toBe('tok-en_1');
		const join = new URL(joinLink(ORIGIN, 'tok-en_2'));
		expect(join.pathname).toBe(JOIN_PATH);
		expect(joinTokenOf(join.hash)).toBe('tok-en_2');
	});

	it('find nothing where there is no token', () => {
		expect(viewTokenOf('')).toBeUndefined();
		expect(viewTokenOf('#other=1')).toBeUndefined();
		expect(joinTokenOf('')).toBeUndefined();
	});
});
