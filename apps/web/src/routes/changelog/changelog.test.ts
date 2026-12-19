import { describe, expect, it } from 'vitest';
import { GET } from './+server';

describe('the changelog’s address', () => {
	it('leads for good to the repository’s releases', async () => {
		const answer = await GET({} as Parameters<typeof GET>[0]);
		expect(answer.status).toBe(308);
		expect(answer.headers.get('location')).toBe('https://github.com/nicosalm/mapkiln/releases');
	});
});
