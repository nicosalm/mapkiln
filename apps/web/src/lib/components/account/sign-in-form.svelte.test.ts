// The app's own styles: axe judges the form as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { SignInStep } from '../../account/sign-in-flow.svelte';
import type { EnabledMethods } from '../../account/sign-in-methods';
import PagePart from '../../testing/page-part.svelte';
import SignInForm from './sign-in-form.svelte';

const ALL: EnabledMethods = {
	providers: ['google', 'discord', 'github'],
	passkey: true,
	email: true,
};

function fakeFlow(step: SignInStep = { kind: 'choose' }, error?: string) {
	return {
		step,
		busy: false,
		sending: false,
		error,
		sendCode: vi.fn(),
		verifyCode: vi.fn(),
		withProvider: vi.fn(),
		withPasskey: vi.fn(),
		back: vi.fn(),
		verifySecondFactor: vi.fn(),
	};
}

async function shown(props: Record<string, unknown>) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: {
			component: SignInForm,
			props: { methods: ALL, lastUsed: undefined, passkeySupported: true, ...props },
		},
	});
}

describe('sign-in form', () => {
	it('offers each way turned on, marks the last used and passes axe', async () => {
		const flow = fakeFlow();
		await shown({ flow, lastUsed: 'github' });
		for (const name of [
			'Continue with Google',
			'Continue with Discord',
			'Sign in with a passkey',
		]) {
			await expect.element(page.getByRole('button', { name })).toBeVisible();
		}
		const github = page.getByRole('button', { name: 'Continue with GitHub Last used' });
		await expect.element(github).toBeVisible();
		await github.click();
		expect(flow.withProvider).toHaveBeenCalledWith('github');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('leaves out what is off, a passkey where the browser has none, and the divider with nothing above it', async () => {
		await shown({
			flow: fakeFlow(),
			methods: { providers: [], passkey: true, email: true },
			passkeySupported: false,
		});
		expect(page.getByRole('button', { name: /Continue with|passkey/ }).elements()).toEqual([]);
		expect(page.getByText('or', { exact: true }).elements()).toEqual([]);
		await expect.element(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
	});

	it('puts the passkey under every way that also makes an account, marked when used last', async () => {
		const flow = fakeFlow();
		await shown({ flow, lastUsed: 'passkey' });
		const passkey = page.getByRole('button', { name: 'Sign in with a passkey Last used' });
		await expect.element(passkey).toBeVisible();
		expect(page.getByRole('button').elements().at(-1)).toBe(passkey.element());
		await passkey.click();
		expect(flow.withPasskey).toHaveBeenCalled();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('draws no divider where a passkey is all there is beside the email', async () => {
		await shown({ flow: fakeFlow(), methods: { providers: [], passkey: true, email: true } });
		await expect
			.element(page.getByRole('button', { name: 'Sign in with a passkey' }))
			.toBeVisible();
		expect(page.getByText('or', { exact: true }).elements()).toEqual([]);
	});

	it('sends a code from the keyboard alone', async () => {
		const flow = fakeFlow();
		await shown({ flow, methods: undefined });
		await page.getByLabelText('Email').click();
		await userEvent.keyboard('ada@example.com{Enter}');
		expect(flow.sendCode).toHaveBeenCalledWith('ada@example.com');
	});

	it('asks for the code, says what went wrong beside the field, and passes axe', async () => {
		const flow = fakeFlow({ kind: 'code', email: 'ada@example.com' }, 'That code has expired.');
		await shown({ flow });
		const field = page.getByLabelText('Code');
		await expect.element(field).toHaveFocus();
		await expect.element(field).toHaveAttribute('autocomplete', 'one-time-code');
		await expect.element(field).toHaveAccessibleDescription('That code has expired.');
		await userEvent.keyboard('123456{Enter}');
		expect(flow.verifyCode).toHaveBeenCalledWith('123456');
		await page.getByRole('button', { name: 'Send a new code' }).click();
		expect(flow.sendCode).toHaveBeenCalledWith('ada@example.com');
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('asks an account with two-factor for its app’s code, by keyboard, and passes axe', async () => {
		const flow = fakeFlow();
		const onstartover = vi.fn();
		await shown({ flow, secondFactor: true, onstartover });
		const field = page.getByLabelText('Code from your app');
		await expect.element(field).toHaveFocus();
		expect(page.getByRole('button', { name: 'Email me a code' }).elements()).toEqual([]);
		await userEvent.keyboard('654321{Enter}');
		expect(flow.verifySecondFactor).toHaveBeenCalledWith('654321');
		await page.getByRole('button', { name: 'Use another account' }).click();
		expect(onstartover).toHaveBeenCalled();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
