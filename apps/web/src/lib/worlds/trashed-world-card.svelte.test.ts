// The app's own styles: axe judges the card as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { TRASH_DAYS } from '../account/limits';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { mapPicture } from '../testing/pictures';
import TrashedWorldCard from './trashed-world-card.svelte';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-09T12:00:00Z');
const MOVED = NOW - 6 * DAY_MS;
const PICTURE = mapPicture();
const DAY = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });

const shown = (props: Record<string, unknown> = {}) =>
	render(TrashedWorldCard, {
		target: frame(320),
		props: {
			world: { name: 'Old Fen', deletedAt: MOVED },
			now: NOW,
			onrestore: vi.fn(),
			onerase: vi.fn(),
			...props,
		},
	});

describe('a world in the trash', () => {
	it('shows its picture and name, when it was moved there and the day it is deleted permanently', async () => {
		await shown({ preview: PICTURE });
		await expect.element(page.getByRole('heading', { name: 'Old Fen', level: 2 })).toBeVisible();
		expect(document.querySelector<HTMLImageElement>('[data-slot="world-preview"] img')?.src).toBe(
			PICTURE,
		);
		const lastDay = DAY.format(new Date(MOVED + TRASH_DAYS * DAY_MS));
		await expect
			.element(
				page.getByText(
					`This world was moved to the trash 6 days ago, and will be deleted permanently after ${lastDay}.`,
				),
			)
			.toBeVisible();
		expect(page.getByRole('link').elements()).toEqual([]);
	});

	it('restores it or asks to delete it permanently, each button named for its world', async () => {
		const onrestore = vi.fn();
		const onerase = vi.fn();
		await shown({ onrestore, onerase });
		await page.getByRole('button', { name: 'Restore, Old Fen' }).click();
		expect(onrestore).toHaveBeenCalledOnce();
		const erase = page.getByRole('button', { name: 'Delete permanently, Old Fen' });
		await expect.element(erase).toHaveTextContent('Delete permanently');
		await erase.click();
		expect(onerase).toHaveBeenCalledOnce();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
