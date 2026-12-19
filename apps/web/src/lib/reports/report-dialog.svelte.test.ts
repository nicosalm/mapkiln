// The app's own styles: axe judges the dialog as it is drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PagePart from '../testing/page-part.svelte';
import ReportDialog from './report-dialog.svelte';
import { ACCOUNT_REASONS, reportAccountPath, WORLD_REASONS } from './reports';

const WORLD = {
	kind: 'world',
	id: '00000000-0000-4000-8000-000000000001',
	name: 'Hollin',
} as const;
const ACCOUNT = {
	kind: 'account',
	id: '00000000-0000-4000-8000-000000000002',
	name: 'Bo Reyes',
} as const;

async function shown(
	target: typeof WORLD | typeof ACCOUNT,
	send = vi.fn(async () => new Response(null, { status: 204 })),
) {
	const onreported = vi.fn();
	const host = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		host.remove();
	});
	await render(PagePart, {
		target: host,
		props: { component: ReportDialog, props: { open: true, target, onreported, send } },
	});
	return { send, onreported };
}

describe('the report dialog', () => {
	it('offers a world’s reasons, each saying what it covers, and sends the one chosen with its details', async () => {
		const { send, onreported } = await shown(WORLD);
		const dialog = page.getByRole('dialog', { name: 'Report “Hollin”' });
		for (const reason of Object.values(WORLD_REASONS))
			await expect.element(dialog.getByText(reason.says)).toBeVisible();
		await dialog.getByRole('radio', { name: WORLD_REASONS.spam.label }).click();
		await dialog.getByLabelText('Details').fill('Links elsewhere');
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await dialog.getByRole('button', { name: 'Report', exact: true }).click();
		await expect.poll(() => onreported.mock.calls.length).toBe(1);
		expect(onreported).toHaveBeenCalledWith('spam');
		expect(send).toHaveBeenCalledWith(
			`/api/gallery/${WORLD.id}/flag`,
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ kind: 'spam', note: 'Links elsewhere' }),
			}),
		);
	});

	it('turns a copyright claim into the copyright notice, the world’s link already in it', async () => {
		await shown(WORLD);
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('radio', { name: WORLD_REASONS.copyright.label }).click();
		const notice = dialog.getByRole('form', { name: 'Copyright notice' });
		await expect.element(notice).toBeVisible();
		await expect
			.element(notice.getByLabelText('World link'))
			.toHaveValue(`${location.origin}/w/${WORLD.id}`);
		expect(dialog.getByRole('button', { name: 'Report', exact: true }).elements()).toEqual([]);
	});

	it('offers a person’s reasons, and sends a report of the account', async () => {
		const { send } = await shown(ACCOUNT);
		const dialog = page.getByRole('dialog', { name: 'Report Bo Reyes' });
		for (const reason of Object.values(ACCOUNT_REASONS))
			await expect.element(dialog.getByText(reason.label, { exact: true })).toBeVisible();
		expect(dialog.getByRole('radio', { name: WORLD_REASONS.copyright.label }).elements()).toEqual(
			[],
		);
		await dialog.getByRole('radio', { name: ACCOUNT_REASONS.photo.label }).click();
		await dialog.getByRole('button', { name: 'Report', exact: true }).click();
		await expect.poll(() => send.mock.calls.length).toBe(1);
		expect(send).toHaveBeenCalledWith(
			reportAccountPath(ACCOUNT.id),
			expect.objectContaining({ body: JSON.stringify({ kind: 'photo', note: '' }) }),
		);
	});
});
