// The app's own styles: axe judges the picker as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { PHOTO, PHOTO_MESSAGES } from '../../account/photo';
import PagePart from '../../testing/page-part.svelte';
import AvatarPicker from './avatar-picker.svelte';

/** The avatar in use, `size-12`. */
const LARGE_PX = 48;
const ID = '2b468ee5-b70a-403d-b638-8c2b78de5f65';
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
/** A picture as a camera might give one: wider than it is tall. */
const PICTURE_PX = { width: 640, height: 480 };

async function shown(more: Record<string, unknown> = {}) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	const handlers = {
		onshow: vi.fn(),
		onupload: vi.fn(async () => true),
		onremove: vi.fn(),
	};
	await render(PagePart, {
		target,
		props: { component: AvatarPicker, props: { id: ID, photoShown: false, ...handlers, ...more } },
	});
	return handlers;
}

const large = () => document.querySelector<HTMLElement>('[role="img"][aria-label^="Your avatar"]');

/** Chooses a file in the picker's file field, as the browser's file chooser would. */
function choose(file: File) {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('no file field');
	const files = new DataTransfer();
	files.items.add(file);
	input.files = files.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function pictureFile(): Promise<File> {
	const canvas = new OffscreenCanvas(PICTURE_PX.width, PICTURE_PX.height);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('no canvas');
	context.fillStyle = 'teal';
	context.fillRect(0, 0, PICTURE_PX.width, PICTURE_PX.height);
	return new File([await canvas.convertToBlob({ type: 'image/png' })], 'photo.png', {
		type: 'image/png',
	});
}

describe('avatar picker', () => {
	it('shows the identicon large where no photo is uploaded, and offers an upload', async () => {
		await shown();
		await expect
			.element(page.getByRole('img', { name: 'Your avatar, your identicon' }))
			.toBeVisible();
		expect(large()?.querySelector('svg rect')).not.toBeNull();
		expect(large()?.getBoundingClientRect().height).toBe(LARGE_PX);
		await expect.element(page.getByRole('button', { name: 'Upload photo' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Remove photo' }).elements()).toEqual([]);
		expect(page.getByRole('button', { name: /^Use / }).elements()).toEqual([]);
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('shows the photo large while it is shown, and swaps to the identicon and back', async () => {
		const { onshow, onremove } = await shown({ photo: PIXEL, photoShown: true });
		expect(large()?.querySelector('img')?.src).toBe(PIXEL);
		// Regression: the switch was a bare picture with a native title, nothing saying it took a press.
		const use = page.getByRole('button', { name: 'Use identicon', exact: true });
		await expect.element(use).toHaveTextContent('Use identicon');
		await use.click();
		expect(onshow).toHaveBeenLastCalledWith(false);
		await page.getByRole('button', { name: 'Remove photo' }).click();
		expect(onremove).toHaveBeenCalledOnce();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});

	it('offers the photo kept beside the identicon shown in its place', async () => {
		const { onshow } = await shown({ photo: PIXEL, photoShown: false });
		expect(large()?.querySelector('img')).toBeNull();
		(
			page.getByRole('button', { name: 'Use photo', exact: true }).element() as HTMLButtonElement
		).focus();
		await userEvent.keyboard('{Enter}');
		expect(onshow).toHaveBeenLastCalledWith(true);
	});

	it('says a file that is no picture cannot be read', async () => {
		await shown();
		choose(new File(['not a picture'], 'notes.txt', { type: 'text/plain' }));
		await expect.element(page.getByRole('alert')).toHaveTextContent(PHOTO_MESSAGES.invalid);
	});

	it('crops a picture chosen and sends the photo at its one size as WebP, closing once it is kept', async () => {
		const { onupload } = await shown();
		choose(await pictureFile());
		const dialog = page.getByRole('dialog', { name: 'Crop photo' });
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByRole('slider', { name: 'Zoom' })).toBeVisible();
		(dialog.getByRole('application', { name: 'Photo position' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowLeft}');
		await Promise.all(document.getAnimations().map((animation) => animation.finished));
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect.poll(() => onupload.mock.calls.length).toBe(1);
		const [photo] = onupload.mock.calls[0] as unknown as [Blob];
		expect(photo.type).toBe(PHOTO.imageType);
		const drawn = await createImageBitmap(photo);
		expect([drawn.width, drawn.height]).toEqual([PHOTO.sidePx, PHOTO.sidePx]);
		await expect.poll(() => page.getByRole('dialog').elements()).toEqual([]);
	});

	it('keeps the crop open and says why where the photo is refused', async () => {
		const { onupload } = await shown({ error: PHOTO_MESSAGES.photoChanges });
		onupload.mockResolvedValue(false);
		choose(await pictureFile());
		const dialog = page.getByRole('dialog', { name: 'Crop photo' });
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect.poll(() => onupload.mock.calls.length).toBe(1);
		await expect.element(dialog.getByRole('alert')).toHaveTextContent(PHOTO_MESSAGES.photoChanges);
	});
});
