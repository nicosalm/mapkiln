import { FACE_IDS } from '@map/text';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { faces } from './faces';

describe('the faces names are set in', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('are read again after a read that failed, which says which face it could not read', async () => {
		vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }));
		await expect(faces()).rejects.toThrow(/kiln-sans-[a-z]+ could not be read: 404/);
		vi.unstubAllGlobals();
		const read = await faces();
		expect([...read.keys()]).toEqual(FACE_IDS);
	});
});
