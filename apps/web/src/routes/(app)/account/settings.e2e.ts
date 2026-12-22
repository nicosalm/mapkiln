// The profile on the account page as one form: one Save for every field, and leaving with unsaved
// changes asks first.
import { expect, type Page, test } from '@playwright/test';
import { authenticatorCode, freshEmail, signIn } from '../../../lib/testing/accounts';

/** Far enough ahead that Supabase's allowance for a drifting clock does not take the code. */
const WRONG_STEPS_AHEAD = 10;

const leaveDialog = (page: Page) =>
	page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });

test('leaving the account page with unsaved profile changes asks first', async ({ page }) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('unsaved'), '/account');
	const displayName = page.getByLabel('Display name');
	const saved = await displayName.inputValue();
	await displayName.fill('Ada Lane');
	await page.getByLabel('Bio').fill('Maps of cold seas.');

	const leave = leaveDialog(page);
	await page.getByRole('link', { name: 'Your worlds' }).first().click();
	await expect(leave).toBeVisible();
	await leave.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(displayName).toHaveValue('Ada Lane');

	await page.getByRole('link', { name: 'Your worlds' }).first().click();
	await leave.getByRole('button', { name: 'Discard' }).click();
	await expect(page).toHaveURL(/\/worlds$/);
	await page.goto('/account');
	await expect(page.getByLabel('Display name')).toHaveValue(saved);
});

test('one Save keeps every changed field, and a refused field says why beside it', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('profile-form'), '/account');
	const save = page.getByRole('button', { name: 'Save changes' });
	await expect(save).toHaveAttribute('aria-disabled', 'true');

	await page.getByLabel('Bio').fill('Maps of cold seas.');
	await page.getByLabel('Website').fill('not a site');
	await save.click();
	await expect(page.getByLabel('Website')).toBeFocused();
	await expect(page.getByLabel('Website')).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('alert')).toHaveText(/Enter a web address/);

	await page.getByLabel('Website').fill('ada.example');
	await save.click();
	await expect(page.getByText('Profile saved')).toBeVisible();
	await expect(save).toHaveAttribute('aria-disabled', 'true');
	await page.reload();
	await expect(page.getByLabel('Bio')).toHaveValue('Maps of cold seas.');
	await expect(page.getByLabel('Website')).toHaveValue('https://ada.example/');
});

// Regression: the guard returned before it met a reload or a closed tab, which has nowhere to go.
test('reloading or closing the account page with unsaved changes asks the browser first', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('unload'), '/account');
	const unloadHeld = () =>
		page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
	expect(await unloadHeld()).toBe(false);
	await page.getByLabel('Bio').fill('Maps of cold seas.');
	expect(await unloadHeld()).toBe(true);
});

// Regression: a second Back while the question was open went through unasked, and Discard
// replayed Back as a new history entry.
test('Back with unsaved changes asks first, holds Back again meanwhile, and Discard goes back', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('back'), '/worlds');
	await page.getByRole('button', { name: 'Account', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Account settings' }).click();
	await expect(page).toHaveURL(/\/account$/);
	await page.getByLabel('Bio').fill('Maps of cold seas.');
	const entries = await page.evaluate(() => history.length);
	/** Back, then the return to this page that a held Back makes. */
	const heldBack = () =>
		page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					let traversals = 0;
					addEventListener('popstate', function returned() {
						traversals += 1;
						if (traversals < 2) return;
						removeEventListener('popstate', returned);
						resolve();
					});
					history.back();
				}),
		);

	const leave = leaveDialog(page);
	await heldBack();
	await expect(leave).toBeVisible();
	await heldBack();
	await expect(page).toHaveURL(/\/account$/);
	await expect(leave).toBeVisible();

	await leave.getByRole('button', { name: 'Discard' }).click();
	await expect(page).toHaveURL(/\/worlds$/);
	expect(await page.evaluate(() => history.length)).toBe(entries);
});

// Regression: Sign out went on under the question, which then stayed open over a signed-out page.
test('signing out with unsaved changes asks first, and signs out once they are discarded', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('sign-out'), '/account');
	const bio = page.getByLabel('Bio');
	await bio.fill('Maps of cold seas.');
	const leave = leaveDialog(page);
	const signOut = page.getByRole('button', { name: 'Sign out', exact: true });

	await signOut.click();
	await expect(leave).toBeVisible();
	await leave.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(bio).toHaveValue('Maps of cold seas.');
	await expect(page.getByRole('button', { name: 'Account', exact: true })).toBeVisible();

	await signOut.click();
	await leave.getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
	await expect(leave).toBeHidden();
});

// Regression: Discard left the errors of the fields it reset, and focus fell to the page.
test('Discard puts the saved profile back, clears its errors and returns to its first field', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('discard'), '/account');
	const website = page.getByLabel('Website');
	await website.fill('not a site');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText(/Enter a web address/)).toBeVisible();

	await page.getByRole('button', { name: 'Discard' }).click();
	await expect(website).toHaveValue('');
	await expect(website).not.toHaveAttribute('aria-invalid');
	await expect(page.getByText(/Enter a web address/)).toBeHidden();
	await expect(page.getByLabel('Display name')).toBeFocused();
});

// Regression: Cancel left a wrong code's error and the code, and focus fell to the page each time
// the button it was on went.
test('two-factor clears its code and error on cancelling, and focus stays on its row', async ({
	page,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('two-factor-focus'), '/account');
	const turnOn = page.getByRole('button', { name: 'Turn on', exact: true });
	const turnOff = page.getByRole('button', { name: 'Turn off', exact: true });
	const code = page.getByLabel('Code from your app');
	const key = page.getByLabel('Key', { exact: true });
	const wrong = page.getByText(/That code is not right/);

	await turnOn.click();
	await code.fill(authenticatorCode(await key.inputValue(), WRONG_STEPS_AHEAD));
	await turnOn.click();
	await expect(wrong).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(wrong).toBeHidden();
	await expect(turnOn).toBeFocused();

	await turnOn.click();
	await expect(code).toHaveValue('');
	await code.fill(authenticatorCode(await key.inputValue()));
	await turnOn.click();
	await expect(turnOff).toBeFocused();

	await turnOff.click();
	await page
		.getByRole('alertdialog', { name: 'Turn off two-factor authentication?' })
		.getByRole('button', { name: 'Turn off' })
		.click();
	await expect(page.getByText('Two-factor authentication turned off')).toBeVisible();
	await expect(turnOn).toBeFocused();
});
