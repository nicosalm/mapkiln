// How a thing's Details open, follow what is selected, and close, beside the outline (PLAN D139).
import { MAX_CUSTOM_FIELDS, MAX_FIELD_TEXT_LENGTH } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { villagesEditor } from '../testing/villages';

describe('a thing’s Details', () => {
	it('open with the outline, selecting the thing, and close leaving the outline open', async () => {
		const editor = await villagesEditor();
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
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.select('e_wick');
		expect(editor.detailsId).toBe('e_wick');
		editor.select(undefined);
		expect(editor.detailsId).toBe('e_wick');
	});

	it('open from the Details key on what is selected, and close from it again, asking first where edits are unsaved', async () => {
		const editor = await villagesEditor();
		editor.select('e_holt');
		editor.toggleDetails();
		expect(editor.detailsId).toBe('e_holt');
		editor.toggleDetails();
		expect(editor.detailsId).toBeUndefined();
		editor.toggleDetails();
		editor.detailsUnsaved = true;
		editor.toggleDetails();
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsAsked).toBeDefined();
		editor.discardDetails();
		expect(editor.detailsId).toBeUndefined();
	});

	it('are not opened by selecting while they are shut', async () => {
		const editor = await villagesEditor();
		editor.select('e_wick');
		expect(editor.detailsId).toBeUndefined();
	});

	// Regression: shutting the outline by Escape left the Details marked open, their button pressed.
	it('close with the outline, and with the stage that has no outline', async () => {
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.outlineOpen = false;
		expect(editor.detailsId).toBeUndefined();
		editor.openDetails('e_holt');
		editor.stage = 'terrain';
		expect(editor.detailsId).toBeUndefined();
	});

	it('of the world itself open in any stage without the outline, and give way to a thing selected', async () => {
		const editor = await villagesEditor();
		editor.stage = 'terrain';
		editor.openWorldDetails();
		editor.detailsUnsaved = true;
		editor.stage = 'places';
		editor.outlineOpen = false;
		expect(editor.worldDetailsOpen).toBe(true);
		expect(editor.detailsAsked).toBeUndefined();
		// Viewing ends their editing, so it asks first.
		editor.stage = 'view';
		expect(editor.stage).toBe('places');
		editor.keepDetails();
		editor.detailsUnsaved = false;
		editor.select('e_holt');
		expect(editor.detailsId).toBe('e_holt');
	});

	// Regression: a realm pressed in the world's Details in Terrain shut them and showed nothing.
	it('of the world lead from Terrain to a thing’s, in Places, and there show the map for a thing found', async () => {
		const editor = await villagesEditor();
		editor.stage = 'terrain';
		editor.openWorldDetails();
		editor.lookUp('e_holt');
		expect(editor.stage).toBe('terrain');
		expect(editor.detailsId).toBeUndefined();
		editor.openWorldDetails();
		editor.openDetails('e_wick');
		expect(editor.stage).toBe('places');
		expect(editor.detailsId).toBe('e_wick');
	});

	it('ask before letting unsaved edits go, wherever the change comes from, and make it once let go', async () => {
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.select('e_wick');
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsAsked).toBeDefined();
		editor.keepDetails();
		expect(editor.detailsAsked).toBeUndefined();
		editor.outlineOpen = false;
		expect(editor.outlineOpen).toBe(true);
		expect(editor.detailsAsked).toBeDefined();
		editor.discardDetails();
		expect(editor.detailsId).toBeUndefined();
		expect(editor.outlineOpen).toBe(false);
	});

	// Regression: going to Terrain shut the Outline and the Details with it, their edits lost unasked.
	it('ask before a stage with no outline, or one where nothing is edited, lets unsaved edits go', async () => {
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.stage = 'terrain';
		expect(editor.stage).toBe('places');
		expect(editor.detailsAsked).toBeDefined();
		editor.keepDetails();
		expect(editor.stage).toBe('places');
		editor.stage = 'view';
		expect(editor.detailsAsked).toBeDefined();
		editor.discardDetails();
		expect(editor.stage).toBe('view');
		expect(editor.detailsId).toBe('e_holt');
		expect(editor.detailsUnsaved).toBe(false);
	});

	// Regression: a Terrain tool's key went to Terrain without asking, and the edits were lost.
	it('ask before a tool of a stage with no outline lets unsaved edits go', async () => {
		const editor = await villagesEditor();
		const before = editor.tool;
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.tool = 'relief';
		expect(editor.stage).toBe('places');
		expect(editor.tool).toBe(before);
		expect(editor.detailsId).toBe('e_holt');
		editor.keepDetails();
		expect(editor.stage).toBe('places');
		editor.tool = 'relief';
		editor.discardDetails();
		expect(editor.stage).toBe('terrain');
		expect(editor.tool).toBe('relief');
		expect(editor.detailsId).toBeUndefined();
	});

	// Regression: a window made narrower than the editor ended the editing, and the edits were lost.
	it('stay in editing in a window made too narrow for the editor, until their edits are saved or let go', async () => {
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.fitsScreen = false;
		expect(editor.readOnly).toBe(false);
		expect(editor.canEdit).toBe(true);
		editor.detailsUnsaved = false;
		expect(editor.readOnly).toBe(true);
	});

	// Regression: keeping the edits left the other thing selected, the map and the Details telling of two.
	it('select the thing the Details tell of again where its edits are kept', async () => {
		const editor = await villagesEditor();
		editor.openDetails('e_holt');
		editor.detailsUnsaved = true;
		editor.select('e_wick');
		editor.keepDetails();
		expect(editor.selectedId).toBe('e_holt');
		expect(editor.detailsId).toBe('e_holt');
	});

	it('save nothing where anything does not fit, and say so', async () => {
		const editor = await villagesEditor();
		const saved = editor.saveDetails('e_holt', {
			fields: { population: { number: 12 }, aka: { text: 'x'.repeat(MAX_FIELD_TEXT_LENGTH + 1) } },
		});
		expect(saved).toBe(false);
		expect(editor.entity('e_holt')?.fields).toBeUndefined();
		expect(editor.saveDetails('e_holt', { fields: { population: { number: 12 } } })).toBe(true);
	});

	it('add no field of the world’s own past the most a world holds', async () => {
		const editor = await villagesEditor();
		for (let i = 0; i < MAX_CUSTOM_FIELDS; i++)
			expect(
				editor.addField({ label: `Field ${i}`, type: 'text', scope: { type: 'settlement' } }),
			).toBeDefined();
		expect(
			editor.addField({ label: 'One more', type: 'text', scope: { type: 'settlement' } }),
		).toBeUndefined();
	});
});
