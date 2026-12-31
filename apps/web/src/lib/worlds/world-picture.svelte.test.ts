// The app's own styles: axe judges the words as they are drawn.
import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../components/landing/test-frame';
import { mapPicture, seaPicture } from '../testing/pictures';
import WorldPicture from './world-picture.svelte';

const CARD_WIDTH_PX = 320;
const shown = (preview?: string) =>
	render(WorldPicture, { target: frame(CARD_WIDTH_PX), props: { preview } });
const place = () => {
	const drawn = document.querySelector<HTMLElement>('[data-slot="world-preview"]');
	if (!drawn) throw new Error('no picture place drawn');
	return drawn;
};
const picture = () => place().querySelector('img');
const words = () => place().querySelector('[data-slot="world-preview-empty"]')?.textContent?.trim();

describe('a world’s picture on its card', () => {
	it('shows the world’s map, kept out of sight until it has loaded and been looked at', async () => {
		await shown(mapPicture());
		expect(picture()?.classList.contains('invisible')).toBe(true);
		await expect.poll(() => picture()?.classList.contains('invisible')).toBe(false);
		expect(words()).toBeUndefined();
		expect(picture()?.alt).toBe('');
	});

	// A world with no land is drawn as its sea alone: the card showed a flat block of one color.
	it('says the world is blank where the picture is one flat color', async () => {
		await shown(seaPicture());
		await expect.poll(words).toBe('Blank world');
		expect(picture()).toBeNull();
	});

	// Regression: Safari draws nothing from a picture it has loaded and not yet decoded, and every
	// world in the gallery was called blank there.
	it('shows a picture nothing can be read from, and never calls its world blank', async () => {
		const drawn = vi
			.spyOn(OffscreenCanvasRenderingContext2D.prototype, 'drawImage')
			.mockImplementation(() => undefined);
		onTestFinished(() => drawn.mockRestore());
		await shown(mapPicture());
		await expect.poll(() => picture()?.classList.contains('invisible')).toBe(false);
		expect(drawn).toHaveBeenCalled();
		expect(words()).toBeUndefined();
	});

	it('looks at a picture only once it is decoded', async () => {
		const order: string[] = [];
		const decode = HTMLImageElement.prototype.decode;
		const decoded = vi
			.spyOn(HTMLImageElement.prototype, 'decode')
			.mockImplementation(async function (this: HTMLImageElement) {
				await decode.call(this);
				order.push('decoded');
			});
		const draw = OffscreenCanvasRenderingContext2D.prototype.drawImage;
		const drawn = vi
			.spyOn(OffscreenCanvasRenderingContext2D.prototype, 'drawImage')
			.mockImplementation(function (this: OffscreenCanvasRenderingContext2D, ...given: unknown[]) {
				order.push('read');
				return (draw as (...all: unknown[]) => void).apply(this, given);
			});
		onTestFinished(() => {
			decoded.mockRestore();
			drawn.mockRestore();
		});
		await shown(mapPicture());
		await expect.poll(() => picture()?.classList.contains('invisible')).toBe(false);
		expect(order).toEqual(['decoded', 'read']);
	});

	it('says there is no preview where the world has none, or where it does not load', async () => {
		await shown();
		expect(words()).toBe('No preview');
		document.body.replaceChildren();
		await shown('data:image/png;base64,AAAA');
		await expect.poll(words).toBe('No preview');
		expect(picture()).toBeNull();
	});

	it('keeps its place whatever it shows, and looks at a new picture afresh', async () => {
		const screen = await shown(seaPicture());
		await expect.poll(words).toBe('Blank world');
		const { width, height } = place().getBoundingClientRect();
		expect(width / height).toBeCloseTo(2, 1);
		await screen.rerender({ preview: mapPicture() });
		await expect.poll(() => picture()?.classList.contains('invisible')).toBe(false);
		expect(words()).toBeUndefined();
		expect(place().getBoundingClientRect().height).toBe(height);
	});

	it.each(['light', DARK_CLASS])('passes axe for a blank world, in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await shown(seaPicture());
		await expect.poll(words).toBe('Blank world');
		await expect.element(page.getByText('Blank world')).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
