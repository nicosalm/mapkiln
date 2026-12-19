import { describe, expect, it } from 'vitest';
import { galleryHref } from './pages';

describe('the gallery’s address', () => {
	it('leaves out what is as the gallery opens', () => {
		expect(galleryHref('latest')).toBe('/gallery');
		expect(galleryHref('score')).toBe('/gallery?order=score');
		expect(galleryHref('latest', 1)).toBe('/gallery?page=2');
		expect(galleryHref('score', 2)).toBe('/gallery?order=score&page=3');
	});
});
