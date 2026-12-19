// The app's own styles: axe judges contrast as the offer is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { FOUNDER_CHECKOUT_API, FOUNDER_OFFER_API, type OfferState } from './founder';
import FounderOffer from './founder-offer.svelte';

const OPEN: OfferState = {
	places: 200,
	sold: 37,
	closesAt: '2027-03-04T00:00:00Z',
	open: true,
	checkout: true,
};

/** The app's server: the offer, and what a checkout answers. */
function server(
	offer: OfferState,
	checkout: { status: number; body: unknown } = {
		status: 200,
		body: { url: 'https://checkout.stripe.test/cs_1' },
	},
) {
	return vi.fn<typeof fetch>(async (input) =>
		String(input) === FOUNDER_OFFER_API
			? new Response(JSON.stringify(offer))
			: new Response(JSON.stringify(checkout.body), { status: checkout.status }),
	);
}

const shown = (props: {
	signedIn: boolean;
	founder: boolean;
	send: typeof fetch;
	go?: (url: string) => void;
	drawn?: boolean;
}) =>
	render(FounderOffer, {
		target: frame(560),
		props: { signInHref: '/sign-in?next=%2Fpricing', ...props },
	});

describe('the founder offer', () => {
	it('says how many places are left and until when, and buys at Stripe’s checkout', async () => {
		const send = server(OPEN);
		const go = vi.fn();
		await shown({ signedIn: true, founder: false, send, go });
		await expect
			.element(page.getByText(/^163 of 200 places left, until Mar \d, 2027\.$/))
			.toBeVisible();
		await page.getByRole('button', { name: 'Buy the founder lifetime' }).click();
		await expect.poll(() => go.mock.calls.length).toBe(1);
		expect(go).toHaveBeenCalledWith('https://checkout.stripe.test/cs_1');
		expect(send).toHaveBeenCalledWith(FOUNDER_CHECKOUT_API, { method: 'POST' });
	});

	it('leads someone signed out to sign in, and tells a founder they hold it', async () => {
		await shown({ signedIn: false, founder: false, send: server(OPEN) });
		await expect
			.element(page.getByRole('link', { name: 'Sign in to buy' }))
			.toHaveAttribute('href', '/sign-in?next=%2Fpricing');
		document.body.replaceChildren();
		await shown({ signedIn: true, founder: true, send: server(OPEN) });
		await expect.element(page.getByText('You hold the founder lifetime.')).toBeVisible();
		expect(page.getByRole('button').elements()).toEqual([]);
	});

	it('offers nothing to buy once the offer ends, or where checkout is not open', async () => {
		await shown({ signedIn: true, founder: false, send: server({ ...OPEN, open: false }) });
		await expect.element(page.getByText('The founder offer has ended.')).toBeVisible();
		expect(page.getByRole('button').elements()).toEqual([]);
		document.body.replaceChildren();
		await shown({
			signedIn: true,
			founder: false,
			send: server({ ...OPEN, checkout: false, closesAt: null }),
		});
		await expect.element(page.getByText('163 of 200 places left.')).toBeVisible();
		await expect.element(page.getByText('Checkout is not open yet.')).toBeVisible();
	});

	it('says why a checkout was not opened', async () => {
		await shown({
			signedIn: true,
			founder: false,
			send: server(OPEN, { status: 409, body: { reason: 'closed' } }),
		});
		await page.getByRole('button', { name: 'Buy the founder lifetime' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('The founder offer has ended.');
		await expect
			.element(page.getByRole('button', { name: 'Buy the founder lifetime' }))
			.toBeEnabled();
	});

	// Regression: the offer took no room until it was read, so the price over it and the page
	// under it moved when its count arrived.
	it.each([true, false])(
		'takes its room before the offer is read, so nothing moves when it arrives (drawn: %s)',
		async (drawn) => {
			let answer: (response: Response) => void = () => {};
			const send = vi.fn<typeof fetch>(
				() =>
					new Promise<Response>((resolve) => {
						answer = resolve;
					}),
			);
			await shown({ signedIn: true, founder: false, send, drawn });
			const offer = () => document.querySelector('[data-slot="founder-offer"]');
			await expect.poll(offer).toBeTruthy();
			const before = offer()?.getBoundingClientRect().height;
			expect(document.querySelectorAll('[data-slot="places"]')).toHaveLength(drawn ? 1 : 0);
			answer(new Response(JSON.stringify(OPEN)));
			await expect
				.element(page.getByRole('button', { name: 'Buy the founder lifetime' }))
				.toBeVisible();
			expect(offer()?.getBoundingClientRect().height).toBe(before);
		},
	);

	it('lights as much of the meter as there are places taken, and none before the offer is read', async () => {
		const lit = () => {
			const meter = document.querySelector('[data-slot="places"]');
			const taken = document.querySelector('[data-slot="places-taken"]');
			if (!meter || !taken) throw new Error('no meter drawn');
			return taken.getBoundingClientRect().width / meter.getBoundingClientRect().width;
		};
		// No offer kept from a test before this one: nothing is known until the server answers.
		localStorage.clear();
		let answer: (response: Response) => void = () => {};
		const send = vi.fn<typeof fetch>(
			() =>
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
		);
		await shown({ signedIn: true, founder: false, send, drawn: true });
		await expect.poll(() => document.querySelector('[data-slot="places"]')).toBeTruthy();
		expect(lit()).toBe(0);
		expect(document.querySelector('[data-slot="places"]')?.getAttribute('aria-hidden')).toBe(
			'true',
		);
		answer(new Response(JSON.stringify(OPEN)));
		await expect.poll(lit).toBeCloseTo(OPEN.sold / OPEN.places);
	});

	it('draws the offer this browser read last until the server answers, then the server’s', async () => {
		await shown({ signedIn: true, founder: false, send: server({ ...OPEN, sold: 41 }) });
		await expect.element(page.getByText(/^159 of 200 places left/)).toBeVisible();
		document.body.replaceChildren();

		let answer: (response: Response) => void = () => {};
		const send = vi.fn<typeof fetch>(
			() =>
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
		);
		await shown({ signedIn: true, founder: false, send });
		expect(document.body.textContent).toMatch(/159 of 200 places left/);
		expect(page.getByRole('button', { name: 'Buy the founder lifetime' }).elements()).toHaveLength(
			1,
		);
		answer(new Response(JSON.stringify({ ...OPEN, sold: 42 })));
		await expect.element(page.getByText(/^158 of 200 places left/)).toBeVisible();
	});

	it('shows nothing where there is no offer to read', async () => {
		const send = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }));
		await shown({ signedIn: true, founder: false, send, drawn: true });
		await expect.poll(() => document.querySelector('[data-slot="founder-offer"]')).toBeNull();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown({ signedIn: true, founder: false, send: server(OPEN) });
		await expect
			.element(page.getByRole('button', { name: 'Buy the founder lifetime' }))
			.toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
