import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Editor } from '../editor/editor.svelte';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import ExportDialog from './export-dialog.svelte';

const LAND = { layer: 'surface', value: 'land' } as const;
const HALF_M = 300_000;
const CORRIDOR_M = 20_000;

async function shown(format: 'image' | 'vector') {
	const editor = new Editor(testWorld(), immediateEngine);
	editor.paint(
		LAND,
		[Float64Array.from([-HALF_M, -HALF_M, HALF_M, -HALF_M, HALF_M, HALF_M, -HALF_M, HALF_M])],
		CORRIDOR_M,
	);
	await expect.poll(() => editor.sceneRevision).toBe(editor.revision);
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: ExportDialog, props: { open: true, format, editor, worldName: 'Holt' } },
	});
	await expect.element(page.getByRole('dialog')).toBeVisible();
	await Promise.all(document.getAnimations().map((animation) => animation.finished));
	return editor;
}

describe('the export dialog', () => {
	it('offers an image at 2K, 4K or 8K, 4K first, chosen from the keyboard, and passes axe', async () => {
		await shown('image');
		await expect.element(page.getByRole('heading', { name: 'Export image' })).toBeVisible();
		const fourK = page.getByRole('radio', { name: '4K' });
		await expect.element(fourK).toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('4096 × 2048 px')).toBeVisible();
		(fourK.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect
			.element(page.getByRole('radio', { name: '8K' }))
			.toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('8192 × 4096 px')).toBeVisible();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('says the size on paper of an SVG document', async () => {
		await shown('vector');
		await expect.element(page.getByRole('heading', { name: 'Export SVG' })).toBeVisible();
		await expect
			.element(page.getByText(/^\d+ × \d+ mm\. Names, roads and marks are vectors\.$/))
			.toBeVisible();
		expect(page.getByRole('radio').elements()).toHaveLength(0);
	});

	it('waits while the map is behind the world, and says so', async () => {
		const editor = await shown('image');
		editor.waitingSince = performance.now();
		await expect.element(page.getByText('Waiting for the map to update.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeDisabled();
		editor.waitingSince = undefined;
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeEnabled();
	});
});
