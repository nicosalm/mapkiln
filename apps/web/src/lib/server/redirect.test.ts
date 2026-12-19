import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { GET as changelog } from '../../routes/changelog/+server';
import { GET as discord } from '../../routes/discord/+server';

describe('the site’s addresses that lead elsewhere', () => {
	it('sends the changelog for good to the repository’s releases', async () => {
		const answer = await changelog({} as Parameters<typeof changelog>[0]);
		expect(answer.status).toBe(308);
		expect(answer.headers.get('location')).toBe('https://github.com/nicosalm/mapkiln/releases');
	});

	// Regression guard: a permanent redirect is cached, and a new invite would never reach the browsers that had followed it.
	it('sends /discord to the invite for now only, so a new invite reaches every link', async () => {
		const answer = await discord({} as Parameters<typeof discord>[0]);
		expect(answer.status).toBe(307);
		expect(answer.headers.get('location')).toBe(SITE.discord);
	});
});
