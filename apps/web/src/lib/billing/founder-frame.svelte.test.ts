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
const heading = () => block().getByRole('heading', { name: 'Founder lifetime', level: 2 });
const price = () => block().getByText('$149', { exact: true });
const places = () => [...document.querySelectorAll<HTMLElement>('[data-slot="places"] > span')];
const mascot = () => {
	const drawn = block().element().querySelector('[data-slot="mascot"]');
	if (!drawn) throw new Error('no mascot drawn');
	return drawn;
};
/** Wide enough for the offer to stand beside what it is, and a phone, where it stands below. */
const WIDE = { widthPx: 1280, heightPx: 800 };
const PHONE = { widthPx: 390, heightPx: 844 };
const edges = (part: Element) => {
	const { left, right, top, bottom } = part.getBoundingClientRect();
	return {
		left: Math.round(left),
		right: Math.round(right),
		top: Math.round(top),
		bottom: Math.round(bottom),
	};
};

describe('the founder lifetime, framed', () => {
	it('says what it is and its price, with a place drawn for each of the offer’s, those taken filled', async () => {
		await shown();
		await expect.element(heading()).toBeVisible();
		await expect.element(price()).toBeVisible();
		await expect.element(block().getByText('163 of 200 places left.')).toBeVisible();
		expect(places()).toHaveLength(OPEN.places);
		expect(places().filter((place) => place.dataset.taken === 'true')).toHaveLength(OPEN.sold);
		expect(document.querySelector('[data-slot="places"]')?.getAttribute('aria-hidden')).toBe(
			'true',
		);
		await expect.element(block().getByRole('link', { name: 'Sign in to buy' })).toBeVisible();
	});

	// The frame read as gaudy with its price and all of its places in the ember.
	it('keeps the ember for the places taken: the price is set as the heading is, and a place still open is drawn in another color', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await shown();
		await expect.element(price()).toBeVisible();
		const line = (part: Element) => {
			const { top, bottom } = edges(part);
			return { top, bottom };
		};
		expect(line(price().element())).toEqual(line(heading().element()));
		expect(getComputedStyle(price().element()).color).toBe(
			getComputedStyle(heading().element()).color,
		);
		const [taken, open] = [places().at(0), places().at(OPEN.sold)];
		if (!taken || !open) throw new Error('no places drawn');
		expect(getComputedStyle(open).borderTopColor).not.toBe(getComputedStyle(taken).backgroundColor);
	});

	it('stands the mascot on the frame’s upper edge, over the end of what the frame holds', async () => {
		await page.viewport(PHONE.widthPx, PHONE.heightPx);
		await shown();
		await expect.element(price()).toBeVisible();
		expect(edges(mascot()).bottom).toBe(edges(block().element()).top);
		expect(edges(mascot()).right).toBe(edges(heading().element()).right);
	});

	// The offer left a sixth of the frame empty beyond it, under the mascot.
	it('stands the offer at the frame’s far edge beside the text, under the mascot, and a refusal moves nothing', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await shown({ signedIn: true });
		const drawn = () => {
			const picture = document.querySelector('[data-slot="places"]');
			if (!picture) throw new Error('no places drawn');
			return edges(picture);
		};
		await expect.element(price()).toBeVisible();
		expect(edges(mascot()).bottom).toBe(edges(block().element()).top);
		expect(drawn().right).toBe(edges(mascot()).right);
		expect(drawn().left).toBe(edges(price().element()).left);
		const before = drawn();
		await block().getByRole('button', { name: 'Buy the founder lifetime' }).click();
		await expect.element(block().getByRole('alert')).toBeVisible();
		expect(drawn()).toEqual(before);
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
