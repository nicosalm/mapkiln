// The app's own styles: axe judges the section as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import PagePart from '../testing/page-part.svelte';
import { FOUNDER_OFFER_API, type OfferState } from './founder';
import FounderSection from './founder-section.svelte';

const OPEN: OfferState = { places: 200, sold: 37, closesAt: null, open: true, checkout: true };
const server = (offer: OfferState) =>
	vi.fn<typeof fetch>(async (input) =>
		String(input) === FOUNDER_OFFER_API ? new Response(JSON.stringify(offer)) : new Response('{}'),
	);

const shown = (props: Record<string, unknown> = {}) =>
	render(PagePart, {
		target: frame(1100),
		props: {
			component: FounderSection,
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
const part = (slot: string) => {
	const drawn = block().element().querySelector<HTMLElement>(`[data-slot="${slot}"]`);
	if (!drawn) throw new Error(`no ${slot} drawn`);
	return drawn;
};
const meter = () => part('places');
/** Wide enough for the offer to stand beside what it is, and a phone, where it stands below. */
const WIDE = { widthPx: 1280, heightPx: 800 };
const PHONE = { widthPx: 390, heightPx: 844 };
const edges = (drawn: Element) => {
	const { left, right, top, bottom } = drawn.getBoundingClientRect();
	return {
		left: Math.round(left),
		right: Math.round(right),
		top: Math.round(top),
		bottom: Math.round(bottom),
	};
};
/** The line a part's first words stand on: an empty box set before them sits on it. */
const baselineOf = (words: Node) => {
	const probe = document.createElement('span');
	probe.style.cssText = 'display:inline-block;width:0;height:0';
	words.insertBefore(probe, words.firstChild);
	const { top } = probe.getBoundingClientRect();
	probe.remove();
	return Math.round(top);
};

describe('the founder lifetime, as a section of a page', () => {
	it('says what it is and its price, and draws the count as a meter lit for the places taken', async () => {
		await shown();
		await expect.element(heading()).toBeVisible();
		await expect.element(price()).toBeVisible();
		await expect.element(block().getByText('163 of 200 places left.')).toBeVisible();
		expect(meter().getAttribute('aria-hidden')).toBe('true');
		const lit = part('places-taken').getBoundingClientRect().width;
		expect(lit / meter().getBoundingClientRect().width).toBeCloseTo(OPEN.sold / OPEN.places);
		await expect.element(block().getByRole('link', { name: 'Sign in to buy' })).toBeVisible();
	});

	// As a frame of ember with the mascot on it, a large price and a dot for every place, it read as loud.
	it('stands in no frame, with its price in the text’s color and smaller than its heading', async () => {
		await shown();
		await expect.element(price()).toBeVisible();
		const drawn = getComputedStyle(block().element());
		expect(drawn.borderTopWidth).toBe('0px');
		expect(drawn.backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(block().element().querySelector('[data-slot="mascot"]')).toBeNull();
		const [figure, name] = [price().element(), heading().element()].map((part) =>
			getComputedStyle(part),
		);
		expect(figure?.color).toBe(name?.color);
		expect(Number.parseFloat(figure?.fontSize ?? '')).toBeLessThan(
			Number.parseFloat(name?.fontSize ?? ''),
		);
	});

	it('sets the price on the heading’s line beside the text, and under the text on a phone', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await shown();
		await expect.element(price()).toBeVisible();
		expect(baselineOf(price().element())).toBe(baselineOf(heading().element()));
		expect(edges(meter()).left).toBe(edges(price().element()).left);
		await page.viewport(PHONE.widthPx, PHONE.heightPx);
		const text = block().getByText(/^Ultimate for the life of MapKiln/);
		await expect
			.poll(() => edges(price().element()).top)
			.toBeGreaterThan(edges(text.element()).bottom);
		expect(edges(price().element()).left).toBe(edges(heading().element()).left);
	});

	it('moves nothing when a checkout is refused', async () => {
		await page.viewport(WIDE.widthPx, WIDE.heightPx);
		await shown({ signedIn: true });
		await expect.element(price()).toBeVisible();
		const before = edges(meter());
		await block().getByRole('button', { name: 'Buy the founder lifetime' }).click();
		await expect.element(block().getByRole('alert')).toBeVisible();
		expect(edges(meter())).toEqual(before);
	});

	it('says less on the landing page', async () => {
		await shown({ brief: true });
		await expect.element(block().getByText('163 of 200 places left.')).toBeVisible();
		expect(block().element().textContent).not.toContain('its limits never fall');
		expect(block().element().textContent).not.toContain('the only thing for sale');
		document.body.replaceChildren();
		await shown();
		await expect.element(block().getByText(/its limits never fall/)).toBeVisible();
		await expect.element(block().getByText(/the only thing for sale/)).toBeVisible();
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
