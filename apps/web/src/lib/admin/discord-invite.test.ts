import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { inviteIn } from './discord-invite';

describe('a Discord invite', () => {
	it.each([
		['https://discord.gg/Abc-123', 'https://discord.gg/Abc-123'],
		['  discord.gg/abc/ ', 'https://discord.gg/abc'],
		['https://discord.com/invite/abc', 'https://discord.com/invite/abc'],
		[SITE.discord, SITE.discord],
	])('is read from %s', (text, invite) => {
		expect(inviteIn(text)).toBe(invite);
	});

	it.each([
		'',
		'https://example.com',
		'https://example.com/discord.gg/abc',
		'https://discord.gg@example.com/abc',
		'http://discord.gg/abc',
		'https://discord.gg/abc?to=https://example.com',
		'https://discord.gg/',
		'javascript:alert(1)',
	])('is not read from %s', (text) => {
		expect(inviteIn(text)).toBeUndefined();
	});
});
