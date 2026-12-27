import { SITE } from '@map/shared';
import { expect, test } from '@playwright/test';
import { freshEmail, signIn, subscribe } from '../../../lib/testing/accounts';

/** Where Stripe's checkout sends a buyer back to (PLAN D162). */
const PAID = '/worlds?checkout=done';
const PHONE = { width: 390, height: 844 };

test('is titled by the product’s name and described by its tagline, its header leading home', async ({
	page,
}) => {
	await page.goto('/worlds');
	await expect(page).toHaveTitle(`Your worlds - ${SITE.name}`);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', SITE.tagline);
	await expect(page.getByRole('banner').getByRole('link', { name: SITE.name })).toBeVisible();
});

test('switches between light and dark themes', async ({ page }) => {
	await page.goto('/worlds');
	const html = page.locator('html');
	const toggle = page.getByRole('button', { name: 'Dark theme' });
	const account = page.getByRole('button', { name: 'Account', exact: true });
	// A guest has the bar's button; someone signed in chooses in the account menu.
	await expect(toggle.or(account)).toBeVisible();
	const choose = async (dark: boolean) => {
		if (await toggle.count()) {
			if ((await toggle.getAttribute('aria-pressed')) !== String(dark)) await toggle.click();
			await expect(toggle).toHaveAttribute('aria-pressed', String(dark));
		} else {
			await account.click();
			await page.getByRole('menuitemradio', { name: dark ? 'Dark' : 'Light' }).click();
			await page.keyboard.press('Escape');
		}
	};

	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
	await choose(true);
	await expect(html).toHaveClass(/dark/);
	await choose(false);
	await expect(html).not.toHaveClass(/dark/);
});

test('lists a guest’s own worlds alone, with no place held for worlds shared with them', async ({
	page,
}) => {
	await page.goto('/worlds');
	const own = page.getByRole('region', { name: 'Yours' });
	await expect(own.getByRole('button', { name: 'New world' })).toBeVisible();
	await expect(page.getByText('Shared with you')).toHaveCount(0);
	expect(await page.getByRole('main').getByRole('heading').allTextContents()).toEqual([
		'Your worlds',
	]);
});

// Regression: an empty page offered New world twice, and on a phone, which starts no world, nothing.
test('a guest with no worlds is offered one New world, and the way to those in their account', async ({
	page,
}) => {
	await page.goto('/worlds');
	const main = page.getByRole('main');
	await expect(main.getByText('No worlds yet')).toBeVisible();
	await expect(main.getByRole('button', { name: 'New world' })).toHaveCount(1);
	await page.setViewportSize(PHONE);
	await expect(main.getByRole('button', { name: 'New world' })).toHaveCount(0);
	await main.getByRole('link', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/sign-in/);
});

// Regression: New world stood in the page's head until the list had come, and went as it was pressed.
test('a new account is shown New world once its empty list has been read, and only there', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	let answer: () => void = () => {};
	const held = new Promise<void>((resolve) => {
		answer = resolve;
	});
	await page.route('**/rest/v1/rpc/my_worlds*', async (route) => {
		await held;
		await route.continue();
	});
	await signIn(page, freshEmail('new'));
	const main = page.getByRole('main');
	const make = main.getByRole('button', { name: 'New world' });
	await expect(main.getByRole('button', { name: 'Import' })).toBeVisible();
	await expect(make).toHaveCount(0);
	answer();
	await expect(main.getByText('No worlds yet')).toBeVisible();
	await expect(make).toHaveCount(1);
});

test('thanks someone back from Stripe’s checkout over their worlds, once', async ({ page }) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	const email = freshEmail('thanks');
	await signIn(page, email);
	await expect(page.getByText('of 3 cloud worlds')).toBeVisible();
	await subscribe(email);

	await page.goto(PAID);
	const thanks = page.getByRole('dialog', { name: 'Thank you for supporting MapKiln' });
	await expect(thanks.getByText('Your plan')).toBeVisible();
	await thanks.getByRole('button', { name: 'Get back to your worlds' }).click();
	await expect(thanks).toHaveCount(0);
	await expect(page).toHaveURL(/\/worlds$/);
	// The limits on the page are the new plan's, with nothing reloaded.
	await expect(page.getByText('of 50 cloud worlds')).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Your worlds' })).toBeVisible();
	await expect(thanks).toHaveCount(0);
});

test('thanks no guest who opens the address a buyer comes back to', async ({ page }) => {
	await page.goto(PAID);
	await expect(page.getByRole('region', { name: 'Yours' })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('tells someone once that their Supporter has ended', async ({ page }) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	const email = freshEmail('ended');
	await signIn(page, email);
	const word = page.getByRole('dialog', { name: 'Your Supporter plan has ended' });
	await expect(page.getByText('of 3 cloud worlds')).toBeVisible();
	await expect(word).toHaveCount(0);

	await subscribe(email, { ended: true });
	await page.reload();
	await word.getByRole('button', { name: 'Get back to your worlds' }).click();
	await expect(word).toHaveCount(0);
	await page.reload();
	await expect(page.getByText('of 3 cloud worlds')).toBeVisible();
	await expect(word).toHaveCount(0);
});
