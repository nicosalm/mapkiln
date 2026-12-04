// The app's own styles: axe judges contrast as the page part is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { CodeBatch } from '../../server/admin/codes';
import { DARK_CLASS, frame } from '../landing/test-frame';
import CodeBatches from './code-batches.svelte';

const BATCHES: CodeBatch[] = [
	{
		batch: 'Testers',
		tier: 'regular',
		days: 30,
		expiresAt: '2027-01-31T23:59:59.999Z',
		made: 20,
		redeemed: 3,
		madeAt: '2026-12-03T10:00:00Z',
	},
	{
		batch: 'Oak School',
		tier: 'ultimate',
		days: null,
		expiresAt: null,
		made: 1,
		redeemed: 0,
		madeAt: '2026-12-02T10:00:00Z',
	},
];
const SHOWN = {
	batch: 'Testers',
	codes: [
		{ code: 'BETA-AAAA-BBBB-CCCC', redeemed: false },
		{ code: 'BETA-DDDD-EEEE-FFFF', redeemed: true },
		{ code: 'BETA-GGGG-HHHH-JJJJ', redeemed: false },
	],
};

describe('grant codes in the admin area', () => {
	it('lists each batch with its tier, how long, until when and how many are redeemed', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: BATCHES } });
		const rows = page.getByRole('list', { name: 'Batches' }).getByRole('listitem');
		await expect.element(rows.nth(0).getByText('Regular 30 days')).toBeVisible();
		await expect.element(rows.nth(0).getByText('Redeems until Jan 31, 2027')).toBeVisible();
		await expect.element(rows.nth(0).getByText('3 of 20 redeemed')).toBeVisible();
		await expect.element(rows.nth(1).getByText('Ultimate for good')).toBeVisible();
		await expect
			.element(rows.nth(0).getByRole('link', { name: 'Testers' }))
			.toHaveAttribute('href', '?batch=Testers');
	});

	it('gives a batch’s codes not yet redeemed, one to a line, to copy', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: BATCHES, shown: SHOWN } });
		await expect
			.element(page.getByLabelText('2 codes not yet redeemed, one to a line'))
			.toHaveValue('BETA-AAAA-BBBB-CCCC\nBETA-GGGG-HHHH-JJJJ');
	});

	it('asks what a batch is for first, from the keyboard', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: [] } });
		(page.getByLabelText('What it is for').element() as HTMLElement).focus();
		await userEvent.tab();
		await expect.element(page.getByLabelText('Prefix')).toHaveFocus();
		await expect.element(page.getByLabelText('What it is for')).toBeRequired();
		await expect.element(page.getByText('No codes are made yet.')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(CodeBatches, {
			target: frame(760),
			props: { batches: BATCHES, shown: SHOWN, message: 'Give what the batch is for.' },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
