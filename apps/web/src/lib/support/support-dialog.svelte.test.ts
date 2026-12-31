// The app's own styles: axe judges the dialog as it is drawn.
import '../../routes/layout.css';
import { SITE } from '@map/shared';
import axe from 'axe-core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../account/session.svelte';
import { notify } from '../notify';
import PagePart from '../testing/page-part.svelte';
import { SUPPORT_PATH, type SupportKind } from './support';
import SupportDialog from './support-dialog.svelte';

// Vitest's browser has none of SvelteKit's settings.
vi.mock('$app/env/public', () => ({ TURNSTILE_SITE_KEY: undefined }));

const sent = () => new Response(null, { status: 204 });

async function shown(kind: SupportKind, answer: () => Response = sent) {
	const send = vi.fn<typeof fetch>(async () => answer());
	const host = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		host.remove();
	});
	await render(PagePart, {
		target: host,
		props: { component: SupportDialog, props: { open: true, kind, send } },
	});
	const body = () => JSON.parse(String(send.mock.calls[0]?.[1]?.body));
	return { send, body, dialog: page.getByRole('dialog') };
}

describe('the form to support', () => {
	afterEach(() => {
		accountSession.account = undefined;
		vi.restoreAllMocks();
	});

	it('sends feedback from someone signed out with no address, and closes', async () => {
		const { send, body, dialog } = await shown('feedback');
		await expect.element(dialog.getByLabelText('Email')).not.toBeRequired();
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await dialog.getByLabelText('Message').fill('More trees');
		await dialog.getByRole('button', { name: 'Send feedback' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
		expect(send.mock.calls[0]?.[0]).toBe(SUPPORT_PATH);
		expect(body()).toMatchObject({ kind: 'feedback', message: 'More trees' });
		expect(body()).not.toHaveProperty('email');
	});

	it('asks someone signed out where to reply to a message', async () => {
		const { send, body, dialog } = await shown('contact');
		await dialog.getByLabelText('Message').fill('Where is my world?');
		await dialog.getByRole('button', { name: 'Send message' }).click();
		await expect.element(dialog.getByLabelText('Email')).toHaveFocus();
		expect(send).not.toHaveBeenCalled();
		await dialog.getByLabelText('Email').fill('ada@example.com');
		await dialog.getByRole('button', { name: 'Send message' }).click();
		await expect.poll(() => send.mock.calls.length).toBe(1);
		expect(body()).toMatchObject({ kind: 'contact', email: 'ada@example.com' });
	});

	it('says where someone signed in is replied to, and asks for no address', async () => {
		accountSession.account = { id: 'u1', name: 'Ada', username: 'ada', email: 'ada@example.com' };
		const { dialog } = await shown('contact');
		await expect.element(dialog.getByText('Replies go to ada@example.com.')).toBeVisible();
		await expect.element(dialog.getByLabelText('Email')).not.toBeInTheDocument();
	});

	it('says where else to write once the server cannot be reached', async () => {
		const said = vi.spyOn(notify, 'error').mockReturnValue('');
		const { dialog } = await shown('feedback', () => {
			throw new TypeError('Failed to fetch');
		});
		await dialog.getByLabelText('Message').fill('More trees');
		await dialog.getByRole('button', { name: 'Send feedback' }).click();
		await expect.poll(() => said.mock.calls.length).toBe(1);
		expect(said.mock.calls[0]?.[1]?.description).toContain(SITE.support);
	});

	it('keeps what was typed where it could not be sent, and says why', async () => {
		const said = vi.spyOn(notify, 'error').mockReturnValue('');
		const { dialog } = await shown('feedback', () =>
			Response.json({ message: 'Try again in a minute.' }, { status: 429 }),
		);
		await dialog.getByLabelText('Message').fill('More trees');
		await dialog.getByRole('button', { name: 'Send feedback' }).click();
		await expect.poll(() => said.mock.calls.length).toBe(1);
		expect(said).toHaveBeenCalledWith('Could not send the feedback', {
			description: 'Try again in a minute.',
		});
		await expect.element(dialog.getByLabelText('Message')).toHaveValue('More trees');
	});
});
