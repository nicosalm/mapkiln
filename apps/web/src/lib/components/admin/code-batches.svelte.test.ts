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
		usesEach: 1,
		uses: 20,
		redeemed: 3,
		madeAt: '2026-12-03T10:00:00Z',
	},
	{
		batch: 'Oak School',
		tier: 'supporter',
		days: null,
		expiresAt: null,
		made: 1,
		usesEach: 1,
		uses: 1,
		redeemed: 0,
		madeAt: '2026-12-02T10:00:00Z',
	},
	{
		batch: 'Site link',
		tier: 'supporter',
		days: 30,
		expiresAt: null,
		made: 1,
		usesEach: 500,
		uses: 500,
		redeemed: 120,
		madeAt: '2026-12-01T10:00:00Z',
	},
];
const code = (name: string, uses: number, maxUses = 1, redeemable = uses < maxUses) => ({
	code: name,
	uses,
	maxUses,
	redeemable,
});
const SHOWN = {
	batch: 'Testers',
	codes: [
		code('BETA-AAAA-BBBB-CCCC', 0),
		code('BETA-DDDD-EEEE-FFFF', 1),
		code('BETA-GGGG-HHHH-JJJJ', 0),
	],
};
const LINK = { batch: 'Site link', codes: [code('SITE-AAAA-BBBB-CCCC', 120, 500)] };
const hrefOf = (batch: string) => `?page=2&batch=${encodeURIComponent(batch)}`;

describe('grant codes in the admin area', () => {
	it('lists each batch with its tier, how long, until when and how many are redeemed', async () => {
		await render(CodeBatches, { target: frame(760), props: { batches: BATCHES, hrefOf } });
		const rows = page.getByRole('list', { name: 'Batches' }).getByRole('listitem');
		await expect.element(rows.nth(0).getByText('Supporter, for 30 days')).toBeVisible();
		await expect.element(rows.nth(0).getByText('Redeemable until Jan 31, 2027')).toBeVisible();
		await expect.element(rows.nth(0).getByText('3 of 20 redeemed')).toBeVisible();
		await expect.element(rows.nth(1).getByText('Supporter, with no end date')).toBeVisible();
		await expect.element(rows.nth(2).getByText('500 uses per code')).toBeVisible();
		await expect.element(rows.nth(2).getByText('120 of 500 redeemed')).toBeVisible();
		await expect.element(rows.nth(0).getByText(/uses per code/)).not.toBeInTheDocument();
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

	it('gives a code for many accounts while it has uses left, with how many', async () => {
		await render(CodeBatches, {
			target: frame(760),
			props: { batches: BATCHES, shown: LINK, hrefOf },
		});
		const codes = page.getByLabelText('1 code with uses left, one per line');
		await expect.element(codes).toHaveValue('SITE-AAAA-BBBB-CCCC');
		await expect.element(codes).toHaveAccessibleDescription('380 uses left.');
	});

	it('says when nothing in a batch can still be redeemed, and offers no deletion then', async () => {
		await render(CodeBatches, {
			target: frame(760),
			props: {
				batches: BATCHES,
				shown: { batch: 'Site link', codes: [code('SITE-AAAA-BBBB-CCCC', 120, 500, false)] },
				hrefOf,
			},
		});
		await expect
			.element(page.getByText('No code in this batch can still be redeemed.'))
			.toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Delete batch' }))
			.not.toBeInTheDocument();
	});

	it('says in its dialog what deleting a batch takes and keeps, and asks why', async () => {
		await render(CodeBatches, {
			target: frame(760),
			props: { batches: BATCHES, shown: SHOWN, hrefOf },
		});
		await page.getByRole('button', { name: 'Delete batch' }).click();
		const dialog = page.getByRole('dialog', { name: 'Delete “Testers”' });
		await expect
			.element(dialog)
			.toHaveAccessibleDescription(
				'Deletes the 2 codes not yet redeemed. The batch stays listed with its redeemed codes, and the accounts that redeemed them keep the plan.',
			);
		await expect.element(dialog.getByLabelText('Reason')).toBeRequired();
		await expect
			.element(dialog.getByRole('button', { name: 'Delete batch' }))
			.toHaveAttribute('type', 'submit');
		// The page answers with the batch still open.
		await expect
			.element(dialog.getByRole('button', { name: 'Delete batch' }).element().closest('form'))
			.toHaveAttribute('action', '?batch=Testers&/delete');
	});

	it('deletes a batch none of whose codes was redeemed whole', async () => {
		await render(CodeBatches, {
			target: frame(760),
			props: {
				batches: BATCHES,
				shown: { batch: 'Oak School', codes: [code('OAK-AAAA-BBBB-CCCC', 0)] },
				hrefOf,
			},
		});
		await page.getByRole('button', { name: 'Delete batch' }).click();
		await expect
			.element(page.getByRole('dialog'))
			.toHaveAccessibleDescription('Deletes the batch and its 1 code.');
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
		await expect.element(page.getByLabelText('Uses per code')).toHaveValue(1);
		await expect
			.element(page.getByLabelText('Uses per code'))
			.toHaveAccessibleDescription(/How many accounts can redeem each code, each once\./);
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
