import '../../routes/layout.css';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import type { GalleryCard as Card } from './gallery';
import GalleryCard from './gallery-card.svelte';

const card: Card = {
	id: '00000000-0000-4000-8000-000000000001',
	name: 'Hollin',
	listedAtMs: 0,
	votes: 3,
	owner: { id: 'u1', name: 'Ada Lane' },
	founder: false,
	voted: false,
	member: false,
};

async function shown(props: Card, eager?: boolean) {
	const target = document.body.appendChild(document.createElement('ul'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: GalleryCard, props: { card: props, vote: async () => props.votes, eager } },
	});
}

describe('a world’s card in the gallery', () => {
	it('opens the world from its name, and shows no picture until one is drawn', async () => {
		await shown(card);
		await expect
			.element(page.getByRole('link', { name: 'Hollin' }))
			.toHaveAttribute('href', `/w/${card.id}`);
		expect(document.querySelector('img')).toBeNull();
	});

	// Regression: a picture that could not be read stood as the browser's broken image.
	it('leaves the picture’s place empty when it cannot be loaded', async () => {
		await shown({ ...card, cardDrawnAtMs: 1 });
		const picture = document.querySelector('img');
		expect(picture?.getAttribute('src')).toContain(`/api/worlds/${card.id}/card/`);
		// The browser's own word that the picture did not load, without waiting on a server for it.
		picture?.dispatchEvent(new Event('error'));
		await expect.poll(() => document.querySelector('img')).toBeNull();
	});

	it('loads its picture with the page on the first screen, and once near the window below it', async () => {
		await shown({ ...card, cardDrawnAtMs: 1 }, true);
		expect(document.querySelector('img')?.loading).toBe('eager');
		document.body.replaceChildren();
		await shown({ ...card, cardDrawnAtMs: 1 });
		expect(document.querySelector('img')?.loading).toBe('lazy');
	});
});
