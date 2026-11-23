import { type Derived, type DeriveInput, deriveInkMap } from '@map/engine';
import { describe, expect, it } from 'vitest';
import { Editor } from './editor.svelte';

const SQUARE_HALF_M = 200_000;
const CORRIDOR_M = 40_000;

function square(cx: number): Float64Array {
	return Float64Array.from([
		cx - SQUARE_HALF_M,
		-SQUARE_HALF_M,
		cx + SQUARE_HALF_M,
		-SQUARE_HALF_M,
		cx + SQUARE_HALF_M,
		SQUARE_HALF_M,
		cx - SQUARE_HALF_M,
		SQUARE_HALF_M,
	]);
}

/** A derive whose results resolve only when the test says so, in any order. */
function controlledDerive() {
	const pending: { input: DeriveInput; resolve: (d: Derived) => void }[] = [];
	const derive = (input: DeriveInput) =>
		new Promise<Derived>((resolve) => pending.push({ input, resolve }));
	const settle = (index: number) => {
		const job = pending[index];
		if (job) job.resolve(deriveInkMap(job.input));
	};
	return { derive, pending, settle };
}

describe('Editor', () => {
	it('paints, undoes and redoes', async () => {
		const editor = new Editor(async (input) => deriveInkMap(input));
		editor.paint('land', [square(0)], CORRIDOR_M);
		expect(editor.canUndo).toBe(true);
		editor.undo();
		expect(editor.ops).toHaveLength(0);
		expect(editor.canRedo).toBe(true);
		editor.redo();
		expect(editor.ops).toHaveLength(1);
		expect(editor.canRedo).toBe(false);
	});

	it('clears redo history on a new stroke', () => {
		const editor = new Editor(async (input) => deriveInkMap(input));
		editor.paint('land', [square(0)], CORRIDOR_M);
		editor.undo();
		editor.paint('land', [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		expect(editor.canRedo).toBe(false);
	});

	it('shows only the newest result when results arrive out of order', async () => {
		const { derive, settle } = controlledDerive();
		const editor = new Editor(derive);
		editor.paint('land', [square(0)], CORRIDOR_M);
		editor.paint('land', [square(SQUARE_HALF_M * 4)], CORRIDOR_M);
		settle(1);
		await Promise.resolve();
		expect(editor.sceneRevision).toBe(2);
		settle(0);
		await Promise.resolve();
		expect(editor.sceneRevision).toBe(2);
	});
});
