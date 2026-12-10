import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { SERVED } from '../served-head';
import { escapeHtml, SUMMARY_MAX_LENGTH, summaryOf, withHead } from './head';
import type { ListedWorld } from './listed-world';

const SHELL = '<!doctype html><html><head><meta charset="utf-8" /></head><body></body></html>';
const ORIGIN = 'https://mapkiln.test';
const WORLD: ListedWorld = {
	id: '7814eae4-c298-4bfd-8c27-d7aa6067d2c6',
	name: 'Holt',
	description: 'Islands in a cold sea.',
	ownerName: 'Ada Lane',
	cardDrawnAtMs: 1_796_000_000_000,
};

/** The tags written into a shell's head, one to a line. */
const written = (html: string) =>
	html
		.slice(
			html.indexOf('<meta charset="utf-8" />') + '<meta charset="utf-8" />'.length,
			html.indexOf('</head>'),
		)
		.trim()
		.split('\n');
const contentOf = (tags: string[], name: string) =>
	tags
		.map((tag) => new RegExp(`(?:name|property)="${name}" content="([^"]*)"`).exec(tag)?.[1])
		.find((content) => content !== undefined);

describe('the head the server writes', () => {
	it('gives every page the site’s name and tagline, marked for no page in particular', () => {
		const tags = written(withHead(SHELL, ORIGIN, undefined));
		expect(tags[0]).toBe(`<title>${SITE.name}</title>`);
		expect(contentOf(tags, 'description')).toBe(SITE.tagline);
		expect(contentOf(tags, 'og:title')).toBe(SITE.name);
		expect(contentOf(tags, 'twitter:card')).toBe('summary');
		expect(tags.some((tag) => tag.includes(SERVED) || tag.includes('canonical'))).toBe(false);
	});

	it('gives a listed world’s page the world’s name, summary, one address and picture', () => {
		const tags = written(withHead(SHELL, ORIGIN, WORLD));
		expect(tags[0]).toBe('<title>Holt · MapKiln</title>');
		expect(tags).toContain(`<link rel="canonical" href="${ORIGIN}/w/${WORLD.id}" ${SERVED} />`);
		expect(contentOf(tags, 'description')).toBe('Islands in a cold sea.');
		expect(contentOf(tags, 'og:title')).toBe('Holt');
		expect(contentOf(tags, 'og:url')).toBe(`${ORIGIN}/w/${WORLD.id}`);
		expect(contentOf(tags, 'og:image')).toBe(
			`${ORIGIN}/api/worlds/${WORLD.id}/card/light?v=${WORLD.cardDrawnAtMs}`,
		);
		expect(contentOf(tags, 'og:image:width')).toBe('640');
		expect(contentOf(tags, 'twitter:card')).toBe('summary_large_image');
		// All but the title are marked as the server's, so the app takes them out when the page changes.
		expect(tags.slice(1).every((tag) => tag.includes(SERVED))).toBe(true);
		expect(tags.filter((tag) => tag.includes('name="description"'))).toHaveLength(1);
	});

	it('sums up a world with no description by whose it is, and names no picture until one is drawn', () => {
		const bare = written(
			withHead(SHELL, ORIGIN, { id: WORLD.id, name: 'Holt', ownerName: 'Ada Lane' }),
		);
		expect(contentOf(bare, 'description')).toBe('A world by Ada Lane, made in MapKiln.');
		expect(contentOf(bare, 'og:image')).toBeUndefined();
		expect(contentOf(bare, 'twitter:card')).toBe('summary');
		const nameless = written(withHead(SHELL, ORIGIN, { id: WORLD.id, name: 'Holt' }));
		expect(contentOf(nameless, 'description')).toBe('A world made in MapKiln.');
	});

	it('writes a world’s own words as text, never as markup', () => {
		const html = withHead(SHELL, ORIGIN, {
			...WORLD,
			name: '</title><script>alert(1)</script>',
			description: 'A "quoted" <b>claim</b> & more\'s',
		});
		expect(html).not.toContain('<script>');
		expect(html).not.toContain('<b>');
		expect(html).toContain('&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; · MapKiln</title>');
		expect(html).toContain(
			'content="A &quot;quoted&quot; &lt;b&gt;claim&lt;/b&gt; &amp; more&#39;s"',
		);
		expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
	});

	it('leaves the title to a page that drew its own on the server', () => {
		const drawn = SHELL.replace('</head>', '<title>Accounts · Admin · MapKiln</title></head>');
		expect(withHead(drawn, ORIGIN, undefined).match(/<title/g)).toHaveLength(1);
	});

	it('sums a long description up on one line, cut at a word', () => {
		expect(summaryOf('  Two\n\nlines   of it. ')).toBe('Two lines of it.');
		const long = `${'A coast of drowned valleys, '.repeat(12)}and more.`;
		const summary = summaryOf(long);
		expect(summary.length).toBeLessThanOrEqual(SUMMARY_MAX_LENGTH);
		expect(summary.endsWith('…')).toBe(true);
		expect(long.startsWith(summary.slice(0, -1))).toBe(true);
		expect(summary.at(-2)).toMatch(/[A-Za-z]/);
	});
});
