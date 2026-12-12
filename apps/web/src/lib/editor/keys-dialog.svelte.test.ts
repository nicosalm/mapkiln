import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { RoomConnection } from '../sync/room-connection.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import KeysDialog from './keys-dialog.svelte';
import { SHORTCUTS, shortcutKeys } from './shortcuts';

const VIEWING = {
	state: { connection: 'online', role: 'viewer', synced: true, unsaved: false },
	others: new Map(),
} as unknown as RoomConnection;

async function shown(editor = new Editor(testWorld(), immediateEngine)): Promise<Editor> {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: KeysDialog, props: { open: true, editor } },
	});
	await expect.element(dialog()).toBeVisible();
	await Promise.all(document.getAnimations().map((animation) => animation.finished));
	return editor;
}

const dialog = () => page.getByRole('dialog', { name: 'Keyboard shortcuts' });
/** The keys the list shows beside what they do, in a group, as their caps read. */
function keysFor(group: string, label: string): string[] | undefined {
	const section = dialog().getByRole('region', { name: group, exact: true }).element();
	const term = [...section.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === label);
	return (
		term &&
		[...(term.nextElementSibling?.querySelectorAll('[data-slot="kbd"]') ?? [])].map(
			(cap) => cap.textContent?.trim() ?? '',
		)
	);
}

describe('keys dialog', () => {
	it('lists what each key does beside its caps, in groups, and passes axe', async () => {
		await shown();
		expect(keysFor('Changes', 'Undo')).toEqual(shortcutKeys(SHORTCUTS.undo));
		expect(keysFor('Tools', 'Land')).toEqual(['B']);
		expect(keysFor('Stages', 'Places')).toEqual(shortcutKeys('Shift+Digit2'));
		expect(keysFor('A selected peak', 'Volcano')).toEqual(shortcutKeys(SHORTCUTS.peakShape));
		expect(keysFor('On the map, with a tool that points', 'Move the pointer')).toEqual([
			'↑',
			'↓',
			'←',
			'→',
		]);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('lists the keys that look, and none that change the world, where it is only viewed', async () => {
		await shown(new Editor({ ...testWorld(), room: VIEWING }, immediateEngine));
		expect(keysFor('Tools', 'Select')).toEqual(['V']);
		expect(keysFor('Tools', 'Land')).toBeUndefined();
		expect(dialog().getByRole('region', { name: 'Changes' }).elements()).toEqual([]);
	});

	it('leads to Help in a tab of its own, and closes on Escape', async () => {
		await shown();
		const help = dialog().getByRole('link', { name: 'Help' });
		await expect.element(help).toHaveAttribute('href', '/help');
		await expect.element(help).toHaveAttribute('target', '_blank');
		await userEvent.keyboard('{Escape}');
		await expect.element(dialog()).not.toBeInTheDocument();
	});
});
