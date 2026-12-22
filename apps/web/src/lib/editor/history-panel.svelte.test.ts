// The History panel: this session's changes as a tree to move through, and what others changed.
import '../../routes/layout.css';
import { createSession, nameThing } from '@map/doc';
import { parchmentStyle } from '@map/packs';
import { RemoteChange, type RoomState } from '@map/sync';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import * as Y from 'yjs';
import type { Presence, RoomConnection } from '../sync/room-connection.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import HistoryPanel from './history-panel.svelte';

const ONLINE: RoomState = { connection: 'online', role: 'editor', synced: true, unsaved: false };
const SHUT = 'Sign in to save versions.';

function fakeRoom(others: [number, Presence][] = []): RoomConnection {
	return {
		state: ONLINE,
		others: new Map(others),
		reconnect: vi.fn(),
	} as unknown as RoomConnection;
}

async function shown(editor: Editor, versionsShut?: string) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const onclose = vi.fn();
	await render(PagePart, {
		target,
		props: { component: HistoryPanel, props: { editor, versionsShut, onclose } },
	});
	return { onclose };
}

/** An editor two changes into a session: a subtitle, then another map style. */
function edited(room?: RoomConnection): Editor {
	const world = testWorld();
	const editor = new Editor(room ? { ...world, room } : world, immediateEngine);
	editor.setSubtitle('The West');
	editor.setStyle(parchmentStyle.id);
	return editor;
}

