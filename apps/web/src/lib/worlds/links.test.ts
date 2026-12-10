import { describe, expect, it } from 'vitest';
import {
	JOIN_PATH,
	joinLink,
	joinTokenOf,
	viewLink,
	viewTokenOf,
	worldNamedBy,
	worldPageOf,
} from './links';

const ORIGIN = 'https://mapkiln.test';
const WORLD = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';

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

describe('a world’s address', () => {
	it('is a world’s page only at the world’s own path', () => {
		expect(worldPageOf(`/w/${WORLD}`)).toBe(WORLD);
		expect(worldPageOf(`/w/${WORLD.toUpperCase()}/`)).toBe(WORLD);
		for (const path of [
			`/w/${WORLD}/__data.json`,
			'/w/not-a-world',
			`/w/${WORLD}x`,
			`/api/worlds/${WORLD}`,
			'/w',
		]) {
			expect(worldPageOf(path), path).toBeUndefined();
		}
	});

	it('is read from a pasted link, with its token or without, from a path or from the id alone', () => {
		for (const pasted of [
			viewLink(ORIGIN, WORLD, 'tok-en_1'),
			`  https://mapkiln.com/w/${WORLD}  `,
			`/w/${WORLD}`,
			WORLD.toUpperCase(),
		]) {
			expect(worldNamedBy(pasted), pasted).toBe(WORLD);
		}
		for (const pasted of ['', 'Holt', 'https://mapkiln.com/gallery', `${WORLD}x`]) {
			expect(worldNamedBy(pasted), pasted).toBeUndefined();
		}
	});
});
