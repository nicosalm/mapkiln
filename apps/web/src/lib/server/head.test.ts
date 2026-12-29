import { readFileSync } from 'node:fs';
import { SITE } from '@map/shared';
import { describe, expect, it } from 'vitest';
import { PUBLIC_PAGE_WORDS, PUBLIC_PAGES, pageTitle } from '../components/site/site';
import { SERVED } from '../served-head';
import {
	ELLIPSIS,
	escapeHtml,
	INITIAL_MODE_SCRIPT,
	NOTICE_DISMISSED_SCRIPT,
	SITE_PICTURE,
	SUMMARY_MAX_LENGTH,
	summaryOf,
	withHead,
} from './head';
import type { NamedWorld } from './named-world';

const SHELL = '<!doctype html><html><head><meta charset="utf-8" /></head><body></body></html>';
const ORIGIN = 'https://mapkiln.test';
const WORLD: NamedWorld = {
	id: '7814eae4-c298-4bfd-8c27-d7aa6067d2c6',
	name: 'Holt',
	listed: true,
	description: 'Islands in a cold sea.',
	ownerName: 'Ada Lane',
	cardDrawnAtMs: 1_796_000_000_000,
};
const at = (path: string) => new URL(path, ORIGIN);
const WORLD_PAGE = at(`/w/${WORLD.id}`);
const SITE_PICTURE_URL = `${ORIGIN}${SITE_PICTURE.path}`;

/** A JPEG's size in pixels, from the frame header every one carries. */
function jpegSize(bytes: Uint8Array): { widthPx: number; heightPx: number } {
	const MARKER = 0xff;
	const FRAME_STARTS = [0xc0, 0xc1, 0xc2];
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	// After the two bytes that open the file, each segment is a marker, then its own length.
	for (let at = 2; at < view.byteLength; ) {
		if (view.getUint8(at) !== MARKER) throw new Error('not a JPEG');
		if (FRAME_STARTS.includes(view.getUint8(at + 1))) {
			return { heightPx: view.getUint16(at + 5), widthPx: view.getUint16(at + 7) };
		}
		at += 2 + view.getUint16(at + 2);
	}
	throw new Error('a JPEG with no frame');
}

/** What a head holds but the script every page is given. */
const ownOf = (html: string) => html.replace(INITIAL_MODE_SCRIPT, '');
/** The tags written into a shell's head of the page itself, one to a line. */
const written = (html: string) => {
	const own = ownOf(html);
	return own
		.slice(
			own.indexOf('<meta charset="utf-8" />') + '<meta charset="utf-8" />'.length,
			own.indexOf('</head>'),
		)
		.trim()
		.split('\n');
};
const contentOf = (tags: string[], name: string) =>
	tags
		.map((tag) => new RegExp(`(?:name|property)="${name}" content="([^"]*)"`).exec(tag)?.[1])
		.find((content) => content !== undefined);

