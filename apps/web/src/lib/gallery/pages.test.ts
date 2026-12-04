import { describe, expect, it } from 'vitest';
import { galleryHref, pageIndexOf } from './pages';

describe('the gallery’s address', () => {
	it('reads a page counted from one, and the first for anything else', () => {
		expect(pageIndexOf('3')).toBe(2);
		expect(pageIndexOf(null)).toBe(0);
		expect(pageIndexOf('0')).toBe(0);
		expect(pageIndexOf('2.5')).toBe(0);
		expect(pageIndexOf('two')).toBe(0);
	});

	it('leaves out what is as the gallery opens', () => {
		expect(galleryHref('hot')).toBe('/gallery');
		expect(galleryHref('new')).toBe('/gallery?order=new');
		expect(galleryHref('hot', 1)).toBe('/gallery?page=2');
		expect(galleryHref('new', 2)).toBe('/gallery?order=new&page=3');
	});
});
