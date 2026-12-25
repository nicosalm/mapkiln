// A land's name gives way to its realms' names once the map shows more than its overview (PLAN D141).
import '../../routes/layout.css';
import { paintPolity } from '@map/doc';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CanvasPart from '../testing/canvas-part.svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { OVERVIEW_BELOW_MAGNIFICATION } from './config';
import { Editor } from './editor.svelte';

const LAND = { layer: 'surface', value: 'land' } as const;
const CORRIDOR_M = 20_000;
const LAND_HALF_M = 900_000;
const REALM = 'e_realm';
/** On the small canvas of a test, a land's name can be read from about this close. */
const CLOSE_ENOUGH_TO_READ = OVERVIEW_BELOW_MAGNIFICATION * 3;

const square = (half: number) =>
	Float64Array.of(-half, -half, half, -half, half, half, -half, half);
const derived = (editor: Editor) => expect.poll(() => editor.sceneRevision).toBe(editor.revision);

/** A large land named Mainland, looked at closer than the overview. */
async function mainland(): Promise<{ editor: Editor; land: string }> {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.viewport = { widthPx: 1_200, heightPx: 600 };
	editor.setSetting('weather.rain', 0);
	editor.paint(LAND, [square(LAND_HALF_M)], CORRIDOR_M);
	editor.stage = 'places';
	await derived(editor);
	render(EditorPart, { component: CanvasPart, editor });
	await expect.element(page.getByRole('application', { name: 'Map canvas' })).toBeVisible();
	await expect.poll(() => editor.faces !== undefined).toBe(true);
	await editor.clickAt(editor.pageOf({ x: 0, y: 600_000 }));
	editor.commitName('Mainland');
	await derived(editor);
	const land = editor.selectedId ?? '';
	editor.select(undefined);
	editor.view = { ...editor.view, magnification: CLOSE_ENOUGH_TO_READ };
	return { editor, land };
}

const named = (editor: Editor) => editor.shownLabels.map(({ provenance }) => provenance[0]);

describe('a land’s name, seen closer than the overview', () => {
	it('is shown while no realm is named on the land, and gives way to one that is', async () => {
		const { editor, land } = await mainland();
		await expect.poll(() => named(editor)).toContain(land);
		paintPolity(editor.world.session, {
			entityId: REALM,
			classId: 'realm',
			name: 'Westmark',
			color: 1,
			strokes: [{ id: 'op_w', shape: [square(LAND_HALF_M)] }],
			now: 1,
		});
		await expect.poll(() => named(editor)).toContain(REALM);
		expect(named(editor)).not.toContain(land);
		// It can still be selected, and is drawn while it is.
		editor.select(land);
		expect(editor.chosenLabels.map(({ provenance }) => provenance[0])).toContain(land);
		editor.select(undefined);
		editor.view = { ...editor.view, magnification: OVERVIEW_BELOW_MAGNIFICATION * 0.9 };
		expect(editor.overviewShown).toBe(true);
		expect(named(editor)).toEqual(expect.arrayContaining([land, REALM]));
	});
});
