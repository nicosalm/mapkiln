import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { ADMIN_PAGE_ROWS } from '../../admin/paging';
import { frame } from '../landing/test-frame';
import Paged from './paged.svelte';

const LIST = createRawSnippet(() => ({
	render: () => '<ul aria-label="Accounts"><li>Ada</li></ul>',
}));
const props = (total: number) => ({
	total,
	pageIndex: 0,
	href: (index: number) => `?page=${index + 1}`,
	noun: ['account', 'accounts'] as const,
	label: 'Pages of accounts',
	children: LIST,
});

describe('a paged list', () => {
	it('has its pager over it and under it where it runs to more than one page, each named apart', async () => {
		await render(Paged, { target: frame(640), props: props(ADMIN_PAGE_ROWS * 2) });
		const navs = page
			.getByRole('navigation')
			.elements()
			.map((nav) => nav.getAttribute('aria-label'));
		expect(navs).toEqual(['Pages of accounts', 'Pages of accounts, at the end']);
		const [over, under] = page.getByRole('navigation').elements();
		const list = page.getByRole('list', { name: 'Accounts' }).element();
		expect(over?.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(
			list.compareDocumentPosition(under as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it('says only how many it holds over a list of one page, with nothing under it', async () => {
		await render(Paged, { target: frame(640), props: props(3) });
		await expect.element(page.getByText('3 accounts')).toBeVisible();
		expect(page.getByRole('navigation').elements()).toEqual([]);
	});
});
