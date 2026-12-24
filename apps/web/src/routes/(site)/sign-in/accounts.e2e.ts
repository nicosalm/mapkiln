// Accounts against a running local Supabase (`supabase start`), so on demand only:
// `ACCOUNTS=1 pnpm --filter web test:e2e accounts`. Codes are read from Supabase's local mail
// catcher; passkeys come from Chromium's virtual authenticator.
import { expect, type Page, test } from '@playwright/test';
import { authenticatorCode, displayNameOf } from '../../../lib/testing/accounts';

const MAILPIT_URL = 'http://127.0.0.1:54324';
const MAIL_POLL_MS = 200;
const MAIL_WAIT_MS = 10_000;
const CODE = /\b\d{6}\b/;

test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');

async function codeSentTo(email: string): Promise<string> {
	const deadline = Date.now() + MAIL_WAIT_MS;
	while (Date.now() < deadline) {
		const found = (await (
			await fetch(`${MAILPIT_URL}/api/v1/search?query=to:${email}`)
		).json()) as {
			messages?: { ID: string }[];
		};
		const id = found.messages?.[0]?.ID;
		if (id) {
			const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
				Text: string;
			};
			const code = CODE.exec(message.Text)?.[0];
			if (code) return code;
		}
		await new Promise((resolve) => setTimeout(resolve, MAIL_POLL_MS));
	}
	throw new Error(`No code reached ${email}`);
}

async function signInWithCode(page: Page, email: string) {
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a code' }).click();
	await expect(page.getByLabel('Code')).toBeFocused();
	await page.getByLabel('Code').fill(await codeSentTo(email));
	await page.getByRole('button', { name: 'Sign in' }).click();
}

const WRONG_STEPS_AHEAD = 10;
const freshEmail = (what: string) => `${what}-${crypto.randomUUID()}@test.invalid`;
const accountButton = (page: Page) => page.getByRole('button', { name: 'Account', exact: true });

/** Signs out from the account menu, which leads home, and waits for the bar to say no one is signed in. */
async function signOut(page: Page) {
	await accountButton(page).click();
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
}

test('a code by email signs in from the landing page to the person’s worlds, and signing out leads home', async ({
	page,
}) => {
	await page.goto('/');
	await page.getByRole('link', { name: 'Sign in' }).click();
	const email = freshEmail('code');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a code' }).click();
	await page.getByLabel('Code').fill('000000');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toContainText('wrong or has expired');
	await page.getByLabel('Code').fill(await codeSentTo(email));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/worlds$/);
	await accountButton(page).click();
	const name = await displayNameOf(email);
	expect(name).not.toContain(email.split('@')[0]);
	await expect(page.getByRole('menu').getByText(name, { exact: true })).toBeVisible();
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
	await page.goto('/sign-in');
	await expect(page.getByRole('button', { name: 'Email me a code Last used' })).toBeVisible();
});

// Regression: signing out asked the server before it ended the session here, so where the
// server did not answer, the person stayed signed in.
test('signing out ends the session in this browser where the server cannot be reached', async ({
	page,
	context,
}) => {
	await page.goto('/');
	await page.getByRole('link', { name: 'Sign in' }).click();
	await signInWithCode(page, freshEmail('offline'));
	await expect(page).toHaveURL(/\/worlds$/);
	await page.getByRole('banner').getByRole('link', { name: 'MapKiln' }).click();
	await expect(page).toHaveURL(/\/$/);
	await accountButton(page).click();
	await context.setOffline(true);
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
	await context.setOffline(false);
	await page.goto('/account');
	await expect(page).toHaveURL(/\/sign-in/);
});

test('a name set on the account page shows in the menu, and a passkey added there signs in alone', async ({
	page,
	context,
}) => {
	const cdp = await context.newCDPSession(page);
	await cdp.send('WebAuthn.enable');
	await cdp.send('WebAuthn.addVirtualAuthenticator', {
		options: {
			protocol: 'ctap2',
			transport: 'internal',
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true,
		},
	});
	await page.goto('/account');
	await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
	await signInWithCode(page, freshEmail('passkey'));
	await expect(page).toHaveURL(/\/account$/);
	const signedInHere = page.getByText('Signed in here');
	await expect(signedInHere).toHaveCount(1);
	await expect(
		page.locator('div', { has: signedInHere }).filter({ hasText: 'Code by email' }).first(),
	).toBeVisible();
	const run = crypto.randomUUID().slice(0, 8);
	const name = `Ada ${run}`;
	await page.getByLabel('Display name').fill(name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Profile saved')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Save changes' })).toHaveAttribute(
		'aria-disabled',
		'true',
	);
	await page.getByRole('button', { name: 'Change username' }).click();
	const usernameDialog = page.getByRole('dialog', { name: 'Change username' });
	await usernameDialog.getByLabel('Username').fill(`Ada_${run}`);
	await expect(usernameDialog.getByLabel('Username')).toHaveValue(`ada_${run}`);
	await usernameDialog.getByRole('button', { name: 'Change username' }).click();
	await expect(usernameDialog).toBeHidden();
	await expect(page.getByText(`@ada_${run}`)).toBeVisible();
	await accountButton(page).click();
	await expect(page.getByRole('menu').getByText(name)).toBeVisible();
	await expect(page.getByRole('menu').getByText(`@ada_${run}`)).toBeVisible();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Add a passkey' }).click();
	await expect(page.getByText(/^Added /)).toBeVisible();
	await signOut(page);
	await page.goto('/account');
	await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
	await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(page.getByText(/last used/)).toBeVisible();
	await expect(page.getByText('Signed in here')).toHaveCount(1);
	await expect(
		page
			.locator('div', { has: page.getByText('Signed in here') })
			.filter({ hasText: /^Passkey/ })
			.first(),
	).toBeVisible();
});

test('two-factor, once turned on, asks for the app’s code after any way in, and nothing opens before it', async ({
	page,
}) => {
	const email = freshEmail('twofactor');
	await page.goto('/account');
	await signInWithCode(page, email);
	await expect(page).toHaveURL(/\/account$/);
	await page.getByRole('button', { name: 'Turn on' }).click();
	const key = await page.getByLabel('Key', { exact: true }).inputValue();
	expect(key).toMatch(/^[A-Z2-7]+=*$/);
	await expect
		.poll(() =>
			page
				.getByRole('img', { name: /QR code/ })
				.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
		)
		.toBe(true);
	await page.getByLabel('Code from your app').fill(authenticatorCode(key));
	await page.getByRole('button', { name: 'Turn on' }).click();
	await expect(page.getByRole('button', { name: 'Turn off' })).toBeVisible();

	await signOut(page);
	await page.goto('/account');
	await expect(page).toHaveURL(/\/sign-in/);
	await signInWithCode(page, email);
	const appCode = page.getByLabel('Code from your app');
	await expect(appCode).toBeFocused();
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
	// Far enough ahead that Supabase's allowance for a drifting clock (a step either way) does not take it.
	await appCode.fill(authenticatorCode(key, WRONG_STEPS_AHEAD));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(
		page.getByText('That code is incorrect. Check your authenticator app and try again.'),
	).toBeVisible();
	await appCode.fill(authenticatorCode(key));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/account$/);

	await page.getByRole('button', { name: 'Turn off' }).click();
	const confirm = page.getByRole('alertdialog', { name: 'Turn off two-factor authentication?' });
	await confirm.getByRole('button', { name: 'Turn off' }).click();
	await expect(page.getByText('Two-factor authentication turned off')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Turn on' })).toBeVisible();
});
