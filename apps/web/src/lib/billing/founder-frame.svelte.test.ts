// The app's own styles: axe judges the frame as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import { FOUNDER_OFFER_API, type OfferState } from './founder';
import FounderFrame from './founder-frame.svelte';

const OPEN: OfferState = { places: 200, sold: 37, closesAt: null, open: true, checkout: true };
const server = (offer: OfferState) =>
	vi.fn<typeof fetch>(async (input) =>
		String(input) === FOUNDER_OFFER_API ? new Response(JSON.stringify(offer)) : new Response('{}'),
	);

const shown = (props: Record<string, unknown> = {}) =>
	render(PagePart, {
		target: frame(1100),
		props: {
			component: FounderFrame,
			props: {
				signedIn: false,
				founder: false,
				signInHref: '/sign-in?next=%2Fpricing',
				send: server(OPEN),
				...props,
			},
		},
	});

const block = () => page.getByRole('region', { name: 'Founder lifetime' });
const places = () => [...document.querySelectorAll<HTMLElement>('[data-slot="places"] > span')];

describe('the founder lifetime, framed', () => {
	it('says what it is and its price, with a place drawn for each of the offer’s, those taken filled', async () => {
		await shown();
		await expect
			.element(block().getByRole('heading', { name: 'Founder lifetime', level: 2 }))
			.toBeVisible();
		await expect.element(block().getByText('$149')).toBeVisible();
		await expect.element(block().getByText('163 of 200 places left.')).toBeVisible();
		expect(places()).toHaveLength(OPEN.places);
		expect(places().filter((place) => place.dataset.taken === 'true')).toHaveLength(OPEN.sold);
		expect(document.querySelector('[data-slot="places"]')?.getAttribute('aria-hidden')).toBe(
			'true',
		);
		await expect.element(block().getByRole('link', { name: 'Sign in to buy' })).toBeVisible();
	});

	it('stands the mascot on the frame’s upper edge', async () => {
		await shown();
		await expect.element(block().getByText('$149')).toBeVisible();
		const edge = block().element().getBoundingClientRect().top;
		const mascot = block().element().querySelector('[data-slot="mascot"]')?.getBoundingClientRect();
		expect(Math.round(mascot?.bottom ?? 0)).toBe(Math.round(edge));
	});

	it('wears the mark on one’s own avatar once signed in, and on an example’s before', async () => {
		await shown({ signedIn: true, account: { name: 'Bo Reyes' } });
		await expect.element(block().getByText('BR', { exact: true })).toBeVisible();
		document.body.replaceChildren();
		await shown();
		await expect.element(block().getByText('AL', { exact: true })).toBeVisible();
	});

	it('says less on the landing page, and leads to Pricing', async () => {
		await shown({ brief: true });
		await expect
			.element(block().getByRole('link', { name: 'See pricing' }))
			.toHaveAttribute('href', '/pricing');
		expect(block().element().textContent).not.toContain('its limits never fall');
		expect(block().element().textContent).not.toContain('the only thing for sale');
		document.body.replaceChildren();
		await shown();
		await expect.element(block().getByText(/its limits never fall/)).toBeVisible();
		expect(block().getByRole('link', { name: 'See pricing' }).elements()).toEqual([]);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ signedIn: true });
		await expect
			.element(block().getByRole('button', { name: 'Buy the founder lifetime' }))
			.toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
