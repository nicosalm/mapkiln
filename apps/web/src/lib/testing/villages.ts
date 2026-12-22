// A world with two villages, Holt and Wick, open in Places: what the tests of Details start from.
import { placePoint } from '@map/doc';
import { expect } from 'vitest';
import { Editor } from '../editor/editor.svelte';
import { immediateEngine, testWorld } from './test-world';

const KM = 1000;

export async function villagesEditor(): Promise<Editor> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.stage = 'places';
	for (const [name, x] of [
		['Holt', 0],
		['Wick', 100 * KM],
	] as const) {
		placePoint(editor.world.session, {
			entityId: `e_${name.toLowerCase()}`,
			featureId: `f_${name.toLowerCase()}`,
			kind: 'settlement',
			classId: 'village',
			name,
			at: { x, y: 0 },
		});
	}
	await expect.poll(() => editor.entities.length).toBe(2);
	return editor;
}
