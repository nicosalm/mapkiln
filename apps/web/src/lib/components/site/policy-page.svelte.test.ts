// The app's own styles: axe judges the page as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import PolicyPage from './policy-page.svelte';
import PolicySection from './policy-section.svelte';
import { PUBLIC_PAGE_WORDS } from './site';

const SECTIONS = [
	{ id: 'account', label: 'Your account' },
	{ id: 'maps', label: 'Your maps' },
] as const;
const PREAMBLE = 'These terms are an agreement between you and MapKiln.';
const preamble = createRawSnippet(() => ({ render: () => `<div><p>${PREAMBLE}</p></div>` }));
const sections = createRawSnippet(() => ({
	render: () =>
		`<div>${SECTIONS.map(
			(section) =>
				`<section aria-labelledby="${section.id}"><h2 id="${section.id}">${section.label}</h2><p>Text.</p></section>`,
		).join('')}</div>`,
}));
const text = createRawSnippet(() => ({
	render: () =>
		'<div><p><strong>Leads.</strong> A paragraph with <a href="/privacy">a link</a>.</p><ol><li>First</li><li>Second</li></ol></div>',
}));
const emblem = createRawSnippet(() => ({
	render: () => '<div data-testid="emblem" style="width: 78px; height: 78px"></div>',
}));
const PROPS = {
	title: 'Terms of Service',
	summary: 'What you agree to when you use MapKiln.',
	updated: '2026-12-09',
	sections: SECTIONS,
};
/** The pages set out as a policy's, each opening with its public page's summary. */
const POLICY_PAGES = ['/help', '/terms', '/privacy', '/copyright', '/license'] as const;
/** How many lines a summary fills in the head, wide enough for the head's reading measure. */
const SUMMARY_LINES = 2;
/** Wide enough for the list of sections to stand beside the text. */
const WIDE = { widthPx: 1280, heightPx: 800 };

describe('a policy’s page', () => {
	it('names the policy as its one top heading and says when it last changed after its text', async () => {
		await render(PolicyPage, { target: frame(), props: { ...PROPS, children: sections } });
		const title = page.getByRole('heading', { name: 'Terms of Service', level: 1 });
		await expect.element(title).toBeVisible();
		const changed = page.getByText('December 9, 2026').element();
		expect(changed.tagName).toBe('TIME');
		expect(changed.getAttribute('datetime')).toBe('2026-12-09');
		const last = page.getByRole('region', { name: SECTIONS.at(-1)?.label }).element();
		expect(last.compareDocumentPosition(changed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('centers its emblem on the head’s text, ending where the reading column does', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		const target = frame(WIDE.widthPx);
		await render(PolicyPage, { target, props: { ...PROPS, emblem, children: sections } });
		const box = (element: Element | null) => {
			if (!element) throw new Error('Not on the page');
			return element.getBoundingClientRect();
		};
		const picture = box(target.querySelector('[data-testid="emblem"]'));
		const title = page.getByRole('heading', { name: PROPS.title, level: 1 }).element();
		const text = box(title.parentElement);
		const reading = box(page.getByRole('region', { name: SECTIONS[0].label }).element());
		expect(picture.top + picture.height / 2).toBeCloseTo(text.top + text.height / 2, 0);
		expect(picture.right).toBeCloseTo(reading.right, 0);
	});

	it('sets its preamble before the first section, in the sections’ text', async () => {
		await render(PolicyPage, {
			target: frame(),
			props: { ...PROPS, preamble, children: sections },
		});
		const said = page.getByText(PREAMBLE, { exact: true }).element();
		const first = page.getByRole('region', { name: SECTIONS[0].label }).element();
		expect(said.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it.each(POLICY_PAGES)(
		'heads %s with its summary on two lines, where the contents stand beside the text',
		async (path) => {
			await page.viewport(WIDE.widthPx, WIDE.heightPx);
			const { summary } = PUBLIC_PAGE_WORDS[path];
			await render(PolicyPage, {
				target: frame(),
				props: { ...PROPS, summary, children: sections },
			});
			const said = page.getByText(summary).element();
			const style = getComputedStyle(said);
			await document.fonts.load(`${style.fontSize} ${style.fontFamily}`);
			const lineHeightPx = Number.parseFloat(style.lineHeight);
			expect(Math.round(said.getBoundingClientRect().height / lineHeightPx)).toBe(SUMMARY_LINES);
		},
	);

	it('lists its sections, each leading to its heading', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await render(PolicyPage, { target: frame(), props: { ...PROPS, children: sections } });
		const links = page.getByRole('navigation', { name: 'Contents' }).getByRole('link').elements();
		expect(links.map((link) => link.getAttribute('href'))).toEqual(['#account', '#maps']);
		for (const section of SECTIONS) {
			expect(document.getElementById(section.id)?.textContent).toBe(section.label);
		}
	});

	it('numbers a policy’s sections in its contents, so one can be cited, and Help’s not', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		const contents = () =>
			page
				.getByRole('navigation', { name: 'Contents' })
				.getByRole('link')
				.elements()
				.map((link) => link.textContent?.replace(/\s+/g, ' ').trim());
		const policy = await render(PolicyPage, {
			target: frame(),
			props: { ...PROPS, children: sections },
		});
		expect(contents()).toEqual(['1. Your account', '2. Your maps']);
		policy.unmount();
		const { updated: _, ...help } = PROPS;
		await render(PolicyPage, {
			target: frame(),
			props: { ...help, title: 'Help', children: sections },
		});
		expect(contents()).toEqual(['Your account', 'Your maps']);
	});

	it('credits the policies it was adapted from, and only where it was', async () => {
		const plain = await render(PolicyPage, {
			target: frame(),
			props: { ...PROPS, children: sections },
		});
		expect(page.getByText('Adapted from').elements()).toHaveLength(0);
		plain.unmount();
		await render(PolicyPage, {
			target: frame(),
			props: { ...PROPS, children: sections, adapted: true },
		});
		await expect
			.element(page.getByRole('link', { name: 'Basecamp open-source policies' }))
			.toHaveAttribute('href', 'https://github.com/basecamp/policies');
		await expect
			.element(page.getByRole('link', { name: 'CC BY 4.0' }))
			.toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
	});

	it('heads a section by a heading the list can reach, and sets its lists, links and leads', async () => {
		await render(PolicySection, {
			target: frame(),
			props: { id: 'account', title: 'Your account', children: text },
		});
		const section = page.getByRole('region', { name: 'Your account' });
		await expect.element(section).toBeVisible();
		expect(section.getByRole('heading', { level: 2 }).element().id).toBe('account');
		const list = section.getByRole('list').element();
		expect(getComputedStyle(list).listStyleType).toBe('decimal');
		const link = section.getByRole('link', { name: 'a link' }).element();
		expect(getComputedStyle(link).textDecorationLine).toBe('underline');
		const lead = section.getByText('Leads.').element();
		expect(Number(getComputedStyle(lead).fontWeight)).toBeLessThan(700);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		const target = frame();
		await render(PolicyPage, { target, props: { ...PROPS, children: sections, adapted: true } });
		await render(PolicySection, {
			target,
			props: { id: 'text', title: 'Text', children: text },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
