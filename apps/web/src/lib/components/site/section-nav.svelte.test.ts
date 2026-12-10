// The app's own styles: the list is left out where the page is narrow, and axe judges it as drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import SectionNav from './section-nav.svelte';

const SECTIONS = [
	{ id: 'profile', label: 'Profile' },
	{ id: 'billing', label: 'Plan and billing' },
	{ id: 'data', label: 'Your data' },
];
/** Taller than the window, so only one section is where the page is read at a time. */
const SECTION_HEIGHT_PX = 900;

/** Shorter than the window: the page ends before one of these reaches its top. */
const SHORT_SECTION_HEIGHT_PX = 150;

/** A page of sections, each headed by the id the list leads to, with the list beside them. */
async function shown(heightsPx: number[] = SECTIONS.map(() => SECTION_HEIGHT_PX)) {
	await page.viewport(1280, 600);
	const target = document.body.appendChild(document.createElement('main'));
	for (const [index, { id, label }] of SECTIONS.entries()) {
		const section = target.appendChild(document.createElement('section'));
		section.style.height = `${heightsPx[index]}px`;
		const heading = section.appendChild(document.createElement('h2'));
		heading.id = id;
		heading.textContent = label;
	}
	onTestFinished(() => {
		target.remove();
		window.scrollTo(0, 0);
	});
	await render(SectionNav, { target, props: { sections: SECTIONS } });
}

const marked = () =>
	page
		.getByRole('navigation', { name: 'Sections' })
		.getByRole('link')
		.elements()
		.filter((link) => link.getAttribute('aria-current') === 'location')
		.map((link) => link.textContent?.trim());

describe('the list of a page’s sections', () => {
	it('leads to each section by its heading, and marks the first as the page opens', async () => {
		await shown();
		await expect
			.element(page.getByRole('link', { name: 'Plan and billing' }))
			.toHaveAttribute('href', '#billing');
		await expect.poll(marked).toEqual(['Profile']);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('marks the section the page is read at as it scrolls', async () => {
		await shown();
		document.getElementById('billing')?.scrollIntoView();
		await expect.poll(marked).toEqual(['Plan and billing']);
		document.getElementById('data')?.scrollIntoView();
		await expect.poll(marked).toEqual(['Your data']);
		document.getElementById('profile')?.scrollIntoView();
		await expect.poll(marked).toEqual(['Profile']);
	});

	it('marks the section chosen from it where the page ends before that section reaches the top', async () => {
		await shown([SECTION_HEIGHT_PX, SHORT_SECTION_HEIGHT_PX, SHORT_SECTION_HEIGHT_PX]);
		await page.getByRole('link', { name: 'Plan and billing' }).click();
		await expect.poll(() => window.scrollY).toBeGreaterThan(0);
		await expect.poll(marked).toEqual(['Plan and billing']);
		window.scrollTo(0, 0);
		await expect.poll(marked).toEqual(['Profile']);
		window.scrollTo(0, document.documentElement.scrollHeight);
		await expect.poll(marked).toEqual(['Your data']);
	});
});
