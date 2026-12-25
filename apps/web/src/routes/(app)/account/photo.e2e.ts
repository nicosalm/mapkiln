// A photo of one's own on the avatar (PLAN D54), uploaded on the account page through the crop
// step, kept in R2 and served from MapKiln's own address, then removed for the identicon.
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { freshEmail, signIn } from '../../../lib/testing/accounts';
import { stillStands } from '../../../lib/testing/revalidated';

/** A picture to upload: any image the browser reads will do, here a WebP made for the server's tests. */
const PICTURE = fileURLToPath(new URL('../../../lib/server/fixtures/lossy.webp', import.meta.url));
const PHOTO_URL = /\/api\/avatars\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{22}\.webp$/;

test('a photo uploaded is cropped, kept and shown, and removed for the identicon', async ({
	page,
	request,
}) => {
	test.skip(!process.env.ACCOUNTS, 'needs a local Supabase');
	await signIn(page, freshEmail('photo'), '/account');
	const avatar = page.getByRole('img', { name: /^Your avatar/ });
	await expect(avatar).toHaveAccessibleName('Your avatar, your identicon');

	await page.getByLabel('Choose a photo').setInputFiles(PICTURE);
	const crop = page.getByRole('dialog', { name: 'Crop photo' });
	await crop.getByRole('button', { name: 'Save' }).click();
	await expect(crop).toBeHidden();
	await expect(avatar).toHaveAccessibleName('Your avatar, your photo');
	const shown = await avatar.locator('img').getAttribute('src');
	expect(await stillStands(page.request, shown ?? '')).toBe(true);
	expect(shown).toMatch(PHOTO_URL);
	const served = await request.get(shown ?? '');
	expect(served.status()).toBe(200);
	expect(served.headers()['content-type']).toBe('image/webp');
	await expect(page.getByRole('button', { name: 'Account' }).locator('img')).toHaveAttribute(
		'src',
		shown ?? '',
	);

	await page.getByRole('button', { name: 'Remove photo' }).click();
	await expect(avatar).toHaveAccessibleName('Your avatar, your identicon');
	await expect(page.getByRole('button', { name: 'Upload photo' })).toBeVisible();
});
