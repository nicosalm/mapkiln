import '../../../routes/layout.css';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { NOTICE_META, PAUSED, SIGNUPS_META, servedStatus } from '../../site-status';
import { DARK_CLASS, frame } from '../landing/test-frame';
import SiteNotice from './site-notice.svelte';

const SLOW = 'Saving may be slow today.';
const bar = () => page.getByRole('region', { name: 'Notice' });
const shown = (notice?: string) => render(SiteNotice, { target: frame(760), props: { notice } });

beforeEach(() => localStorage.clear());

describe('the site’s notice', () => {
	it('stays away once dismissed, until its words change', async () => {
		await shown(SLOW);
		await expect.element(bar()).toHaveTextContent(SLOW);
		await page.getByRole('button', { name: 'Dismiss' }).click();
		await expect.element(bar()).not.toBeInTheDocument();
		await shown(SLOW);
		expect(bar().elements()).toHaveLength(0);
		await shown('Saving is back to normal.');
		await expect.element(bar()).toHaveTextContent('Saving is back to normal.');
	});

	// Regression: over the editor, whose bar runs the window's width, the words and the button to
	// dismiss them stood in from its edges on a wide screen.
	// Regression: on a page drawn on the server a notice put away stood there until the app woke.
	it('is hidden before the app wakes where the page says this browser has put it away', async () => {
		await shown(SLOW);
		document.documentElement.dataset.noticeDismissed = '';
		onTestFinished(() => {
			delete document.documentElement.dataset.noticeDismissed;
		});
		expect(bar().elements()).toHaveLength(0);
		expect(document.querySelector('[data-slot="site-notice"]')).not.toBeNull();
	});

	it('keeps to the site’s column, and over the editor runs to the edges its bar does', async () => {
		const WIDE_PX = 1800;
		const insetPx = async (wide: boolean) => {
			document.body.replaceChildren();
			const target = frame(WIDE_PX);
			await render(SiteNotice, { target, props: { notice: SLOW, wide } });
			const words = page.getByText(SLOW).element().getBoundingClientRect();
			const button = page
				.getByRole('button', { name: 'Dismiss' })
				.element()
				.getBoundingClientRect();
			const outer = target.getBoundingClientRect();
			return [words.left - outer.left, outer.right - button.right];
		};
		expect(await insetPx(true)).toEqual([12, 12]);
		for (const inset of await insetPx(false)) expect(inset).toBeGreaterThan(200);
	});

	it('is not there where none is set', async () => {
		await shown();
		expect(bar().elements()).toHaveLength(0);
	});

	it('is read from what the server wrote in the page, with whether new accounts are paused', () => {
		const head = document.createElement('div');
		expect(servedStatus(head)).toEqual({ notice: undefined, signupsPaused: false });
		for (const [name, content] of [
			[NOTICE_META, SLOW],
			[SIGNUPS_META, PAUSED],
		] as const)
			head.appendChild(Object.assign(document.createElement('meta'), { name, content }));
		expect(servedStatus(head)).toEqual({ notice: SLOW, signupsPaused: true });
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown(SLOW);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
