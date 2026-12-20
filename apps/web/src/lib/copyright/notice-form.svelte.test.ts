// The app's own styles: axe judges the forms as they are drawn.
import '../../routes/layout.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import NoticeForm from './notice-form.svelte';
import { NOTICE_MESSAGES, NOTICE_SENT, NOTICES_API } from './notices';
import TakedownAnswer from './takedown-answer.svelte';

const WORLD = '7814eae4-c298-4bfd-8c27-d7aa6067d2c6';
const TYPED = {
	'World link': `https://mapkiln.com/w/${WORLD}`,
	'Copyrighted work': 'The Atlas of Holt, 2019.',
	'Infringing material': 'Its coast copies plate 4.',
	'Your name': 'Rae Marsh',
	'Email address': 'rae@example.com',
	'Signature: your full name': 'Rae Marsh',
};

/** A server that answers every notice alike, and keeps what it was sent. */
function server(status: number, body: unknown = {}) {
	const sent: { url: string; body: unknown }[] = [];
	const send = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
		sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { send, sent };
}

/** What an element says, on one line; nothing until it is there. The text matchers miss text that is plainly shown here. */
const said = (locator: { elements(): Element[] }) =>
	locator.elements()[0]?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function fill(fields: Record<string, string>) {
	for (const [label, text] of Object.entries(fields)) {
		await page.getByLabelText(label, { exact: true }).fill(text);
	}
}

describe('the copyright notice form', () => {
	it('asks for each part under its label, the postal address and the telephone number if wanted', async () => {
		await render(NoticeForm, { target: frame(), props: { send: server(200).send } });
		for (const label of Object.keys(TYPED)) {
			await expect.element(page.getByLabelText(label, { exact: true })).toBeRequired();
		}
		await expect.element(page.getByLabelText('Postal address (optional)')).not.toBeRequired();
		await expect.element(page.getByLabelText('Telephone number (optional)')).not.toBeRequired();
		await expect.element(page.getByText(/under penalty of perjury/)).toBeVisible();
	});

	it('sends the notice as typed from the keyboard, then says what happens next', async () => {
		const { send, sent } = server(200);
		await render(NoticeForm, { target: frame(), props: { send } });
		await fill(TYPED);
		await userEvent.type(page.getByLabelText('Signature: your full name'), '{Enter}');
		const confirmation = page.getByRole('status');
		await expect.poll(() => said(confirmation)).toContain(NOTICE_SENT);
		// Regression: the form closed up to one line, which the page carried out of view.
		await expect.element(confirmation).toHaveFocus();
		expect(sent).toEqual([
			{
				url: NOTICES_API,
				body: {
					world: `https://mapkiln.com/w/${WORLD}`,
					work: 'The Atlas of Holt, 2019.',
					infringing: 'Its coast copies plate 4.',
					name: 'Rae Marsh',
					email: 'rae@example.com',
					address: '',
					phone: '',
					signature: 'Rae Marsh',
				},
			},
		]);
		expect(page.getByRole('form').elements()).toHaveLength(0);
	});

	it('says why a notice was not taken and keeps what was typed', async () => {
		const { send } = server(404, { message: NOTICE_MESSAGES.noWorld });
		await render(NoticeForm, { target: frame(), props: { send } });
		await fill(TYPED);
		await page.getByRole('button', { name: 'Send notice' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(NOTICE_MESSAGES.noWorld);
		await expect.element(page.getByLabelText('Your name')).toHaveValue('Rae Marsh');
	});

	it('offers to send another notice, the form empty again', async () => {
		const { send } = server(200);
		await render(NoticeForm, { target: frame(), props: { send } });
		await fill(TYPED);
		await page.getByRole('button', { name: 'Send notice' }).click();
		await page.getByRole('button', { name: 'Send another notice' }).click();
		await expect.element(page.getByLabelText('World link')).toHaveValue('');
		await expect.element(page.getByRole('button', { name: 'Send notice' })).toBeVisible();
	});

	it('sends nothing where the address is no world’s', async () => {
		const { send, sent } = server(200);
		await render(NoticeForm, { target: frame(), props: { send } });
		await fill({ ...TYPED, 'World link': 'https://mapkiln.com/gallery' });
		await page.getByRole('button', { name: 'Send notice' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(NOTICE_MESSAGES.invalid);
		expect(sent).toEqual([]);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(NoticeForm, { target: frame(), props: { send: server(200).send } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});

const TAKEDOWN = {
	worldId: WORLD,
	worldName: 'Holt',
	reason: 'A notice says its coast copies the Atlas of Holt.',
	takenAtMs: Date.parse('2026-12-04T12:00:00Z'),
};
const ANSWER = {
	'Your name': 'Ada Lane',
	'Postal address': '1 Mill Lane, Holt',
	'Telephone number': '555 0199',
	'Signature: your full name': 'Ada Lane',
};

function postgres(error: { message: string } | null = null) {
	const rpc = vi.fn(async () => ({ data: null, error }));
	return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('the answer to a copyright takedown', () => {
	it('says what was taken down and why, and sends the owner’s counter-notice', async () => {
		const { client, rpc } = postgres();
		const onanswered = vi.fn();
		await render(TakedownAnswer, {
			target: frame(),
			props: { client, takedown: TAKEDOWN, onanswered },
		});
		const takedown = page.getByRole('region', { name: 'Takedown of Holt' });
		await expect
			.poll(() => said(takedown))
			.toContain(
				'Holt was taken down on December 4, 2026. A notice says its coast copies the Atlas',
			);
		expect(said(takedown)).toContain('for any judicial district in which MapKiln may be found');
		await fill(ANSWER);
		await page.getByRole('button', { name: 'Send counter-notice' }).click();
		await expect.poll(() => onanswered.mock.calls.length).toBe(1);
		expect(rpc).toHaveBeenCalledWith('file_counter_notice', {
			p_world_id: WORLD,
			p_name: 'Ada Lane',
			p_address: '1 Mill Lane, Holt',
			p_phone: '555 0199',
			p_signature: 'Ada Lane',
		});
	});

	it('says so where the counter-notice was not sent', async () => {
		const { client } = postgres({ message: 'down' });
		const onanswered = vi.fn();
		await render(TakedownAnswer, {
			target: frame(),
			props: { client, takedown: TAKEDOWN, onanswered },
		});
		await fill(ANSWER);
		await page.getByRole('button', { name: 'Send counter-notice' }).click();
		await expect
			.poll(() => said(page.getByRole('alert')))
			.toContain('Could not send the counter-notice');
		expect(onanswered).not.toHaveBeenCalled();
	});

	it('once answered, says when and what follows, with nothing left to send', async () => {
		await render(TakedownAnswer, {
			target: frame(),
			props: {
				client: postgres().client,
				takedown: { ...TAKEDOWN, counteredAtMs: Date.parse('2026-12-09T17:30:00Z') },
				onanswered: vi.fn(),
			},
		});
		await expect
			.poll(() => said(page.getByRole('status')))
			.toContain('You answered on December 9, 2026.');
		expect(said(page.getByRole('status'))).toContain('10 to 14 business days later');
		expect(page.getByRole('form').elements()).toHaveLength(0);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(TakedownAnswer, {
			target: frame(),
			props: { client: postgres().client, takedown: TAKEDOWN, onanswered: vi.fn() },
		});
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
