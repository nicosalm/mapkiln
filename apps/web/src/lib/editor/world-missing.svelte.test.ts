import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SessionStatus } from '../account/session.svelte';
import WorldMissing from './world-missing.svelte';

const SIGN_IN = '/sign-in?next=%2Fw%2Fabc';

async function shown(byLink: boolean, session: SessionStatus) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(WorldMissing, { target, props: { byLink, session, signInHref: SIGN_IN } });
	expect((await axe.run(document.body)).violations).toEqual([]);
}

describe('a world that could not be opened', () => {
	it('says a public link no longer opens one, whoever is looking', async () => {
		await shown(true, 'guest');
		await expect.element(page.getByText('This link no longer opens a world.')).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
	});

	it('tells someone signed in that the world is not theirs to open', async () => {
		await shown(false, 'signed-in');
		await expect.element(page.getByText('You can’t open this world.')).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
		await expect.element(page.getByRole('link', { name: 'Go to your worlds' })).toBeVisible();
	});

	for (const session of ['guest', 'second-factor'] as const) {
		it(`offers to sign in to someone not signed in (${session}), returning to the world`, async () => {
			await shown(false, session);
			await expect.element(page.getByText('This world isn’t in this browser.')).toBeVisible();
			await expect
				.element(page.getByRole('link', { name: 'Sign in' }))
				.toHaveAttribute('href', SIGN_IN);
		});
	}

	it('offers no sign-in where the site has no accounts', async () => {
		await shown(false, 'unavailable');
		await expect.element(page.getByText(/Import a \.world backup/)).toBeVisible();
		expect(page.getByRole('link', { name: 'Sign in' }).elements()).toEqual([]);
	});
});
