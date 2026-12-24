// The app's own styles: axe judges contrast as the grips are drawn.
import '../../routes/layout.css';
import { createSession, createWorldDoc, readMeta, worldEdges } from '@map/doc';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { NEW_WORLD_INIT } from '../worlds/worlds';
import { EdgeEditing } from './edge-editing.svelte';
import EdgeHandles from './edge-handles.svelte';
import type { Editor } from './editor.svelte';
import { centeredView } from './view';

const VIEWPORT = { widthPx: 800, heightPx: 500 };
const STEP_M = 500_000;
const SIDES = ['West', 'East', 'North', 'South'];

/** An editor in the Terrain stage over a new world, with a place drawn where `placeX` says. */
function editorOver(placeX: number) {
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'ada');
	const bounds = () => worldEdges(readMeta(doc).surface);
	const drawn = {
		layers: { surface: [], relief: [], cover: [], political: [] },
		zones: [],
		points: [{ id: 'town', x: placeX, y: 0 }],
		routes: [],
		entities: [],
	} as unknown as ConstructorParameters<typeof EdgeEditing>[0]['drawn'];
	const edges = new EdgeEditing({
		session,
		canEdit: true,
		get bounds() {
			return bounds();
		},
		stepM: STEP_M,
		drawn,
	});
	const editor = {
		edges,
		stage: 'terrain',
		canEdit: true,
		viewport: VIEWPORT,
		get bounds() {
			return bounds();
		},
		get view() {
			return centeredView(bounds());
		},
	} as unknown as Editor;
	return { editor, bounds };
}

describe('the grips on the world’s edges', () => {
	it('are a slider on each side, whose arrow keys move that edge a line of the grid', async () => {
		const { editor, bounds } = editorOver(0);
		await render(EdgeHandles, { target: frame(VIEWPORT.widthPx), props: { editor } });
		for (const side of SIDES) {
			await expect.element(page.getByRole('slider', { name: `${side} edge` })).toBeVisible();
		}
		const before = bounds();
		page.getByRole('slider', { name: 'East edge' }).element().focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(bounds().maxX).toBe(before.maxX + STEP_M);
		await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
		expect(bounds().maxX).toBe(before.maxX - STEP_M);
	});

	it('ask before an edge hides a place, saying it is hidden and not deleted', async () => {
		const { editor, bounds } = editorOver(3_800_000);
		await render(EdgeHandles, { target: frame(VIEWPORT.widthPx), props: { editor } });
		const before = bounds();
		page.getByRole('slider', { name: 'East edge' }).element().focus();
		await userEvent.keyboard('{ArrowLeft}');
		const dialog = page.getByRole('alertdialog');
		await expect.element(dialog).toBeVisible();
		expect(dialog.element().textContent).toMatch(/1 place will be outside the world/);
		expect(dialog.element().textContent).toMatch(/will be hidden, and will return/);
		expect(bounds()).toEqual(before);
		await page.getByRole('button', { name: 'Resize' }).click();
		expect(bounds().maxX).toBe(before.maxX - STEP_M);
	});

	it.each(['light', DARK_CLASS])('pass axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		const { editor } = editorOver(0);
		await render(EdgeHandles, { target: frame(VIEWPORT.widthPx), props: { editor } });
		await expect.element(page.getByRole('slider', { name: 'East edge' })).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
