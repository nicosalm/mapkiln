import { describe, expect, it } from 'vitest';
import { galleryHref } from './pages';

describe('the gallery’s address', () => {
	it('leaves out what is as the gallery opens', () => {
		expect(galleryHref('hot')).toBe('/gallery');
		expect(galleryHref('new')).toBe('/gallery?order=new');
		expect(galleryHref('hot', 1)).toBe('/gallery?page=2');
		expect(galleryHref('new', 2)).toBe('/gallery?order=new&page=3');
	});
});
