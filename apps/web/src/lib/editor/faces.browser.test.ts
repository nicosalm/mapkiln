import { FACE_STYLES, faceIdOf } from '@map/text';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { faces } from './faces';

describe('the faces names are set in', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('are read again after a read that failed, which says which file it could not read', async () => {
		vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }));
		await expect(faces('serif')).rejects.toThrow(/KilnSerif-[A-Za-z]+\.ttf could not be read: 404/);
		vi.unstubAllGlobals();
		const read = await faces('serif');
		expect([...read.keys()]).toEqual(FACE_STYLES.map((style) => faceIdOf('serif', style)));
	});

	it('read a typeface’s faces once, and a file its styles share once: the same face each time', async () => {
		const [first, again] = await Promise.all([faces('hand'), faces('hand')]);
		expect(again).toBe(first);
		const hand = FACE_STYLES.map((style) => first.get(faceIdOf('hand', style)));
		for (const each of hand) expect(each).toBe(hand[0]);
	});
});
