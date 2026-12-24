import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { START_LABELS } from '../worlds/start-labels';
import { Editor } from './editor.svelte';
import EmptyWorld from './empty-world.svelte';

/** A continent is derived in the test's own thread, which takes a second or two. */
const DERIVE_MS = 15_000;
const CANVAS = { widthPx: 1280, heightPx: 800 };

async function shown(): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.resize(CANVAS);
	await render(EditorPart, { component: EmptyWorld, editor });
	return editor;
}

const generate = () => page.getByRole('button', { name: START_LABELS.starter });

describe('empty world', () => {
	it(
		'generates a continent by keyboard, as one undo step, and brings it into view',
		async () => {
			const editor = await shown();
			const { rules } = { rules: { region: { enabled: false } } };
			expect((await axe.run(document.body, { rules })).violations).toEqual([]);
			const before = editor.view;
			await userEvent.keyboard('{Tab}');
			await expect.element(generate()).toHaveFocus();
			await userEvent.keyboard('{Enter}');
			expect(editor.unpainted).toBe(false);
			await expect.element(generate()).not.toBeInTheDocument();
			await expect.poll(() => editor.view, { timeout: DERIVE_MS }).not.toBe(before);
			editor.undo();
			expect(editor.unpainted).toBe(true);
			expect(editor.canUndo).toBe(false);
			await expect.element(generate()).toBeVisible();
		},
		DERIVE_MS * 2,
	);

	it('is replaced by the options of a tool that has them', async () => {
		const editor = await shown();
		await expect.element(generate()).toBeVisible();
		editor.tool = 'relief';
		await expect.element(generate()).not.toBeInTheDocument();
	});

	it('is not shown in the View stage', async () => {
		const editor = await shown();
		editor.stage = 'view';
		await expect.element(generate()).not.toBeInTheDocument();
	});
});