const changes = () => page.getByRole('list', { name: 'Changes' });
/** A change's row by what it did: its name goes on to say when. */
const change = (did: string) =>
	changes().getByRole('button', {
		name: new RegExp(`^${did.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
	});
const rows = () =>
	[...changes().element().querySelectorAll('button, [data-slot="others-change"]')].map((row) =>
		row.querySelector('span')?.textContent?.trim(),
	);

describe('history panel', () => {
	it('lists this session’s changes from the first, each by what it did, and marks where the world stands', async () => {
		const editor = edited();
		await shown(editor);
		expect(rows()).toEqual(['Opened', 'Subtitle: The West', 'Map style: Parchment']);
		await expect.element(change('Map style: Parchment')).toHaveAttribute('aria-current', 'step');
		await expect.element(change('Subtitle: The West')).not.toHaveAttribute('aria-current');
		editor.setSubtitle('The East');
		await expect
			.poll(rows)
			.toEqual(['Opened', 'Subtitle: The West', 'Map style: Parchment', 'Subtitle: The East']);
	});

	it('says there are no changes yet in a world just opened', async () => {
		await shown(new Editor(testWorld(), immediateEngine));
		await expect.element(page.getByText('No changes yet.')).toBeVisible();
		expect(page.getByRole('list', { name: 'Changes' }).elements()).toHaveLength(0);
	});

	it('keeps the steps undone before another change as a branch, and goes to one by a press', async () => {
		const editor = edited();
		await shown(editor);
		editor.undo();
		editor.setSubtitle('The East');
		await expect
			.poll(rows)
			.toEqual(['Opened', 'Subtitle: The West', 'Map style: Parchment', 'Subtitle: The East']);
		expect(editor.style).not.toBe(parchmentStyle);
		await change('Map style: Parchment').click();
		expect(editor.style).toBe(parchmentStyle);
		expect(editor.subtitle).toBe('The West');
		await expect.element(change('Map style: Parchment')).toHaveAttribute('aria-current', 'step');
		await change('Subtitle: The East').click();
		expect(editor.subtitle).toBe('The East');
		expect(editor.style).not.toBe(parchmentStyle);
	});

	it('goes back to the start, and follows undo and redo made anywhere', async () => {
		const editor = edited();
		await shown(editor);
		await change('Opened').click();
		expect(editor.subtitle).toBe('');
		expect(editor.canUndo).toBe(false);
		editor.redo();
		await expect.element(change('Subtitle: The West')).toHaveAttribute('aria-current', 'step');
	});

	it('is worked from the keyboard: each change a stop of the Tab key, gone to by Enter', async () => {
		const editor = edited();
		await shown(editor);
		(page.getByRole('button', { name: 'Close history' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{Tab}{Tab}');
		await expect.element(change('Subtitle: The West')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		expect(editor.style).not.toBe(parchmentStyle);
		await expect.element(change('Subtitle: The West')).toHaveAttribute('aria-current', 'step');
	});

	it('says what someone else changed and who they are, under the step it came at, with no way back on it', async () => {
		const theirs = new Y.Doc();
		const editor = edited(fakeRoom([[theirs.clientID, { user: { id: 'bob', name: 'Bob' } }]]));
		Y.applyUpdate(theirs, Y.encodeStateAsUpdate(editor.world.doc));
		await shown(editor);
		const bob = createSession(theirs, 'bob');
		for (const [id, name] of [
			['b_1', 'Bobland'],
			['b_2', 'Bobmark'],
		] as const) {
			nameThing(bob, { id, type: 'landmass', seed: { x: 0, y: 0 }, name });
			Y.applyUpdate(
				editor.world.doc,
				Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(editor.world.doc)),
				'remote',
			);
		}
		await expect
			.poll(rows)
			.toEqual([
				'Opened',
				'Subtitle: The West',
				'Map style: Parchment',
				'Bob: Named Bobland',
				'Bob: Named Bobmark',
			]);
		expect(changes().getByRole('button').elements()).toHaveLength(3);
		// Going back on her own steps leaves what he made.
		await change('Opened').click();
		expect(editor.entities.map(({ name }) => name).sort()).toEqual(['Bobland', 'Bobmark']);
	});

	it('names who the room says made a change, a removal too, which carries no writer of its own', async () => {
		const theirs = new Y.Doc();
		const editor = edited(fakeRoom([[theirs.clientID, { user: { id: 'bob', name: 'Bob' } }]]));
		Y.applyUpdate(theirs, Y.encodeStateAsUpdate(editor.world.doc));
		await shown(editor);
		const bob = createSession(theirs, 'bob');
		const arrive = () =>
			Y.applyUpdate(
				editor.world.doc,
				Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(editor.world.doc)),
				new RemoteChange('bob'),
			);
		nameThing(bob, { id: 'b_1', type: 'landmass', seed: { x: 0, y: 0 }, name: 'Bobland' });
		arrive();
		bob.undo.undo();
		arrive();
		await expect
			.poll(rows)
			.toEqual([
				'Opened',
				'Subtitle: The West',
				'Map style: Parchment',
				'Bob: Named Bobland',
				'Bob: Removed a name',
			]);
	});

	it('says Someone made a change whose writer is not in the world', async () => {
		const theirs = new Y.Doc();
		const editor = edited(fakeRoom());
		Y.applyUpdate(theirs, Y.encodeStateAsUpdate(editor.world.doc));
		await shown(editor);
		nameThing(createSession(theirs, 'cyd'), {
			id: 'c_1',
			type: 'landmass',
			seed: { x: 0, y: 0 },
			name: 'Cydland',
		});
		Y.applyUpdate(
			editor.world.doc,
			Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(editor.world.doc)),
			'remote',
		);
		await expect.poll(rows).toContain('Someone: Named Cydland');
	});

	it('says how versions come to be kept where a guest’s world keeps none, and nothing of versions where none can be', async () => {
		await shown(edited(), SHUT);
		await expect.element(page.getByRole('heading', { name: 'Versions' })).toBeVisible();
		await expect.element(page.getByText(SHUT)).toBeVisible();
	});

	it('closes by its button', async () => {
		const { onclose } = await shown(edited());
		expect(page.getByRole('heading', { name: 'Versions' }).elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Close history' }).click();
		expect(onclose).toHaveBeenCalledOnce();
	});

	it('has no accessibility violations, with a branch left behind and another’s change listed', async () => {
		const theirs = new Y.Doc();
		const editor = edited(fakeRoom([[theirs.clientID, { user: { id: 'bob', name: 'Bob' } }]]));
		Y.applyUpdate(theirs, Y.encodeStateAsUpdate(editor.world.doc));
		editor.undo();
		editor.setSubtitle('The East');
		nameThing(createSession(theirs, 'bob'), {
			id: 'b_1',
			type: 'landmass',
			seed: { x: 0, y: 0 },
			name: 'Bobland',
		});
		Y.applyUpdate(
			editor.world.doc,
			Y.encodeStateAsUpdate(theirs, Y.encodeStateVector(editor.world.doc)),
			'remote',
		);
		await shown(editor, SHUT);
		await expect.element(change('Subtitle: The East')).toBeVisible();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});
});
