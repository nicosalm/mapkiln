// The app's own styles: axe judges the card as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import type { ComponentProps } from 'svelte';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import { mapPicture, pictureOf } from '../testing/pictures';
import WorldCard from './world-card.svelte';
import type { WorldSummary } from './world-list';

const NOW = 1_700_000_000_000;
const HOUR_MS = 3_600_000;
const WORLD: WorldSummary = {
	id: 'world_a',
	name: 'Aldmark',
	createdAt: NOW - HOUR_MS * 48,
	updatedAt: NOW - HOUR_MS * 2,
};
/** A world's map: land in its sea, as a card shows one (`world-picture.svelte`). */
const PICTURE = mapPicture();

async function shown(preview?: string, extra: Partial<ComponentProps<typeof WorldCard>> = {}) {
	// A card stands in a list on the worlds page.
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const handlers = { onrename: () => {}, onexport: () => {}, ondelete: () => {} };
	const props = { world: WORLD, now: NOW, preview, ...handlers, ...extra };
	return render(WorldCard, { target, props });
}

const link = () => page.getByRole('link', { name: /Aldmark/ });
const picture = () => document.querySelector<HTMLImageElement>('[data-slot="world-preview"] img');

describe('world card', () => {
	it('offers someone who only views the world neither a new name for it nor a backup of it', async () => {
		const target = document.body.appendChild(document.createElement('main'));
		onTestFinished(() => {
			target.remove();
		});
		const props = {
			world: WORLD,
			now: NOW,
			cloud: true,
			shared: { role: 'viewer' as const },
			onshare: () => {},
		};
		await render(WorldCard, { target, props });
		await page.getByRole('button', { name: 'Options for Aldmark' }).click();
		const items = page.getByRole('menuitem').elements();
		// Regression: someone who cannot share the world was offered Share, which only lists its members.
		expect(items.map((item) => item.textContent?.trim())).toEqual(['Members']);
	});

	// Regression: a backup taken from the card, which can wait on the world's room, showed nothing
	// while it was made.
	it('says while a backup of it is being made, its dot pulsing', async () => {
		await shown(undefined, { exporting: true });
		const said = page.getByText('Exporting...');
		await expect.element(said).toBeVisible();
		expect(
			said.element().closest('[data-slot="busy"]')?.querySelector('[data-busy-dot]'),
		).not.toBeNull();
	});

	// Regression: how a world was open stood as a line of words ("Listed in the gallery, only you").
	it('says in its corner that a world is open, and nothing of a private one', async () => {
		const card = async (visibility: 'listed' | 'private') => {
			const target = document.body.appendChild(document.createElement('main'));
			onTestFinished(() => {
				target.remove();
			});
			await render(PagePart, {
				target,
				props: { component: WorldCard, props: { world: WORLD, now: NOW, cloud: true, visibility } },
			});
		};
		await card('listed');
		await expect
			.element(page.getByRole('img', { name: 'Public in the Worlds gallery' }))
			.toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		document.querySelector('main')?.remove();
		await card('private');
		expect(page.getByRole('img', { name: 'Public in the Worlds gallery' }).elements()).toEqual([]);
	});

	it('shows the world’s picture across its top, as part of the link that opens the world', async () => {
		await shown(PICTURE);
		await expect.element(link()).toHaveAttribute('href', '/w/world_a');
		await expect.poll(() => picture()?.complete && (picture()?.naturalWidth ?? 0) > 0).toBe(true);
		expect(link().element().contains(picture())).toBe(true);
		// The picture says nothing the name does not: the link is called by the world's name and state.
		await expect.element(link()).toHaveAccessibleName(/^Aldmark Edited /);
		expect(picture()?.alt).toBe('');
	});

	it('keeps the picture’s place for a world that has none yet', async () => {
		await shown();
		expect(picture()).toBeNull();
		const place = document.querySelector<HTMLElement>('[data-slot="world-preview"]');
		expect(place).not.toBeNull();
		const { width, height } = place?.getBoundingClientRect() ?? { width: 0, height: 0 };
		expect(width / height).toBeCloseTo(2, 1);
		await expect.element(link()).toHaveAccessibleName(/^Aldmark Edited /);
	});

	it('takes another picture when the page’s color scheme changes', async () => {
		const screen = await shown(PICTURE);
		const other = pictureOf('midnightblue', 'darkolivegreen');
		await screen.rerender({ preview: other });
		await expect.poll(() => picture()?.getAttribute('src')).toBe(other);
	});

	describe('saying that its world is about to be opened', () => {
		/** A card that records what it says, and whose link goes nowhere when clicked. */
		async function listened() {
			const said: string[] = [];
			await shown(PICTURE, {
				onrest: () => said.push('rest'),
				onleave: () => said.push('leave'),
				onpress: () => said.push('press'),
			});
			link()
				.element()
				.addEventListener('click', (event) => event.preventDefault());
			// The pointer stays wherever an earlier test left it, which may be over this card.
			await link().unhover();
			said.length = 0;
			return said;
		}
		const menu = () => page.getByRole('button', { name: 'Options for Aldmark' });

		it('says when the pointer comes to it, presses it and leaves it', async () => {
			const said = await listened();
			await link().hover();
			expect(said).toEqual(['rest']);
			// A press also brings the focus to the link, which says it is come to once more: the
			// prefetcher takes a world meant again while preparing as the same preparing.
			await link().click();
			expect(said).toEqual(['rest', 'press', 'rest']);
			await link().unhover();
			expect(said).toEqual(['rest', 'press', 'rest', 'leave']);
		});

		it('says when the keyboard comes to it and goes on past it', async () => {
			const said = await listened();
			await userEvent.tab();
			await expect.element(link()).toHaveFocus();
			expect(said).toEqual(['rest']);
			await userEvent.tab();
			await expect.element(menu()).toHaveFocus();
			expect(said).toEqual(['rest', 'leave']);
		});

		it('says nothing of the menu beside it: opening that does not mean opening the world', async () => {
			const said = await listened();
			await link().hover();
			await menu().hover();
			expect(said).toEqual(['rest', 'leave']);
			await menu().click();
			await expect.element(page.getByRole('menu')).toBeVisible();
			expect(said).toEqual(['rest', 'leave']);
		});
	});

	it('has no accessibility violations with a picture', async () => {
		await shown(PICTURE);
		await expect.element(link()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('has no accessibility violations without one', async () => {
		await shown();
		await expect.element(link()).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
