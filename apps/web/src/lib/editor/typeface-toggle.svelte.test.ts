import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import TypefaceToggle from './typeface-toggle.svelte';

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: TypefaceToggle, editor });
	return editor;
}

const choice = (name: string) => page.getByRole('radio', { name, exact: true });

describe('typeface toggle', () => {
	it('sets a new world’s names in the sans, and says so', async () => {
		const editor = shown();
		expect(editor.typeface).toBe('sans');
		await expect.element(choice('Sans')).toBeChecked();
		await expect.element(choice('Serif')).not.toBeChecked();
		await expect.element(choice('Hand-lettered')).not.toBeChecked();
	});

	it('shows each typeface by letters drawn from its own face', async () => {
		shown();
		for (const typeface of ['sans', 'serif', 'hand']) {
			await expect
				.poll(() => document.querySelector(`[data-typeface-mark="${typeface}"] path`))
				.not.toBeNull();
		}
		const drawn = ['sans', 'serif', 'hand'].map(
			(typeface) =>
				document.querySelector(`[data-typeface-mark="${typeface}"] path`)?.getAttribute('d') ?? '',
		);
		expect(new Set(drawn).size).toBe(3);
	});

	it('sets the world’s names in the typeface clicked, as one undo step each', async () => {
		const editor = shown();
		await choice('Serif').click();
		expect(editor.typeface).toBe('serif');
		await expect.element(choice('Serif')).toBeChecked();
		await choice('Hand-lettered').click();
		expect(editor.typeface).toBe('hand');
		editor.undo();
		await expect.element(choice('Serif')).toBeChecked();
		editor.undo();
		await expect.element(choice('Sans')).toBeChecked();
		editor.redo();
		expect(editor.typeface).toBe('serif');
	});

	it('keeps the typeface the world has when it is clicked again', async () => {
		const editor = shown();
		await choice('Sans').click();
		expect(editor.typeface).toBe('sans');
		expect(editor.world.session.undo.canUndo()).toBe(false);
	});

	it('is reached and worked from the keyboard', async () => {
		const editor = shown();
		await userEvent.keyboard('{Tab}');
		await expect.element(choice('Sans')).toHaveFocus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(choice('Serif')).toHaveFocus();
		await userEvent.keyboard(' ');
		expect(editor.typeface).toBe('serif');
		await userEvent.keyboard('{ArrowRight}{Enter}');
		expect(editor.typeface).toBe('hand');
	});

	it('derives the map in the typeface chosen: every name set in it', async () => {
		const editor = shown();
		await choice('Serif').click();
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		for (const label of editor.scene?.labels ?? []) expect(label.face).toMatch(/^kiln-serif-/);
	});

	it('has no accessibility violations', async () => {
		shown();
		await expect.element(choice('Sans')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
		await choice('Hand-lettered').click();
		// The tooltip a pointer resting on it opens goes once the pointer does.
		await choice('Hand-lettered').unhover();
		await expect.element(page.getByText('Hand-lettered names').first()).not.toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
