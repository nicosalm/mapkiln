import { describe, expect, it } from 'vitest';
import { pageHref, pageIndexOf } from './paging';

describe('lists a page at a time', () => {
	it('read a page counted from one, and the first for anything else', () => {
		expect(pageIndexOf('3')).toBe(2);
		expect(pageIndexOf(null)).toBe(0);
		expect(pageIndexOf('0')).toBe(0);
		expect(pageIndexOf('2.5')).toBe(0);
		expect(pageIndexOf('two')).toBe(0);
	});

	it('keep the rest of the address, and leave the first page’s number out', () => {
		const url = new URL('https://mapkiln.test/admin?q=ada&page=3');
		expect(pageHref(url, 'page', 3)).toBe('/admin?q=ada&page=4');
		expect(pageHref(url, 'page', 0)).toBe('/admin?q=ada');
		expect(pageHref(new URL('https://mapkiln.test/admin/flags?page=2'), 'page', 0)).toBe(
			'/admin/flags',
		);
	});
});
