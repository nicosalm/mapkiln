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

/** What the browser's own bars leave of a 14-inch laptop's screen, and of a 13-inch one's. */
const LAPTOPS = [
	{ widthPx: 1512, heightPx: 858 },
	{ widthPx: 1470, heightPx: 831 },
];
const DEFAULT_VIEWPORT = { widthPx: 1280, heightPx: 800 };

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
		expect(keysFor('A selected peak', 'Turn volcano on or off')).toEqual(
			shortcutKeys(SHORTCUTS.peakShape),
		);
		expect(keysFor('Canvas', 'Move the pointer')).toEqual(['↑', '↓', '←', '→']);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('lists the keys that look, and none that change the world, where it is only viewed', async () => {
		await shown(new Editor({ ...testWorld(), room: VIEWING }, immediateEngine));
		expect(keysFor('Tools', 'Select')).toEqual(['V']);
		expect(keysFor('Tools', 'Land')).toBeUndefined();
		expect(dialog().getByRole('region', { name: 'Changes' }).elements()).toEqual([]);
	});

	// Regression: uneven columns ran the list 59 px past the dialog and cut its last line in half.
	it.each(LAPTOPS)(
		'shows every key at once in a window of $widthPx by $heightPx',
		async (laptop) => {
			await page.viewport(laptop.widthPx, laptop.heightPx);
			onTestFinished(() => page.viewport(DEFAULT_VIEWPORT.widthPx, DEFAULT_VIEWPORT.heightPx));
			await shown();
			await document.fonts.ready;
			const list = dialog().element().querySelector('.overflow-y-auto');
			expect(list?.scrollHeight).toBe(list?.clientHeight);
		},
	);

	it('takes the wheel for the device chosen under the keys, by the keyboard too, and remembers it', async () => {
		onTestFinished(() => localStorage.removeItem('mapkiln:input-device'));
		const editor = await shown();
		const choice = (name: string) => dialog().getByRole('radio', { name, exact: true });
		await expect.element(choice('Automatic')).toBeChecked();
		await choice('Trackpad').click();
		await expect.element(choice('Trackpad')).toBeChecked();
		expect(editor.inputDevice).toBe('trackpad');
		expect(new Editor(testWorld(), immediateEngine).inputDevice).toBe('trackpad');
		await userEvent.keyboard('{ArrowLeft}{Enter}');
		expect(editor.inputDevice).toBe('mouse');
		// Pressed again it stays chosen: the wheel is always taken for something.
		await choice('Mouse').click();
		await expect.element(choice('Mouse')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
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
