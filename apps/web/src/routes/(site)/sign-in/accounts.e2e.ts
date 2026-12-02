// Accounts against a running local Supabase (`supabase start`), so on demand only:
// `ACCOUNTS=1 pnpm --filter web test:e2e accounts`. Codes are read from Supabase's local mail
// catcher; passkeys come from Chromium's virtual authenticator.
import { expect, type Page, test } from '@playwright/test';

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

const freshEmail = (what: string) => `${what}-${crypto.randomUUID()}@test.invalid`;
const accountButton = (page: Page) => page.getByRole('button', { name: 'Account', exact: true });

test('a code by email signs in, returns to the page it started on, and signs out', async ({
	page,
}) => {
	await page.goto('/');
	await page.getByRole('link', { name: 'Sign in' }).click();
	const email = freshEmail('code');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Email me a code' }).click();
	await page.getByLabel('Code').fill('000000');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toContainText('expired, or is not the one sent');
	await page.getByLabel('Code').fill(await codeSentTo(email));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/$/);
	await accountButton(page).click();
	await expect(page.getByRole('menu').getByText(email.split('@')[0] as string)).toBeVisible();
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
	await page.goto('/sign-in');
	await expect(page.getByRole('button', { name: 'Email me a code Last used' })).toBeVisible();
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
	await page.getByLabel('Display name').fill('Ada Lane');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
	await accountButton(page).click();
	await expect(page.getByRole('menu').getByText('Ada Lane')).toBeVisible();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Add a passkey' }).click();
	await expect(page.getByText(/^Added /)).toBeVisible();
	await accountButton(page).click();
	await page.getByRole('menuitem', { name: 'Sign out' }).click();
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
