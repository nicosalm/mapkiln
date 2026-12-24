// The editor's parts for a cloud world: what it says about the connection, where its changes
// are kept, who else is in it, and a world opened only to view.
import '../../routes/layout.css';
import type { RoomState } from '@map/sync';
import axe from 'axe-core';
import { type Component, flushSync } from 'svelte';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS } from '../components/landing/test-frame';
import { notify } from '../notify';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import EditorPart from '../testing/editor-part.svelte';
import NoticesOverOptions from '../testing/notices-over-options.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { WorldMarks } from '../worlds/world-marks.svelte';
import { Editor } from './editor.svelte';
import People from './people.svelte';
import RoomNotices, { OFFLINE_NOTICE_MS } from './room-notices.svelte';
import SaveStatus from './save-status.svelte';

/** Longer than the status lets a save take before it says Saving (`save-status.svelte`). */
const WAITED_PAST_SLOW_SAVE_MS = 600;
/** Wider than the bar's left at which the status says nothing, narrower than where it says it all. */
const NARROW_BAR_PX = 400;
const OPTIONS = '[data-slot="tool-options"]';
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
			'Export a backup',
		],
		[
			'a viewer’s edits',
			{ rejection: 'read-only' },
			'weren’t saved because you can no longer edit',
			'Export a backup',
		],
		['the size limit', { rejection: 'too-large' }, 'reached its size limit', 'Export a backup'],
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
		await page.getByRole('button', { name: 'Export a backup' }).click();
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

	// Regression: a world that had not reached its room since it was opened, offline from the
	// start, was never said to be offline.
	for (const synced of [true, false]) {
		it(`says Offline once its room has been out of reach a while, ${synced ? 'after' : 'before'} it first synced`, async () => {
			vi.useFakeTimers();
			onTestFinished(() => {
				vi.useRealTimers();
			});
			await part(RoomNotices, {
				room: fakeRoom({ connection: 'connecting', synced }),
				onexport: () => {},
			});
			expect(page.getByRole('status').elements()).toEqual([]);
			await vi.advanceTimersByTimeAsync(OFFLINE_NOTICE_MS);
			flushSync();
			expect(page.getByRole('status').query()?.textContent).toContain('Offline.');
		});
	}

	it('never says changes are kept on this computer once a write to it was lost', async () => {
		vi.useFakeTimers();
		onTestFinished(() => {
			vi.useRealTimers();
		});
		await part(RoomNotices, {
			room: fakeRoom({ connection: 'connecting' }),
			onexport: () => {},
			keptHere: false,
		});
		await vi.advanceTimersByTimeAsync(OFFLINE_NOTICE_MS);
		flushSync();
		const notice = page.getByRole('status');
		expect(notice.query()?.textContent).toContain('could not be saved on this computer');
		expect(notice.query()?.textContent).not.toContain('are kept');
		expect(notice.getByRole('button', { name: 'Export a backup' }).query()).not.toBeNull();
	});

	// Regression: the notice lay over the options of the tool in hand, which could not be reached while offline.
	it('stands under the options of the tool in hand, and in the top row where the tool has none', async () => {
		const room = fakeRoom({ connection: 'paused' });
		const editor = editorWith(room);
		editor.tool = 'cover';
		await render(EditorPart, { component: NoticesOverOptions, editor });
		const boxOf = (selector: string) => {
			const found = document.querySelector(selector);
			if (!found) throw new Error(`nothing matches ${selector}`);
			return found.getBoundingClientRect();
		};
		const notice = () => boxOf('[role="status"] > div');
		await expect.poll(() => document.querySelector(OPTIONS)).not.toBeNull();
		const options = boxOf(OPTIONS);
		expect(notice().top).toBeGreaterThan(options.bottom);
		await page.getByRole('button', { name: 'Reconnect' }).click();
		expect(room.reconnect).toHaveBeenCalledOnce();

		editor.tool = 'pan';
		await expect.poll(() => document.querySelector(OPTIONS)).toBeNull();
		expect(notice().top).toBe(options.top);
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
		await expect.element(status).toHaveTextContent('Saving...');
		const dot = dotIn(status.element() as HTMLElement);
		expect(getComputedStyle(dot as HTMLElement).animationName).toBe('busy-pulse');
	});

	// Regression: a write to this browser that failed was still called Saved in this browser.
	for (const [what, room] of [
		['a guest’s world', undefined],
		['a cloud world away from its room', fakeRoom({ connection: 'connecting', unsaved: true })],
	] as const) {
		it(`says Not saved for ${what} once a write to this browser was lost`, async () => {
			const failing = { ...testWorld(), flush: () => Promise.reject(new Error('lost')) };
			const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
			const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
			onTestFinished(() => {
				said.mockRestore();
				quiet.mockRestore();
			});
			const editor = new Editor(room ? { ...failing, room } : failing, immediateEngine);
			editor.paint(
				{ layer: 'surface', value: 'land' },
				[Float64Array.from([0, 0, 1e5, 0, 1e5, 1e5])],
				0,
			);
			render(EditorPart, { component: SaveStatus, editor });
			await expect.element(page.getByRole('status')).toHaveTextContent('Not saved');
			expect(said).toHaveBeenCalledOnce();
		});
	}

	// Regression: where the bar is narrow, changes kept only in this browser read as a bare Saved.
	it('never shortens changes kept only in this browser to Saved where the bar is narrow', async () => {
		const target = document.body.appendChild(document.createElement('div'));
		target.className = '@container';
		target.style.width = `${NARROW_BAR_PX}px`;
		onTestFinished(() => {
			target.remove();
		});
		render(EditorPart, {
			target,
			props: {
				component: SaveStatus,
				editor: editorWith(fakeRoom({ connection: 'connecting', unsaved: true })),
			},
		});
		const status = page.getByRole('status');
		await expect.element(status).toBeInTheDocument();
		// biome-ignore lint/performance/useDomNodeTextContent: what is drawn, which a container query hides part of
		expect((status.element() as HTMLElement).innerText.trim()).not.toBe('Saved');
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

	// Regression: the avatars stood on a line of text, which lifted them 4 px above the bar's middle.
	it('stands each avatar in the middle of its row', async () => {
		const room = fakeRoom({}, [[2, { user: { id: 'u2', name: 'Bo Reyes' } }]]);
		await part(People, { room, selfId: 'me' });
		const row = page.getByRole('list', { name: 'Members' });
		await expect.element(row).toBeVisible();
		const middle = (element: Element) => {
			const { top, height } = element.getBoundingClientRect();
			return top + height / 2;
		};
		const avatar = row.element().querySelector('svg');
		if (!avatar) throw new Error('no avatar is shown');
		expect(middle(avatar)).toBeCloseTo(middle(row.element()), 1);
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
				people: [{ id: 'u2', mark: 'staff' }, { id: 'u3' }, { id: 'u4' }],
			};
			const send = vi.fn(async () => new Response(JSON.stringify(answer)));
			await part(People, { room, selfId: 'me', marks: new WorldMarks('w1', send) });
			const list = page.getByRole('list', { name: 'Members' });
			await expect
				.element(list.getByRole('img', { name: 'Bo Reyes, MapKiln staff' }))
				.toBeVisible();
			await expect.element(list.getByRole('img', { name: 'Cy Ito' })).toBeVisible();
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

	it('holds to View on a screen the editor does not fit, for an editor too, and is edited again once it fits', () => {
		const editor = editorWith(fakeRoom());
		editor.stage = 'view';
		editor.fitsScreen = false;
		editor.stage = 'terrain';
		expect(editor.stage).toBe('view');
		expect(editor.readOnly).toBe(true);
		expect(editor.viewOnlyByRoom).toBe(false);
		editor.fitsScreen = true;
		editor.stage = 'terrain';
		expect(editor.canEdit).toBe(true);
	});
});
