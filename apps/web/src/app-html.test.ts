// The visit counter's tag in the HTML shell (PLAN D37): it must send nothing from a page whose
// address or title carries a secret or a private name. Patterns are matched as Rybbit matches
// them: against the path alone, whole, `*` within a segment and `**` across them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SHELL = readFileSync(new URL('./app.html', import.meta.url), 'utf8');

function skipPatterns(): string[] {
	const attribute = /data-skip-patterns='([^']*)'/.exec(SHELL)?.[1];
	return attribute ? (JSON.parse(attribute) as string[]) : [];
}

function matches(pattern: string, path: string): boolean {
	const source = pattern
		.split('**')
		.map((part) =>
			part
				.split('*')
				.map((piece) => piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
				.join('[^/]+'),
		)
		.join('.*');
	return new RegExp(`^${source}$`).test(path);
}

const skipped = (path: string) => skipPatterns().some((pattern) => matches(pattern, path));

describe('the visit counter', () => {
	it('sends nothing from the editor, a code, signing in, the admin area or the card renderer', () => {
		for (const path of [
			'/w/7814eae4-c298-4bfd-8c27-d7aa6067d2c6',
			'/redeem/BETA-AAAA-BBBB-CCCC',
			'/sign-in',
			'/admin',
			'/admin/accounts/7814eae4-c298-4bfd-8c27-d7aa6067d2c6',
			'/render/card/7814eae4-c298-4bfd-8c27-d7aa6067d2c6',
		]) {
			expect(skipped(path), path).toBe(true);
		}
	});

	it('counts the site’s own pages', () => {
		for (const path of ['/', '/gallery', '/pricing', '/about', '/worlds', '/account', '/join']) {
			expect(skipped(path), path).toBe(false);
		}
	});
});
