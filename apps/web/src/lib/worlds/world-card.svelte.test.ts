// The app's own styles: axe judges the card as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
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
/** A picture of one opaque pixel: enough for an image to load. */
const PICTURE =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function shown(preview?: string) {
	// A card stands in a list on the worlds page.
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const handlers = { onrename: () => {}, onexport: () => {}, ondelete: () => {} };
	const props = { world: WORLD, now: NOW, preview, ...handlers };
	return render(WorldCard, { target, props });
}

const link = () => page.getByRole('link', { name: /Aldmark/ });
const picture = () => document.querySelector<HTMLImageElement>('[data-slot="world-preview"] img');

describe('world card', () => {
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
		const other = PICTURE.replace('YPhf', 'YPhg');
		await screen.rerender({ preview: other });
		await expect.poll(() => picture()?.getAttribute('src')).toBe(other);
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
