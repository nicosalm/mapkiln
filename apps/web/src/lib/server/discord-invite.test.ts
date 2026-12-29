import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import type { Supabase } from '../supabase/types';
import { discordInvite } from './discord-invite';

const answering = (answer: () => Promise<{ data: string | null }>) =>
	({ rpc: () => ({ abortSignal: answer }) }) as unknown as Supabase;

describe('where /discord leads', () => {
	it('is the invite set in the admin area', async () => {
		const client = answering(async () => ({ data: 'https://discord.gg/new' }));
		expect(await discordInvite(client)).toBe('https://discord.gg/new');
	});

	it.each([
		['none is set', async () => ({ data: null })],
		['what is set is no invite', async () => ({ data: 'https://example.com' })],
		[
			'Postgres cannot be asked',
			async () => {
				throw new Error('unreachable');
			},
		],
	])('is the app’s own where %s', async (_, answer) => {
		expect(await discordInvite(answering(answer))).toBe(SITE.discord);
	});
});
