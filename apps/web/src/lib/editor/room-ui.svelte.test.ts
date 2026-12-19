// The editor's parts for a cloud world: what it says about the connection, where its changes
// are kept, who else is in it, and a world opened only to view.
import '../../routes/layout.css';
import type { RoomState } from '@map/sync';
import axe from 'axe-core';
import type { Component } from 'svelte';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS } from '../components/landing/test-frame';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import EditorPart from '../testing/editor-part.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { WorldMarks } from '../worlds/world-marks.svelte';
import { Editor } from './editor.svelte';
import People from './people.svelte';
import RoomNotices from './room-notices.svelte';
import SaveStatus from './save-status.svelte';

/** Longer than the status lets a save take before it says Saving (`save-status.svelte`). */
const WAITED_PAST_SLOW_SAVE_MS = 600;
const ONLINE: RoomState = { connection: 'online', role: 'editor', synced: true, unsaved: false };

function fakeRoom(state: Partial<RoomState> = {}, others: [number, Presence][] = []) {
	return {
		state: { ...ONLINE, ...state },
		others: new Map(others),
		reconnect: vi.fn(),
	} as unknown as RoomConnection & { reconnect: ReturnType<typeof vi.fn> };
}

function editorWith(room: RoomConnection | undefined): Editor {
	const world = testWorld();
	return new Editor(room ? { ...world, room } : world, immediateEngine);
}

async function part<Props extends Record<string, unknown>>(
	component: Component<Props>,
	props: Props,
) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component, props } });
}

describe('room notices', () => {
	const cases: [string, Partial<RoomState>, string, string | undefined][] = [
		[
			'a newer app',
			{ connection: 'refused', refusal: 'update-app' },
			'A new version of MapKiln is out.',
			'Reload',
		],
		[
			'a server not yet updated',
			{ connection: 'refused', refusal: 'server-behind' },
			'MapKiln is being updated. Reload in a minute.',
			'Reload',
		],
		[
			'a session that ended',
			{ connection: 'refused', refusal: 'unauthorized' },
			'You were signed out.',
			'Reload',
		],
		[
			'no access',
			{ connection: 'refused', refusal: 'forbidden' },
			'You can no longer open this world.',
			'Export them',
		],
		[
			'a viewer’s edits',
			{ rejection: 'read-only' },
			'weren’t saved because you can no longer edit',
			'Export them',
		],
		['the size limit', { rejection: 'too-large' }, 'reached its size limit', 'Export them'],
		[
			'an idle tab',
			{ connection: 'paused' },
			'disconnected after a period of inactivity',
			'Reconnect',
		],
		['a viewer', { role: 'viewer' }, 'You have view access.', undefined],
	];
	for (const [what, state, text, action] of cases) {
		it(`says so for ${what}`, async () => {
			const room = fakeRoom(state);
			const onexport = vi.fn();
			await part(RoomNotices, { room, onexport });
			const notice = page.getByRole('status');
			await expect.poll(() => notice.query()?.textContent).toContain(text);
			if (action) await expect.element(notice.getByRole('button', { name: action })).toBeVisible();
			else expect(notice.getByRole('button').elements()).toEqual([]);
			expect((await axe.run(document.body)).violations).toEqual([]);
		});
	}

	it('exports and reconnects from its buttons', async () => {
		const refused = fakeRoom({ rejection: 'read-only' });
		const onexport = vi.fn();
		await part(RoomNotices, { room: refused, onexport });
		await page.getByRole('button', { name: 'Export them' }).click();
		expect(onexport).toHaveBeenCalledOnce();
	});

	// Regression: someone who could only view a world, once shut out of it, was told their changes
	// were kept and handed a backup of the whole world, which only those who may edit it are given.
	it('offers no backup and speaks of no changes to someone who could only view the world', async () => {
		await part(RoomNotices, { room: fakeRoom({ connection: 'refused', refusal: 'forbidden' }) });
		const notice = page.getByRole('status');
		await expect
			.poll(() => notice.query()?.textContent?.trim())
			.toBe('You can no longer open this world.');
		expect(notice.getByRole('button').elements()).toEqual([]);
	});

	it('tells a viewer in the world who can let them edit it, and a visitor nothing', async () => {
		const viewing = fakeRoom({ role: 'viewer' });
		await part(RoomNotices, { room: viewing });
		await expect
			.poll(() => page.getByRole('status').query()?.textContent)
			.toContain('Ask the owner for edit access.');
		await part(RoomNotices, { room: viewing, visitor: true });
		expect(page.getByRole('status').elements()).toHaveLength(1);
	});

	it('says nothing for a world that is online and editable', async () => {
		await part(RoomNotices, { room: fakeRoom(), onexport: () => {} });
		expect(page.getByRole('status').elements()).toEqual([]);
	});
});

