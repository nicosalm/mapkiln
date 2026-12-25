import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	notePageShown,
	PICTURES_WAIT_MS,
	type Picture,
	readAhead,
	twoWidths,
	withinWait,
} from './read-ahead';

/** Long enough that a picture read ahead is read before the wait runs out, however busy the browser. */
const READ_MS = 10_000;

/**
 * A picture of its own, at an address that names it for good, as the built app's pictures are.
 * The test server asks for its files to be checked again, which the browser may or may not do
 * before an image shows one.
 */
async function picture(widthPx: number): Promise<string> {
	const canvas = new OffscreenCanvas(widthPx, widthPx / 2);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	context.fillRect(0, 0, widthPx, widthPx / 2);
	return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/webp' }));
}

/** Whether an `<img>` with these attributes has its picture the moment it asks for it. */
function readyAtOnce({ src, srcset, sizes }: Picture): boolean {
	const image = document.createElement('img');
	if (sizes) image.sizes = sizes;
	if (srcset) image.srcset = srcset;
	image.src = src;
	return image.complete && image.naturalWidth > 0;
}

/** Whether the promise settles before `ms` have passed. */
const settlesWithin = (promise: Promise<unknown>, ms: number) =>
	Promise.race([
		promise.then(() => true),
		new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
	]);

/** A picture that is never decoded: what a slow line gives. */
const stalled = () =>
	vi.spyOn(HTMLImageElement.prototype, 'decode').mockReturnValue(new Promise(() => {}));

afterEach(() => vi.restoreAllMocks());

describe('pictures read ahead', () => {
	// Runs first: no page is on screen until a test says one is.
	it('keep the first page drawn waiting for nothing', async () => {
		const src = await picture(64);
		stalled();
		expect(await settlesWithin(readAhead([{ src }]), PICTURES_WAIT_MS / 2)).toBe(true);
		expect(await settlesWithin(withinWait(new Promise(() => {})), PICTURES_WAIT_MS / 2)).toBe(true);
	});

	it('are ready the moment a page’s picture asks for them, as the candidate it chooses', async () => {
		notePageShown();
		const [half, full, unread] = await Promise.all([picture(600), picture(1200), picture(64)]);
		const plate = twoWidths([half, full], { halfPx: 600, widthPx: 1200 }, '100vw');
		await readAhead([plate], READ_MS);
		expect(readyAtOnce(plate)).toBe(true);
		expect(readyAtOnce({ src: unread })).toBe(false);
	});

	it('are read once by a load run again', async () => {
		notePageShown();
		const src = await picture(64);
		const decode = vi.spyOn(HTMLImageElement.prototype, 'decode');
		await readAhead([{ src }], READ_MS);
		await readAhead([{ src }], READ_MS);
		expect(decode).toHaveBeenCalledTimes(1);
	});

	it('keep a page waiting no longer than the wait for pictures that are slow', async () => {
		notePageShown();
		const src = await picture(64);
		stalled();
		const waitMs = 30;
		expect(await settlesWithin(readAhead([{ src }], waitMs), waitMs * 10)).toBe(true);
	});
});

describe('what else a page reads', () => {
	const never = new Promise(() => {});

	it('keeps a page waiting until it has come, and no longer than the wait', async () => {
		notePageShown();
		let come = (_: string) => {};
		const read = new Promise<string>((resolve) => {
			come = resolve;
		});
		const waiting = withinWait(read, READ_MS);
		expect(await settlesWithin(waiting, 30)).toBe(false);
		come('read');
		expect(await settlesWithin(waiting, READ_MS)).toBe(true);
		expect(await settlesWithin(withinWait(never, 30), READ_MS)).toBe(true);
	});

	it('lets the page be drawn at once where it fails', async () => {
		notePageShown();
		await expect(
			withinWait(Promise.reject(new Error('refused')), READ_MS),
		).resolves.toBeUndefined();
	});
});
