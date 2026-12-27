// The app's own styles: the card's size is CSS.
import '../../routes/layout.css';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import EditorPart from '../testing/editor-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import { MAX_MAGNIFICATION, ZOOM_CARD_REACH } from './config';
import { Editor } from './editor.svelte';
import { timesOf } from './times';
import ZoomControls from './zoom-controls.svelte';

it('reaches no farther into the canvas than a fitted world leaves clear for it', async () => {
	const editor = new Editor(testWorld(), immediateEngine);
	await render(EditorPart, { component: ZoomControls, editor });
	const card = page.getByRole('button', { name: 'Zoom in' }).element().parentElement;
	for (const magnification of [1, MAX_MAGNIFICATION]) {
		editor.view = { ...editor.view, magnification };
		await expect
			.element(page.getByRole('button', { name: `${timesOf(magnification)}, Fit world` }))
			.toBeVisible();
		const box = card?.getBoundingClientRect();
		const { right = '0', bottom = '0' } = card ? getComputedStyle(card) : {};
		expect((box?.width ?? 0) + Number.parseFloat(right)).toBeLessThanOrEqual(
			ZOOM_CARD_REACH.widthPx,
		);
		expect((box?.height ?? 0) + Number.parseFloat(bottom)).toBeLessThanOrEqual(
			ZOOM_CARD_REACH.heightPx,
		);
	}
});