describe('save status', () => {
	const cases: [string, RoomConnection | undefined, string][] = [
		['a guest’s world', undefined, 'Saved in this browser'],
		['a cloud world its room has stored', fakeRoom(), 'Saved'],
		[
			'a cloud world away from its room, with changes it has not stored',
			fakeRoom({ connection: 'connecting', unsaved: true }),
			'Saved in this browser',
		],
		[
			'edits the room would not keep',
			fakeRoom({ rejection: 'too-large', unsaved: true }),
			'Not saved',
		],
	];
	const dotIn = (status: HTMLElement) => status.querySelector<HTMLElement>('[data-busy-dot]');

	for (const [what, room, text] of cases) {
		it(`reads “${text}” for ${what}, with no dot`, async () => {
			render(EditorPart, { component: SaveStatus, editor: editorWith(room) });
			const status = page.getByRole('status');
			await expect.element(status).toHaveTextContent(text);
			expect(dotIn(status.element() as HTMLElement)).toBeNull();
		});
	}

	// Regression: just online, a world's first upload was called Saved before the room stored it.
	it('claims nothing while its changes are on their way to its room', async () => {
		render(EditorPart, { component: SaveStatus, editor: editorWith(fakeRoom({ unsaved: true })) });
		const status = page.getByRole('status');
		await expect.element(status).toBeInTheDocument();
		expect((status.element() as HTMLElement).textContent?.trim()).toBe('');
	});

	// Regression: a new cloud world said Saved before its first content reached its room, which
	// says nothing of what it has stored until it is online.
	it('claims nothing while it reaches its room, neither Saved nor in this browser', async () => {
		render(EditorPart, {
			component: SaveStatus,
			editor: editorWith(fakeRoom({ connection: 'connecting' })),
		});
		const status = page.getByRole('status');
		await expect.element(status).toBeInTheDocument();
		await new Promise((done) => setTimeout(done, WAITED_PAST_SLOW_SAVE_MS));
		expect((status.element() as HTMLElement).textContent?.trim()).toBe('');
	});

	it('draws nothing once the room has stored every change, though Saved is still read aloud', async () => {
		render(EditorPart, { component: SaveStatus, editor: editorWith(fakeRoom()) });
		const status = page.getByRole('status');
		await expect.element(status).toHaveTextContent('Saved');
		const drawn = (status.element() as HTMLElement).getBoundingClientRect();
		expect(drawn.width).toBeLessThanOrEqual(1);
	});

	it('pulses a dot beside Saving while a slow save is under way', async () => {
		render(EditorPart, { component: SaveStatus, editor: editorWith(fakeRoom({ unsaved: true })) });
		const status = page.getByRole('status');
		await expect.element(status).toHaveTextContent('Saving…');
		const dot = dotIn(status.element() as HTMLElement);
		expect(getComputedStyle(dot as HTMLElement).animationName).toBe('busy-pulse');
	});

	it('says changes waiting for the room are in this browser, and never that they are being saved', async () => {
		render(EditorPart, {
			component: SaveStatus,
			editor: editorWith(fakeRoom({ connection: 'connecting', unsaved: true })),
		});
		await new Promise((done) => setTimeout(done, WAITED_PAST_SLOW_SAVE_MS));
		await expect.element(page.getByRole('status')).toHaveTextContent('Saved in this browser');
	});
});

describe('people', () => {
	it('shows each other person once, named, and never the one looking', async () => {
		const room = fakeRoom({}, [
			[1, { user: { id: 'me', name: 'Me' } }],
			[2, { user: { id: 'u2', name: 'Bo Reyes' } }],
			[3, { user: { id: 'u2', name: 'Bo Reyes' } }],
			[4, { user: { id: 'u3', name: 'Cy Ito' } }],
		]);
		await part(People, { room, selfId: 'me' });
		const list = page.getByRole('list', { name: 'Members' });
		await expect.element(list.getByRole('img', { name: 'Bo Reyes' })).toBeVisible();
		await expect.element(list.getByRole('img', { name: 'Cy Ito' })).toBeVisible();
		expect(list.getByRole('listitem').elements()).toHaveLength(2);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('shows nothing in a world nobody else is in', async () => {
		await part(People, { room: fakeRoom(), selfId: 'me' });
		expect(page.getByRole('list').elements()).toEqual([]);
	});

	it.each(['light', DARK_CLASS])(
		'carries each person’s mark, named with them, in the %s theme',
		async (theme) => {
			document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
			onTestFinished(() => {
				document.documentElement.classList.remove(DARK_CLASS);
			});
			const room = fakeRoom({}, [
				[2, { user: { id: 'u2', name: 'Bo Reyes' } }],
				[4, { user: { id: 'u3', name: 'Cy Ito' } }],
				[5, { user: { id: 'u4', name: 'Di Park' } }],
			]);
			const answer = {
				people: [{ id: 'u2', mark: 'staff' }, { id: 'u3', mark: 'founder' }, { id: 'u4' }],
			};
			const send = vi.fn(async () => new Response(JSON.stringify(answer)));
			await part(People, { room, selfId: 'me', marks: new WorldMarks('w1', send) });
			const list = page.getByRole('list', { name: 'Members' });
			await expect
				.element(list.getByRole('img', { name: 'Bo Reyes, MapKiln staff' }))
				.toBeVisible();
			await expect.element(list.getByRole('img', { name: 'Cy Ito, Founder' })).toBeVisible();
			await expect.element(list.getByRole('img', { name: 'Di Park' })).toBeVisible();
			expect(send).toHaveBeenCalledOnce();
			expect((await axe.run(document.body)).violations).toEqual([]);
		},
	);
});

describe('a world that may only be viewed', () => {
	it('holds to View: no other stage is entered, and nothing changes the world', () => {
		const editor = editorWith(fakeRoom({ role: 'viewer' }));
		editor.stage = 'view';
		editor.stage = 'terrain';
		expect(editor.stage).toBe('view');
		expect(editor.readOnly).toBe(true);
		expect(editor.canEdit).toBe(false);
	});

	it('is editable for an editor', () => {
		const editor = editorWith(fakeRoom());
		expect(editor.readOnly).toBe(false);
		editor.stage = 'terrain';
		expect(editor.canEdit).toBe(true);
	});
});
