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
const SUPPORTER = { maxPngPx: 8192, svg: true };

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
	return editor;
}

const PREVIEW = 'Preview of the export';
/** Waits for the preview's next picture, and gives its address and its shape. */
async function previewed(before?: string): Promise<{ address: string; aspect: number }> {
	const picture = page.getByRole('img', { name: PREVIEW });
	await expect.element(picture).toBeVisible();
	const image = picture.element() as HTMLImageElement;
	await expect.poll(() => image.src).not.toBe(before);
	return { address: image.src, aspect: image.naturalWidth / image.naturalHeight };
}
/** The color of the preview's corner, which is open sea. */
async function cornerOf(address: string): Promise<number[]> {
	const bitmap = await createImageBitmap(await (await fetch(address)).blob());
	const context = new OffscreenCanvas(1, 1).getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	context.drawImage(bitmap, 0, 0);
	return [...context.getImageData(0, 0, 1, 1).data];
}
const brightness = ([red = 0, green = 0, blue = 0]: number[]) => red + green + blue;

describe('the export dialog', () => {
	it('offers an image at 2K, 4K or 8K, 4K first, chosen from the keyboard, and passes axe', async () => {
		await shown('image');
		await previewed();
		await expect.element(page.getByRole('heading', { name: 'Export image' })).toBeVisible();
		const fourK = page.getByRole('radio', { name: '4K' });
		await expect.element(fourK).toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('4096 × 4096 px')).toBeVisible();
		(fourK.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}{Enter}');
		await expect
			.element(page.getByRole('radio', { name: '8K' }))
			.toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('8192 × 8192 px')).toBeVisible();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('says the size on paper of an SVG document', async () => {
		await shown('vector');
		await expect.element(page.getByRole('heading', { name: 'Export SVG' })).toBeVisible();
		await expect
			.element(page.getByText(/^\d+ × \d+ mm\. Names, roads and symbols stay sharp at any size\.$/))
			.toBeVisible();
		expect(page.getByRole('radio', { name: '4K' }).elements()).toHaveLength(0);
	});

	// Regression: by night the export was a dark map, and nothing said so before it was downloaded.
	it('previews the map in the colors on screen, and in the others once they are chosen', async () => {
		await shown('image');
		const light = page.getByRole('radio', { name: 'Light' });
		await expect.element(light).toBeChecked();
		const { address } = await previewed();
		const day = brightness(await cornerOf(address));
		await page.getByRole('radio', { name: 'Dark' }).click();
		const night = await previewed(address);
		expect(brightness(await cornerOf(night.address))).toBeLessThan(day);
	});

	it('previews and measures the area chosen: the land, the full map or the current view', async () => {
		const editor = await shown('image');
		editor.viewport = { widthPx: 900, heightPx: 600 };
		await expect.element(page.getByRole('radio', { name: 'Land' })).toBeChecked();
		const land = await previewed();
		expect(land.aspect).toBeCloseTo(1, 1);
		await page.getByRole('radio', { name: 'Current view' }).click();
		const view = await previewed(land.address);
		expect(view.aspect).toBeCloseTo(900 / 600, 1);
		await expect.element(page.getByText('4096 × 2731 px')).toBeVisible();
		await page.getByRole('radio', { name: 'Full map' }).click();
		expect((await previewed(view.address)).aspect).toBeCloseTo(2, 1);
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
		// Said in the dialog, and to a screen reader on the size itself: a tooltip never opens to a finger.
		await expect
			.poll(() => page.getByRole('dialog').element().textContent)
			.toContain('8K comes with Supporter.');
		await expect.element(eightK).toHaveAccessibleDescription(/^8K comes with Supporter\./);
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(eightK).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		(eightK.element() as HTMLElement).click();
		await expect.element(fourK).toHaveAttribute('aria-checked', 'true');
		await expect.element(page.getByText('4096 × 4096 px')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Export' })).toBeEnabled();
		await previewed();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('says whose plan SVG comes with and where its prices are, and exports none without it', async () => {
		await shown('vector', { allowance: FREE, exporter: 'member', own: FREE });
		await expect
			.poll(() => page.getByRole('dialog').element().textContent)
			.toContain('SVG export is available when the world’s owner has Supporter.');
		await expect
			.element(page.getByRole('link', { name: 'See pricing' }))
			.toHaveAttribute('href', '/pricing');
		await expect.element(page.getByRole('button', { name: 'Export' })).not.toBeInTheDocument();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	// Regression: a Supporter in a friend's world was told that 8K comes with Supporter, and sent to
	// Pricing.
	it('tells a Supporter in another’s world whose plan sets the limit, with no price to see', async () => {
		await shown('image', { allowance: FREE, exporter: 'member', own: SUPPORTER });
		await expect
			.element(page.getByText('The plan of this world’s owner allows images up to 4K.'))
			.toBeVisible();
		expect(page.getByRole('link', { name: 'See pricing' }).elements()).toEqual([]);
		expect(page.getByRole('dialog').element().textContent).not.toContain('Supporter');
		await previewed();
	});

	it('tells a visitor that SVG is for the people in a world, with no price to see', async () => {
		await shown('vector', { allowance: FREE, exporter: 'visitor' });
		await expect
			.element(page.getByText('Only members of this world can export SVG.'))
			.toBeVisible();
		expect(page.getByRole('link', { name: 'See pricing' }).elements()).toEqual([]);
		await expect.element(page.getByRole('button', { name: 'Export' })).not.toBeInTheDocument();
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
