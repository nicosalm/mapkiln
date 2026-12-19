// The parts site pages are built of (PLAN D131), with the app's own styles, as axe judges them.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import MapWindow from './map-window.svelte';
import QuestionList from './question-list.svelte';
import SiteBand from './site-band.svelte';

const words = createRawSnippet(() => ({ render: () => '<h2 id="band-heading">A band</h2>' }));
const picture = createRawSnippet(() => ({
	render: () => '<img alt="The archipelago in the Atlas style." width="4" height="3" />',
}));
const QUESTIONS = [
	{ q: 'Do I need an account?', a: 'Not to start.' },
	{ q: 'How do I cancel?', a: 'With one click in the app.' },
];

describe('a band of a site page', () => {
	it('is a region named by its heading, on the editor’s dots where it asks for them', async () => {
		const target = frame();
		await render(SiteBand, {
			target,
			props: { labelledBy: 'band-heading', dots: true, children: words },
		});
		await expect.element(page.getByRole('region', { name: 'A band' })).toBeVisible();
		const band = target.querySelector<HTMLElement>('[data-slot="site-band"]');
		expect(getComputedStyle(band ?? document.body).backgroundImage).toContain('radial-gradient');
	});
});

describe('a map framed as the editor frames one', () => {
	it('names its style over the picture and reads off what is given under it', async () => {
		await render(MapWindow, {
			target: frame(),
			props: { title: 'Parchment', readouts: ['PNG up to 8K', 'SVG'], children: picture },
		});
		const figure = page.getByRole('figure', { name: 'Parchment' });
		await expect
			.element(figure.getByRole('img', { name: 'The archipelago in the Atlas style.' }))
			.toBeVisible();
		expect(
			figure
				.getByRole('listitem')
				.elements()
				.map((item) => item.textContent),
		).toEqual(['PNG up to 8K', 'SVG']);
	});
});

describe('questions on a site page', () => {
	it('sets each question over its answer, in the order given', async () => {
		await render(QuestionList, { target: frame(), props: { items: QUESTIONS } });
		const terms = page.getByRole('term').elements();
		expect(terms.map((term) => term.textContent)).toEqual(QUESTIONS.map((item) => item.q));
		await expect.element(page.getByRole('definition').first()).toHaveTextContent('Not to start.');
	});
});

describe('the parts together', () => {
	it.each(['light', DARK_CLASS])('pass axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		const target = frame();
		await render(SiteBand, {
			target,
			props: { labelledBy: 'band-heading', dots: true, children: words },
		});
		await render(MapWindow, {
			target,
			props: { title: 'Atlas', readouts: ['SVG'], children: picture },
		});
		await render(QuestionList, { target, props: { items: QUESTIONS } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
