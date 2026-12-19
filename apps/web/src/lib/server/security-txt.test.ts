import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { GET } from '../../routes/.well-known/security.txt/+server';
import { SECURITY_TXT_PATH, securityTxt } from './security-txt';

const NOW_MS = Date.parse('2026-12-19T12:00:00Z');
const YEAR_MS = 365 * 86_400_000;

const fields = (text: string) =>
	Object.fromEntries(
		text
			.trim()
			.split('\n')
			.map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]),
	);

describe('the site’s security.txt', () => {
	it('sends a report to the repository’s private vulnerability reporting', () => {
		expect(fields(securityTxt(NOW_MS)).Contact).toBe(`${SITE.repository}/security/advisories/new`);
	});

	it('names its own address on the site', () => {
		expect(fields(securityTxt(NOW_MS)).Canonical).toBe(`${SITE.url}${SECURITY_TXT_PATH}`);
	});

	// RFC 9116 §2.5.5: an expiry more than a year ahead is not to be trusted.
	it('expires later than the request, by less than a year', () => {
		const expiresMs = Date.parse(fields(securityTxt(NOW_MS)).Expires);
		expect(expiresMs).toBeGreaterThan(NOW_MS);
		expect(expiresMs - NOW_MS).toBeLessThan(YEAR_MS);
	});

	it('is served as plain text at its well-known address', async () => {
		const answer = await GET({} as Parameters<typeof GET>[0]);
		expect(answer.headers.get('content-type')).toBe('text/plain; charset=utf-8');
		expect(fields(await answer.text()).Contact).toContain('/security/advisories/new');
	});
});