describe('the head the server writes', () => {
	it('gives every page, once, the script that sets its theme before the body is drawn', () => {
		const pages: [URL, NamedWorld | undefined][] = [
			[at('/'), undefined],
			[at('/worlds'), undefined],
			[WORLD_PAGE, WORLD],
		];
		for (const [url, world] of pages) {
			const html = withHead(SHELL, url, world);
			expect(html.split(INITIAL_MODE_SCRIPT), url.pathname).toHaveLength(2);
			expect(html.indexOf(INITIAL_MODE_SCRIPT), url.pathname).toBeLessThan(html.indexOf('<body>'));
		}
	});

	it('gives a page with no words of its own the site’s name and tagline, marked for no page in particular', () => {
		for (const path of ['/worlds', '/sign-in', WORLD_PAGE.pathname, '/no-such-page']) {
			const tags = written(withHead(SHELL, at(path), undefined));
			expect(tags[0], path).toBe(`<title>${SITE.name}</title>`);
			expect(contentOf(tags, 'description'), path).toBe(SITE.tagline);
			expect(contentOf(tags, 'og:title'), path).toBe(SITE.name);
			expect(contentOf(tags, 'og:image'), path).toBe(SITE_PICTURE_URL);
			expect(contentOf(tags, 'twitter:card'), path).toBe('summary_large_image');
			expect(tags.some((tag) => tag.includes(SERVED) || tag.includes('canonical'))).toBe(false);
		}
	});

	it('names the site’s picture as the file is: a JPEG of the size it says', () => {
		const tags = written(withHead(SHELL, at('/pricing'), undefined));
		expect(contentOf(tags, 'og:image:type')).toBe('image/jpeg');
		expect(contentOf(tags, 'og:image:width')).toBe(String(SITE_PICTURE.widthPx));
		expect(contentOf(tags, 'og:image:height')).toBe(String(SITE_PICTURE.heightPx));
		expect(contentOf(tags, 'og:image:alt')).toBe(SITE_PICTURE.alt);
		const file = readFileSync(new URL('../assets/site/preview.jpg', import.meta.url));
		expect(jpegSize(file)).toEqual({
			widthPx: SITE_PICTURE.widthPx,
			heightPx: SITE_PICTURE.heightPx,
		});
	});

	it('gives each public page of the site its own title, name and summary, shown whole', () => {
		for (const page of PUBLIC_PAGES) {
			const { name, summary } = PUBLIC_PAGE_WORDS[page];
			const tags = written(withHead(SHELL, at(page), undefined));
			expect(tags[0], page).toBe(`<title>${pageTitle(page)}</title>`);
			expect(contentOf(tags, 'description'), page).toBe(summary);
			expect(contentOf(tags, 'og:title'), page).toBe(name);
			expect(contentOf(tags, 'og:description'), page).toBe(summary);
			expect(contentOf(tags, 'og:image'), page).toBe(SITE_PICTURE_URL);
			expect(contentOf(tags, 'twitter:card'), page).toBe('summary_large_image');
			expect(summaryOf(summary), page).toBe(summary);
			// True of this page alone, so the app takes them out when the page changes.
			expect(
				tags.slice(1).every((tag) => tag.includes(SERVED)),
				page,
			).toBe(true);
			expect(
				tags.filter((tag) => tag.includes('name="description"')),
				page,
			).toHaveLength(1);
		}
		expect(pageTitle('/')).toBe(`${SITE.name} - ${SITE.tagline}`);
		expect(pageTitle('/pricing')).toBe(`Pricing - ${SITE.name}`);
		const closed = written(withHead(SHELL, at('/pricing/?from=bar'), undefined));
		expect(contentOf(closed, 'og:title')).toBe('Pricing');
	});

	it('gives a listed world’s page the world’s name, summary, one address and picture', () => {
		const tags = written(withHead(SHELL, WORLD_PAGE, WORLD));
		expect(tags[0]).toBe('<title>Holt - MapKiln</title>');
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
			withHead(SHELL, WORLD_PAGE, {
				id: WORLD.id,
				name: 'Holt',
				listed: true,
				ownerName: 'Ada Lane',
			}),
		);
		expect(contentOf(bare, 'description')).toBe('A world by Ada Lane, made in MapKiln.');
		expect(contentOf(bare, 'og:image')).toBeUndefined();
		expect(contentOf(bare, 'twitter:card')).toBe('summary');
		const nameless = written(
			withHead(SHELL, WORLD_PAGE, { id: WORLD.id, name: 'Holt', listed: true }),
		);
		expect(contentOf(nameless, 'description')).toBe('A world made in MapKiln.');
	});

	it('gives the page of a world open to its link the world’s name and card, and no address of its own', () => {
		const tags = written(
			withHead(SHELL, WORLD_PAGE, {
				id: WORLD.id,
				name: 'Fen',
				listed: false,
				cardDrawnAtMs: WORLD.cardDrawnAtMs,
			}),
		);
		expect(tags[0]).toBe('<title>Fen - MapKiln</title>');
		expect(contentOf(tags, 'og:title')).toBe('Fen');
		expect(contentOf(tags, 'description')).toBe('A world made in MapKiln.');
		expect(contentOf(tags, 'og:image')).toBe(
			`${ORIGIN}/api/worlds/${WORLD.id}/card/light?v=${WORLD.cardDrawnAtMs}`,
		);
		expect(contentOf(tags, 'twitter:card')).toBe('summary_large_image');
		expect(contentOf(tags, 'og:url')).toBeUndefined();
		expect(tags.some((tag) => tag.includes('canonical'))).toBe(false);
		expect(tags.slice(1).every((tag) => tag.includes(SERVED))).toBe(true);
	});

	// Regression: a `$` before a quote or a sign in a world's words was read by `replace` as a
	// pattern, and `$&quot;` put the head's end in the middle of the description.
	it('writes a world’s words whole where they hold a dollar sign', () => {
		const name = "R$&D $` $$ $'";
		const description = 'Traders use the "$" mark.';
		const html = withHead(SHELL, WORLD_PAGE, { ...WORLD, name, description });
		const tags = written(html);
		expect(contentOf(tags, 'og:title')).toBe(escapeHtml(name));
		expect(contentOf(tags, 'og:description')).toBe(escapeHtml(description));
		expect(html.split('</head>')).toHaveLength(2);
	});

	it('writes a world’s own words as text, never as markup', () => {
		const html = withHead(SHELL, WORLD_PAGE, {
			...WORLD,
			name: '</title><script>alert(1)</script>',
			description: 'A "quoted" <b>claim</b> & more\'s',
		});
		expect(ownOf(html)).not.toContain('<script>');
		expect(html).not.toContain('<b>');
		expect(html).toContain('&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; - MapKiln</title>');
		expect(html).toContain(
			'content="A &quot;quoted&quot; &lt;b&gt;claim&lt;/b&gt; &amp; more&#39;s"',
		);
		expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
	});

	it('leaves the title to a page that drew its own on the server', () => {
		const drawn = SHELL.replace('</head>', '<title>Accounts - Admin - MapKiln</title></head>');
		expect(withHead(drawn, at('/admin'), undefined).match(/<title/g)).toHaveLength(1);
	});

	it('sums a long description up on one line, cut at a word', () => {
		expect(summaryOf('  Two\n\nlines   of it. ')).toBe('Two lines of it.');
		const long = `${'A coast of drowned valleys, '.repeat(12)}and more.`;
		const summary = summaryOf(long);
		expect(summary.length).toBeLessThanOrEqual(SUMMARY_MAX_LENGTH);
		expect(summary.endsWith(ELLIPSIS)).toBe(true);
		expect(long.startsWith(summary.slice(0, -ELLIPSIS.length))).toBe(true);
		expect(summary.at(-ELLIPSIS.length - 1)).toMatch(/[A-Za-z]/);
	});
});

describe('what holds for the whole site', () => {
	it('is written into the head of every page, made safe, and nothing where all is as usual', () => {
		const status = { notice: 'Saving is <slow> & "late"', signupsPaused: true };
		const html = withHead(SHELL, at('/pricing'), undefined, [], status);
		expect(html).toContain(
			'<meta name="mapkiln:notice" content="Saving is &lt;slow&gt; &amp; &quot;late&quot;" />',
		);
		expect(html).toContain('<meta name="mapkiln:signups" content="paused" />');
		expect(html.indexOf(NOTICE_DISMISSED_SCRIPT)).toBeGreaterThan(html.indexOf('mapkiln:notice'));
		expect(withHead(SHELL, at('/pricing'), undefined)).not.toContain('mapkiln:');
	});
});
