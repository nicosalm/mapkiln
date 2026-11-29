import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { Editor } from './editor.svelte';
import StageSwitch from './stage-switch.svelte';
import { STAGES } from './stages';

const LAND = { layer: 'surface', value: 'land' } as const;
const FOREST = { layer: 'cover', value: 'forest' } as const;
const HALF_M = 300_000;
const square = (half: number) =>
	Float64Array.from([-half, -half, half, -half, half, half, -half, half]);

function shown(): Editor {
	const editor = new Editor(testWorld(), immediateEngine);
	render(EditorPart, { component: StageSwitch, editor });
	return editor;
}

/** A stage's button: its name begins with the stage's, and may go on to count what waits in it. */
const stage = (name: string) => page.getByRole('radio', { name: new RegExp(`^${name}`) });

describe('stage switch', () => {
	it('shows each stage’s key after its name, Shift and its number, and says it', async () => {
		shown();
		for (const [index, label] of ['Terrain', 'Places', 'View'].entries()) {
			const item = stage(label);
			await expect.element(item).toHaveAttribute('aria-keyshortcuts', `Shift+${index + 1}`);
			expect(item.element().querySelector('[data-slot="key-cue"]')?.textContent?.trim()).toBe(
				`⇧${index + 1}`,
			);
		}
	});

	it('offers every stage, with the one in use marked', async () => {
		shown();
		for (const { label } of STAGES) await expect.element(stage(label)).toBeVisible();
		await expect.element(stage('Terrain')).toBeChecked();
		await expect.element(stage('Places')).not.toBeChecked();
	});

	it('goes to a stage on a click, and stays in it when it is pressed again', async () => {
		const editor = shown();
		await stage('Places').click();
		expect(editor.stage).toBe('places');
		expect(editor.tool).toBe('select');
		await expect.element(stage('Places')).toBeChecked();
		await stage('Places').click();
		expect(editor.stage).toBe('places');
		await expect.element(stage('Places')).toBeChecked();
	});

	it('goes from stage to stage by the keyboard', async () => {
		const editor = shown();
		(stage('Terrain').element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.poll(() => editor.stage).toBe('places');
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect.poll(() => editor.stage).toBe('view');
		await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{Enter}');
		await expect.poll(() => editor.stage).toBe('terrain');
	});

	it('goes to View, where the world is only looked at, and leaves it by the switch alone', async () => {
		const editor = shown();
		await stage('View').click();
		expect(editor.stage).toBe('view');
		expect(editor.canEdit).toBe(false);
		await expect.element(stage('View')).toBeChecked();
		// A brush's key does not leave it.
		editor.tool = 'land';
		await expect.element(stage('View')).toBeChecked();
		await stage('Terrain').click();
		expect(editor.canEdit).toBe(true);
		expect(editor.tool).toBe('land');
		await expect.element(stage('Terrain')).toBeChecked();
	});

	it('follows the stage when a tool of another stage is taken up', async () => {
		const editor = shown();
		editor.tool = 'select';
		await expect.element(stage('Places')).toBeChecked();
		editor.tool = 'relief';
		await expect.element(stage('Terrain')).toBeChecked();
	});

	it('counts the names with nothing to hold on to, on the stage where they are seen to', async () => {
		const editor = shown();
		const waiting = () =>
			document.querySelector('[data-slot="stage-waiting"]')?.textContent?.trim();
		editor.setSetting('weather.rain', 0);
		editor.paint(LAND, [square(HALF_M)], 20_000);
		editor.paint(FOREST, [square(HALF_M / 4)], 20_000);
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		await editor.clickAt(editor.pageOf({ x: 0, y: 0 }));
		editor.commitName('Greywood');
		await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
		expect(waiting()).toBeUndefined();
		editor.paint({ layer: 'cover', value: null }, [square(HALF_M / 2)], 20_000);
		await expect.poll(() => waiting()).toBe('1 unplaced');
		await expect.element(stage('Places')).toHaveAccessibleName('Places 1 unplaced');
		// A pointer left over a stage by an earlier click would hold its tooltip open.
		await userEvent.unhover(stage('Places'));
		await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('has no accessibility violations, in a stage that changes the world and in the one that views it', async () => {
		const editor = shown();
		await expect.element(stage('Terrain')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
		editor.stage = 'view';
		await expect.element(stage('View')).toBeChecked();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
