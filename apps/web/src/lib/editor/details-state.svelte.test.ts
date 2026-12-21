// How a thing's Details open, follow what is selected, and close, beside the outline (PLAN D139).
import { MAX_CUSTOM_FIELDS, MAX_FIELD_TEXT_LENGTH, placePoint } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';

const KM = 1000;

async function world(): Promise<Editor> {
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

describe('a thing’s Details', () => {
	it('open with the outline, selecting the thing, and close leaving the outline open', async () => {
		const editor = await world();
		editor.outlineOpen = false;
		editor.openDetails('e_holt');
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.outlineOpen).toBe(true);
		expect(editor.selectedId).toBe('e_holt');
		editor.closeDetails();
		expect(editor.detailsId).toBeUndefined();
		expect(editor.outlineOpen).toBe(true);
		expect(editor.selectedId).toBe('e_holt');
	});

	it('follow what is selected while open, and stay on the last thing when the selection clears', async () => {
		const editor = await world();
		editor.openDetails('e_holt');
		editor.select('e_wick');
		expect(editor.detailsId).toBe('e_wick');
		editor.select(undefined);
		expect(editor.detailsId).toBe('e_wick');
	});

	it('open from the Details key on what is selected, and close from it again, asking first where edits are unsaved', async () => {
		const editor = await world();
		editor.select('e_holt');
		editor.toggleDetails();
		expect(editor.detailsId).toBe('e_holt');
		editor.toggleDetails();
		expect(editor.detailsId).toBeUndefined();
		editor.toggleDetails();
		editor.detailsUnsaved = true;
		editor.toggleDetails();
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsAsked).toEqual({ to: undefined });
		editor.discardDetails();
		expect(editor.detailsId).toBeUndefined();
	});

	it('are not opened by selecting while they are shut', async () => {
		const editor = await world();
		editor.select('e_wick');
		expect(editor.detailsId).toBeUndefined();
	});

	// Regression: shutting the outline by Escape left the Details marked open, their button pressed.
	it('close with the outline, and with the stage that has no outline', async () => {
		const editor = await world();
		editor.openDetails('e_holt');
		editor.outlineOpen = false;
		expect(editor.detailsId).toBeUndefined();
		editor.openDetails('e_holt');
		editor.stage = 'terrain';
		expect(editor.detailsId).toBeUndefined();
	});

	it('ask before letting unsaved edits go, wherever the change comes from, and make it once let go', async () => {
		const editor = await world();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.select('e_wick');
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsAsked).toEqual({ to: 'e_wick' });
		editor.keepDetails();
		expect(editor.detailsAsked).toBeUndefined();
		editor.outlineOpen = false;
		expect(editor.outlineOpen).toBe(true);
		expect(editor.detailsAsked).toEqual({ to: undefined, shutOutline: true });
		editor.discardDetails();
		expect(editor.detailsId).toBeUndefined();
		expect(editor.outlineOpen).toBe(false);
	});

	// Regression: going to Terrain shut the Outline and the Details with it, their edits lost unasked.
	it('ask before a stage with no outline, or one where nothing is edited, lets unsaved edits go', async () => {
		const editor = await world();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.stage = 'terrain';
		expect(editor.stage).toBe('places');
		expect(editor.detailsAsked).toEqual({ to: undefined, stage: 'terrain' });
		editor.keepDetails();
		expect(editor.stage).toBe('places');
		editor.stage = 'view';
		expect(editor.detailsAsked).toEqual({ to: 'e_holt', stage: 'view' });
		editor.discardDetails();
		expect(editor.stage).toBe('view');
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsUnsaved).toBe(false);
	});

	// Regression: keeping the edits left the other thing selected, the map and the Details telling of two.
	it('select the thing the Details tell of again where its edits are kept', async () => {
		const editor = await world();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.select('e_wick');
		editor.keepDetails();
		expect(editor.selectedId).toBe('e_holt');
		expect(editor.detailsId).toBe('e_holt');
	});

	it('save nothing where anything does not fit, and say so', async () => {
		const editor = await world();
		const saved = editor.saveDetails('e_holt', {
			fields: { population: { number: 12 }, aka: { text: 'x'.repeat(MAX_FIELD_TEXT_LENGTH + 1) } },
		});
		expect(saved).toBe(false);
		expect(editor.entity('e_holt')?.fields).toBeUndefined();
		expect(editor.saveDetails('e_holt', { fields: { population: { number: 12 } } })).toBe(true);
	});

	it('add no field of the world’s own past the most a world holds', async () => {
		const editor = await world();
		for (let i = 0; i < MAX_CUSTOM_FIELDS; i++)
			expect(
				editor.addField({ label: `Field ${i}`, type: 'text', scope: { type: 'settlement' } }),
			).toBeDefined();
		expect(
			editor.addField({ label: 'One more', type: 'text', scope: { type: 'settlement' } }),
		).toBeUndefined();
	});
});
