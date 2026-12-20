import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Editor } from '../editor/editor.svelte';
import { notify } from '../notify';
import PagePart from '../testing/page-part.svelte';
import { immediateEngine, testWorld } from '../testing/test-world';
import ExportDialog from './export-dialog.svelte';

const LAND = { layer: 'surface', value: 'land' } as const;
const HALF_M = 300_000;
const CORRIDOR_M = 20_000;

const FREE = { maxPngPx: 4096, svg: false };

/** The error the next export throws. When unset, exports run normally. */
const failing = vi.hoisted(() => ({ with: undefined as Error | undefined }));
vi.mock('./export', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./export')>();
	const failOr =
		<Args extends unknown[]>(run: (...args: Args) => Promise<Blob>) =>
		(...args: Args) =>
			failing.with ? Promise.reject(failing.with) : run(...args);
	return {
		...actual,
		exportImage: failOr(actual.exportImage),
		exportVector: failOr(actual.exportVector),
	};
});

async function shown(format: 'image' | 'vector', plan: Record<string, unknown> = {}) {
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
		props: {
			component: ExportDialog,
			props: { open: true, format, editor, worldName: 'Holt', ...plan },
		},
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

	it('keeps a size wider than the plan allows in reach to say why, and never chooses it', async () => {
		await shown('image', { allowance: FREE, exporter: 'owner' });
		const fourK = page.getByRole('radio', { name: '4K' });
		const eightK = page.getByRole('radio', { name: '8K' });
		await expect.element(eightK).toHaveAttribute('aria-disabled', 'true');
		await expect
			.element(page.getByRole('radio', { name: '2K' }))
			.not.toHaveAttribute('aria-disabled');
		(fourK.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(eightK).toHaveFocus();
		await expect.element(page.getByText('8K comes with Supporter.')).toBeVisible();
		await userEvent.keyboard('{Enter}');
		(eightK.element() as HTMLElement).click();
		await expect.element(fourK).toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('4096 × 2048 px')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeEnabled();
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('says whose plan SVG comes with and where its prices are, and exports none without it', async () => {
		await shown('vector', { allowance: FREE, exporter: 'member' });
		await expect
			.poll(() => page.getByRole('dialog').element().textContent)
			.toContain('SVG export comes with Supporter, on the owner’s plan.');
		await expect
			.element(page.getByRole('link', { name: 'See pricing' }))
			.toHaveAttribute('href', '/pricing');
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeDisabled();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('tells a visitor that SVG is for the people in a world, with no price to see', async () => {
		await shown('vector', { allowance: FREE, exporter: 'visitor' });
		await expect.element(page.getByText('SVG export is for members of this world.')).toBeVisible();
		expect(page.getByRole('link', { name: 'See pricing' }).elements()).toEqual([]);
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeDisabled();
	});

	it('waits while the map is behind the world, and says so', async () => {
		const editor = await shown('image');
		editor.waitingSince = performance.now();
		await expect.element(page.getByText('Waiting for the map to update.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeDisabled();
		editor.waitingSince = undefined;
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeEnabled();
	});

	// Regression: a failed export showed the raw error text, such as "2D canvas context unavailable".
	it.each([
		['image', 'Nothing was downloaded. Try again, or choose a smaller size.'],
		['vector', 'Nothing was downloaded. Try again.'],
	] as const)('uses standard wording when an %s export fails', async (format, description) => {
		const said = vi.spyOn(notify, 'error').mockImplementation(() => 0);
		failing.with = new Error('2D canvas context unavailable');
		onTestFinished(() => {
			said.mockRestore();
			failing.with = undefined;
		});
		await shown(format);
		await page.getByRole('button', { name: 'Export' }).click();
		await vi.waitFor(() => expect(said).toHaveBeenCalledOnce());
		expect(said.mock.calls[0]).toEqual(['Could not export the map', { description }]);
	});
});
