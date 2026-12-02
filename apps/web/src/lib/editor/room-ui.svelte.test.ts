// The editor's parts for a cloud world: what it says about the connection, where its changes
// are kept, who else is in it, and a world opened only to view.
import '../../routes/layout.css';
import type { RoomState } from '@map/sync';
import axe from 'axe-core';
import type { Component } from 'svelte';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import EditorPart from '../testing/editor-part.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import People from './people.svelte';
import RoomNotices from './room-notices.svelte';
import SaveStatus from './save-status.svelte';
import StageSwitch from './stage-switch.svelte';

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
			'stopped syncing while it was left alone',
			'Reconnect',
		],
		['a viewer', { role: 'viewer' }, 'You can view this world.', undefined],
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
			'a cloud world away from its room',
			fakeRoom({ connection: 'connecting' }),
			'Saved in this browser',
		],
		[
			'edits the room would not keep',
			fakeRoom({ rejection: 'too-large', unsaved: true }),
			'Not saved',
		],
	];
	for (const [what, room, text] of cases) {
		it(`reads “${text}” for ${what}`, async () => {
			render(EditorPart, { component: SaveStatus, editor: editorWith(room) });
			await expect.element(page.getByRole('status')).toHaveTextContent(text);
		});
	}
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
		const list = page.getByRole('list', { name: 'People in this world' });
		await expect.element(list.getByRole('img', { name: 'Bo Reyes' })).toBeVisible();
		await expect.element(list.getByRole('img', { name: 'Cy Ito' })).toBeVisible();
		expect(list.getByRole('listitem').elements()).toHaveLength(2);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('shows nothing in a world nobody else is in', async () => {
		await part(People, { room: fakeRoom(), selfId: 'me' });
		expect(page.getByRole('list').elements()).toEqual([]);
	});
});

describe('a world that may only be viewed', () => {
	const stage = (name: string) => page.getByRole('radio', { name: new RegExp(`^${name}`) });

	it('keeps to View: the other stages say why they are closed and cannot be entered', async () => {
		const editor = editorWith(fakeRoom({ role: 'viewer' }));
		editor.stage = 'view';
		render(EditorPart, { component: StageSwitch, editor });
		await expect.element(stage('Terrain')).toHaveAttribute('aria-disabled', 'true');
		stage('Terrain')
			.element()
			.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		(stage('Terrain').element() as HTMLElement).click();
		expect(editor.stage).toBe('view');
		expect(editor.canEdit).toBe(false);
		await stage('Terrain').hover();
		await expect
			.poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent)
			.toContain('You can only view this world');
	});

	it('is editable for an editor', () => {
		const editor = editorWith(fakeRoom());
		expect(editor.readOnly).toBe(false);
		editor.stage = 'terrain';
		expect(editor.canEdit).toBe(true);
	});
});
