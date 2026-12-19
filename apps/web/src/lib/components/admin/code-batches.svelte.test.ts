// The app's own styles: axe judges contrast as the page part is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { CodeBatch } from '../../server/admin/codes';
import { DARK_CLASS, frame } from '../landing/test-frame';
import CodeBatchForm from './code-batch-form.svelte';
import CodeBatches from './code-batches.svelte';

const BATCHES: CodeBatch[] = [
	{
		batch: 'Testers',
		tier: 'supporter',
		days: 30,
		expiresAt: '2027-01-31T23:59:59.999Z',
		made: 20,
		redeemed: 3,
		madeAt: '2026-12-03T10:00:00Z',
	},
	{
		batch: 'Oak School',
		tier: 'supporter',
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
const hrefOf = (batch: string) => `?page=2&batch=${encodeURIComponent(batch)}`;

describe('grant codes in the admin area', () => {
	it('lists each batch with its tier, how long, until when and how many are redeemed', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: BATCHES, hrefOf } });
		const rows = page.getByRole('list', { name: 'Batches' }).getByRole('listitem');
		await expect.element(rows.nth(0).getByText('Supporter for 30 days')).toBeVisible();
		await expect.element(rows.nth(0).getByText('Redeemable until Jan 31, 2027')).toBeVisible();
		await expect.element(rows.nth(0).getByText('3 of 20 redeemed')).toBeVisible();
		await expect.element(rows.nth(1).getByText('Supporter with no end date')).toBeVisible();
		await expect
			.element(rows.nth(0).getByRole('link', { name: 'Testers' }))
			.toHaveAttribute('href', '?page=2&batch=Testers');
	});

	it('gives a batch’s codes not yet redeemed, one per line, to copy', async () => {
		await render(CodeBatches, {
			target: frame(760),
			props: { batches: BATCHES, shown: SHOWN, hrefOf },
		});
		await expect
			.element(page.getByLabelText('2 codes not yet redeemed, one per line'))
			.toHaveValue('BETA-AAAA-BBBB-CCCC\nBETA-GGGG-HHHH-JJJJ');
		await expect.element(page.getByText('No batches yet.')).not.toBeInTheDocument();
	});

	it('asks for the batch’s name first, from the keyboard, and says what each field does', async () => {
		await render(CodeBatchForm, { target: frame(760), props: { labelledBy: 'new-batch' } });
		(page.getByLabelText('Batch name').element() as HTMLElement).focus();
		await userEvent.tab();
		await expect.element(page.getByLabelText('Prefix')).toHaveFocus();
		await expect.element(page.getByLabelText('Batch name')).toBeRequired();
		await expect
			.element(page.getByLabelText('Days'))
			.toHaveAccessibleDescription(/If left blank, it has no end date\./);
		await expect.element(page.getByLabelText('Number of codes')).toHaveValue(10);
	});

	it('says when no batch is made yet', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: [], hrefOf } });
		await expect.element(page.getByText('No batches yet.')).toBeVisible();
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		const target = frame(760);
		const heading = target.appendChild(document.createElement('h2'));
		heading.id = 'new-batch';
		heading.textContent = 'New batch';
		await render(CodeBatchForm, {
			target,
			props: { labelledBy: 'new-batch', message: 'Enter a batch name.' },
		});
		await render(CodeBatches, { target, props: { batches: BATCHES, shown: SHOWN, hrefOf } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
