// The app's own styles: axe judges the picker as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { INITIALS } from '../../account/settings.svelte';
import PagePart from '../../testing/page-part.svelte';
import AvatarPicker from './avatar-picker.svelte';

/** The avatar in use, `size-12`. */
const LARGE_PX = 48;
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const PHOTOS = [
	{ source: 'google', url: `${PIXEL}#google` },
	{ source: 'github', url: `${PIXEL}#github` },
];

async function shown(chosen: string, onchoose = vi.fn(), more: Record<string, unknown> = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: {
			component: AvatarPicker,
			props: { name: 'Ada Lane', photos: PHOTOS, chosen, onchoose, ...more },
		},
	});
	return onchoose;
}

const use = (name: string) => page.getByRole('button', { name: `Use your ${name}` });
const largeSrc = () =>
	document.querySelector<HTMLImageElement>('[role="img"][aria-label^="Your avatar"] img')?.src;

describe('avatar picker', () => {
	it('shows the one in use large and only the others small, centered on it', async () => {
		await shown('github');
		expect(largeSrc()).toContain('#github');
		await expect.element(use('Google photo')).toBeVisible();
		await expect.element(use('initials, AL')).toBeVisible();
		expect(use('GitHub photo').elements()).toEqual([]);
		const middles = [...document.querySelectorAll('main [role="img"], main li')].map((el) => {
			const box = el.getBoundingClientRect();
			return Math.round(box.top + box.height / 2);
		});
		expect(new Set(middles).size).toBe(1);
		// The large one is as tall as its circle, photo or initials, so choosing moves nothing up or down.
		const large = document
			.querySelector('[role="img"][aria-label^="Your avatar"]')
			?.getBoundingClientRect();
		expect(large?.height).toBe(LARGE_PX);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('shows the photo the account already has before its ways of signing in are read', async () => {
		await shown('google', vi.fn(), { photos: [], photo: `${PIXEL}#kept` });
		expect(largeSrc()).toContain('#kept');
		await expect
			.element(page.getByRole('img', { name: 'Your avatar, your Google photo' }))
			.toBeVisible();
		expect(use('Google photo').elements()).toEqual([]);
	});

	it('chooses another by click or from the keyboard', async () => {
		const onchoose = await shown('google');
		await use('initials, AL').click();
		expect(onchoose).toHaveBeenLastCalledWith(INITIALS);
		(use('GitHub photo').element() as HTMLButtonElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(onchoose).toHaveBeenLastCalledWith('github');
	});

	it('shows initials large where none is chosen, and holds a place for a photo of one’s own', async () => {
		await shown(INITIALS);
		await expect
			.element(page.getByRole('img', { name: 'Your avatar, your initials, AL' }))
			.toBeVisible();
		await expect.element(page.getByText('A photo of your own, to come')).toBeInTheDocument();
		expect(page.getByRole('button').elements()).toHaveLength(PHOTOS.length);
	});
});
