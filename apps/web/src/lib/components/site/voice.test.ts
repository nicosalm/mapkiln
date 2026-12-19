// The words MapKiln's public copy never uses (PLAN D96): the site's pages and the parts they are
// built from, the copyright forms, the account pages, and the emails. Read from their sources, so
// a word is caught wherever it stands in them.
import { describe, expect, it } from 'vitest';

const ROUTES = '../../../routes/';
/** The routes that hold public copy; a glob cannot name a folder in brackets, so they are picked out here. */
const PUBLIC_ROUTES = ['(site)/', '(app)/account/', '(app)/worlds/', '+error.svelte'];

const READ: Record<string, string> = import.meta.glob(
	[
		'../../../routes/**/*.svelte',
		'./*.{svelte,ts}',
		'../landing/*.svelte',
		'../account/*.svelte',
		'../../billing/*.{svelte,ts}',
		'../../copyright/*.{svelte,ts}',
		'../../server/email/messages.ts',
		'!**/*.test.ts',
	],
	{ query: '?raw', import: 'default', eager: true },
);
const SOURCES = Object.entries(READ).filter(
	([file]) =>
		!file.startsWith(ROUTES) || PUBLIC_ROUTES.some((route) => file.startsWith(`${ROUTES}${route}`)),
);

/** Hype and filler, in whatever form each takes: "elevates" is one, the elevation of a ridge is not. */
const BANNED =
	/\b(unleash\w*|elevat(?:e|es|ed|ing)|seamless\w*|effortless\w*|magical\w*|supercharg\w*|empower\w*|journeys?|embark\w*|next-level|game-chang\w*|cutting-edge|revolutionary)\b/gi;
/** "Whether you're a … or a …". */
const WHETHER = /\bwhether you(?:['’]re| are) an?\b/gi;

const found = (text: string) => [...(text.match(BANNED) ?? []), ...(text.match(WHETHER) ?? [])];

describe('the voice of public copy', () => {
	it('tells hype from the plain words near it', () => {
		expect(found('Unleash your creativity on a seamless journey.')).toEqual([
			'Unleash',
			'seamless',
			'journey',
		]);
		expect(found('Whether you’re a game master or a novelist')).toEqual(['Whether you’re a']);
		expect(found('The elevation of a ridge decides whether a river reaches it.')).toEqual([]);
	});

	it('uses none of the banned words on any page, in any part or in any email', () => {
		const files = SOURCES.map(([file]) => file);
		for (const read of [
			`${ROUTES}(site)/+page.svelte`,
			`${ROUTES}(site)/terms/+page.svelte`,
			`${ROUTES}(app)/account/+page.svelte`,
			'./site.ts',
			'../../billing/founder-section.svelte',
			'../../copyright/notice-form.svelte',
			'../../server/email/messages.ts',
		]) {
			expect(files, read).toContain(read);
		}
		expect(files.filter((file) => /\.test\.|\/admin\/|\/w\//.test(file))).toEqual([]);
		const used = SOURCES.flatMap(([file, text]) => found(text).map((word) => `${file}: ${word}`));
		expect(used).toEqual([]);
	});
});
