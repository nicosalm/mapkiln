// The app's own styles: axe judges contrast as the pager is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import { DARK_CLASS, frame } from '../landing/test-frame';
import Pager from './pager.svelte';

const NOUN = ['account', 'accounts'] as const;
const href = (index: number) => `?page=${index + 1}`;
const shown = (total: number, pageIndex: number) =>
	render(Pager, {
		target: frame(760),
		props: { total, pageIndex, href, noun: NOUN, label: 'Pages of accounts' },
	});
const pages = () => page.getByRole('navigation', { name: 'Pages of accounts' });

describe('a list a page at a time', () => {
	it('says only how many a list holds that fits on one page', async () => {
		await shown(1, 0);
		await expect.element(page.getByText('1 account')).toBeVisible();
		expect(pages().elements()).toEqual([]);
	});

	it('says which rows of how many it shows, with the pages either side', async () => {
		const total = ADMIN_PAGE_ROWS * 4 + 3;
		await shown(total, 1);
		await expect.element(page.getByText(`26–50 of ${total} accounts`)).toBeVisible();
		await expect
			.element(pages().getByRole('link', { name: 'Previous' }))
			.toHaveAttribute('href', '?page=1');
		await expect
			.element(pages().getByRole('link', { name: 'Next' }))
			.toHaveAttribute('href', '?page=3');
	});

	it('has no Next on the last page, and leads back to it from past the end', async () => {
		const total = ADMIN_PAGE_ROWS + 3;
		await shown(total, 1);
		await expect.element(page.getByText(`26–${total} of ${total} accounts`)).toBeVisible();
		expect(pages().getByRole('link', { name: 'Next' }).elements()).toEqual([]);
		document.body.replaceChildren();
		await shown(total, 5);
		await expect.element(page.getByText(`Past the last page of ${total} accounts`)).toBeVisible();
		await expect
			.element(pages().getByRole('link', { name: 'Previous' }))
			.toHaveAttribute('href', '?page=2');
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown(ADMIN_PAGE_ROWS * 3, 1);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
