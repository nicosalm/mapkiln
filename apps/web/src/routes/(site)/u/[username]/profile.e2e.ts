// A profile (PLAN D135) against the local Supabase, on demand: `ACCOUNTS=1 pnpm --filter web
// test:e2e profile`. The account menu's head leads to it; it shows Supporter, karma, when the
// account joined, the bio and website set in account settings, and the listed worlds most voted or
// latest, to its owner and a signed-out visitor.
import { expect, type Page, test } from '@playwright/test';
import {
	addWorld,
	ageAccount,
	freshEmail,
	grantTier,
	shareWorld,
	signIn,
} from '../../../../lib/testing/accounts';

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');

const NEWEST_FIRST = ['Caldmoor', 'Aldmark', 'Fenmark', 'Holt Isles'];

const worldNames = (page: Page) =>
	page.getByRole('list', { name: /worlds$/ }).getByRole('heading', { level: 2 });

test('the account menu leads to one’s profile, which shows its listed worlds by votes or by listing, to anyone', async ({
	page,
	browser,
}) => {
	const email = freshEmail('profile');
	await signIn(page, email);
	await ageAccount(email);
	const older = await addWorld(email, 'Holt Isles');
	await shareWorld(older, 'listed');
	const newer = await addWorld(email, 'Fenmark');
	await shareWorld(newer, 'listed');
	for (const name of ['Aldmark', 'Caldmoor'])
		await shareWorld(await addWorld(email, name), 'listed');
	await addWorld(email, 'Moorside');
	await grantTier(email, 'supporter');
	await page.reload();

	await page.getByRole('button', { name: 'Account', exact: true }).click();
	const head = page.getByRole('menu').getByRole('menuitem').first();
	// Until the account is read the menu shows only what this browser remembers of it: no username yet.
	await expect(head).toContainText('@');
	const username = (await head.textContent())?.match(/@(\w+)/)?.[1] ?? '';
	await head.click();
	await expect(page).toHaveURL(`/u/${username}`);
	await expect(page.getByText(`@${username}`, { exact: true })).toBeVisible();
	await expect(page.getByText('Supporter', { exact: true })).toBeVisible();
	await expect(page.getByText(/^Joined /)).toBeVisible();
	await expect(
		page.getByRole('img', { name: /^Landfall \(Level 1\), 4 of 5 worlds/ }),
	).toBeVisible();
	await expect(page.getByRole('img', { name: /^Kindling/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Account settings' })).toBeVisible();
	await page.getByRole('radio', { name: 'Latest' }).click();
	// Regression: a profile showed three worlds, with no way to the rest.
	await expect(worldNames(page)).toHaveText(NEWEST_FIRST);
	// Regression: the order was lost on a reload.
	await expect(page).toHaveURL(`/u/${username}?order=latest`);
	await page.reload();
	await expect(page.getByRole('radio', { name: 'Latest' })).toBeChecked();
	await expect(worldNames(page)).toHaveText(NEWEST_FIRST);

	await page.getByRole('link', { name: 'Account settings' }).click();
	await page.getByLabel('Bio').fill('Maps of cold seas.');
	await page.getByLabel('Website').fill('ada.example/maps');
	await page.getByLabel('Website').press('Enter');
	await expect(page.getByText('Profile saved')).toBeVisible();

	const visitor = await (await browser.newContext()).newPage();
	await visitor.goto(`/u/${username.toUpperCase()}`);
	await expect(visitor.getByText(`@${username}`, { exact: true })).toBeVisible();
	await expect(visitor.getByRole('link', { name: 'Account settings' })).toHaveCount(0);
	await expect(visitor.getByText('Maps of cold seas.')).toBeVisible();
	const website = visitor.getByRole('link', { name: 'ada.example/maps' });
	await expect(website).toHaveAttribute('href', 'https://ada.example/maps');
	await expect(website).toHaveAttribute('rel', 'nofollow ugc noopener noreferrer');
	await expect(worldNames(visitor)).toHaveCount(NEWEST_FIRST.length);
	await visitor.goto(`/u/${username}_gone`);
	await expect(visitor.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible();
});
