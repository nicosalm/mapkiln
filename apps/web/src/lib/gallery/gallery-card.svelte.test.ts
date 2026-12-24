import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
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
	voted: false,
	member: false,
};

/** A card's width with two to a row on a phone 390 px across. */
const PHONE_CARD_PX = 163;

async function shown(
	props: Card,
	eager?: boolean,
	onvisibility?: (visibility: string) => void,
	byline?: boolean,
) {
	const target = document.body.appendChild(document.createElement('ul'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: {
			component: GalleryCard,
			props: { card: props, vote: async () => props.votes, eager, onvisibility, byline },
		},
	});
}

describe('a world’s card in the gallery', () => {
	it('opens the world from its name, and says there is no preview until one is drawn', async () => {
		await shown(card);
		await expect
			.element(page.getByRole('link', { name: 'Hollin' }))
			.toHaveAttribute('href', `/w/${card.id}`);
		expect(document.querySelector('img')).toBeNull();
		await expect.element(page.getByText('No preview')).toBeVisible();
	});

	it('leads from its owner’s name to their profile, above the world’s own link', async () => {
		await shown({ ...card, owner: { ...card.owner, username: 'ada_lane' } });
		const owner = page.getByRole('link', { name: 'Ada Lane' });
		await expect.element(owner).toHaveAttribute('href', '/u/ada_lane');
		const box = owner.element().getBoundingClientRect();
		const pointed = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
		expect(pointed?.closest('a')).toBe(owner.element());
	});

	// Regression: two to a row on a phone, a card's vote left its owner's name room for three letters.
	it('shows its owner’s whole name on a card as narrow as the landing page’s on a phone', async () => {
		await shown({ ...card, owner: { ...card.owner, name: 'Ada of Hollin', username: 'ada_lane' } });
		const item = document.querySelector('li');
		if (!item) throw new Error('no card');
		item.style.width = `${PHONE_CARD_PX}px`;
		const owner = page.getByRole('link', { name: 'Ada of Hollin' }).element();
		await expect.poll(() => owner.scrollWidth - owner.clientWidth).toBe(0);
		expect(item.scrollWidth).toBe(item.clientWidth);
	});

	// Regression: on the owner's own profile every card repeated their avatar and name.
	it('leaves out its owner where the page is theirs, and keeps the vote', async () => {
		await shown(
			{ ...card, owner: { ...card.owner, username: 'ada_lane' } },
			false,
			undefined,
			false,
		);
		expect(page.getByText('Ada Lane').elements()).toEqual([]);
		await expect.element(page.getByRole('button', { name: /vote/i })).toBeVisible();
	});

	it('names an owner whose username it was not given without a link', async () => {
		await shown(card);
		await expect.element(page.getByText('Ada Lane')).toBeVisible();
		expect(page.getByRole('link', { name: 'Ada Lane' }).elements()).toEqual([]);
	});

	// Regression: a picture that could not be read stood as the browser's broken image.
	it('says there is no preview when the picture cannot be loaded', async () => {
		await shown({ ...card, cardDrawnAtMs: 1 });
		const picture = document.querySelector('img');
		expect(picture?.getAttribute('src')).toContain(`/api/worlds/${card.id}/card/`);
		// The browser's own word that the picture did not load, without waiting on a server for it.
		picture?.dispatchEvent(new Event('error'));
		await expect.poll(() => document.querySelector('img')).toBeNull();
		await expect.element(page.getByText('No preview')).toBeVisible();
	});

	it('offers its owner the world’s visibility, and takes it out of the gallery as chosen', async () => {
		const onvisibility = vi.fn();
		await shown(card, false, onvisibility);
		await page.getByRole('button', { name: 'Options for Hollin' }).click();
		await expect.element(page.getByRole('menuitemradio', { name: 'Gallery' })).toBeChecked();
		await page.getByRole('menuitemradio', { name: 'Private' }).click();
		expect(onvisibility).toHaveBeenCalledWith('private');
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('has no menu on a world someone else owns', async () => {
		await shown(card);
		expect(page.getByRole('button', { name: 'Options for Hollin' }).elements()).toEqual([]);
	});

	it('loads its picture with the page on the first screen, and once near the window below it', async () => {
		await shown({ ...card, cardDrawnAtMs: 1 }, true);
		expect(document.querySelector('img')?.loading).toBe('eager');
		document.body.replaceChildren();
		await shown({ ...card, cardDrawnAtMs: 1 });
		expect(document.querySelector('img')?.loading).toBe('lazy');
	});
});
