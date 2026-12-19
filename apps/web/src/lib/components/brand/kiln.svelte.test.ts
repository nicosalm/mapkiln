// The app's own styles, so the flame and the brick are drawn as on the site.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { keyboardBefore } from '../../testing/keyboard';
import KilnMark from './kiln-mark.svelte';
import Wordmark from './wordmark.svelte';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const MOVE_PX = 24;
const MOVES = 5;
const MOVE_GAP_MS = 16;
/** Long enough for a still flame to have stirred, had anything moved it. */
const STIR_MS = 150;

/** A mark inside a link or a button that leads home, as the site and the editor hold it. */
async function shown(
	mark: typeof Wordmark | typeof KilnMark = Wordmark,
	{ tag = 'a', bricks = false }: { tag?: 'a' | 'button'; bricks?: boolean } = {},
) {
	const target = document.body.appendChild(document.createElement('main'));
	const control = target.appendChild(document.createElement(tag));
	control.className = 'group/brand inline-block w-60';
	if (control instanceof HTMLAnchorElement) control.href = '#home';
	else control.setAttribute('aria-label', 'Your worlds');
	onTestFinished(() => {
		target.remove();
	});
	await render(mark, { target: control, props: { class: 'block h-auto w-full', bricks } });
	const part = (selector: string) => control.querySelector<SVGPathElement>(selector);
	const flame = part('path.fill-brand-flame');
	if (!flame) throw new Error('the kiln’s flame is not drawn');
	const brick = [...control.querySelectorAll<SVGPathElement>('path[fill="currentColor"]')].at(-1);
	if (!brick) throw new Error('the kiln’s brick is not drawn');
	return { target, control, flame, brick, rest: flame.getAttribute('d') };
}

/** Where the flame's tip is: its highest point. */
function tipOf(d: string | null): { x: number; y: number } {
	const numbers = (d?.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	let tip = { x: 0, y: Number.POSITIVE_INFINITY };
	for (let i = 0; i < numbers.length; i += 2) {
		const y = numbers[i + 1] ?? 0;
		if (y < tip.y) tip = { x: numbers[i] ?? 0, y };
	}
	return tip;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

function point(control: Element, type: string, x: number) {
	const box = control.getBoundingClientRect();
	control.dispatchEvent(
		new PointerEvent(type, {
			pointerId: 1,
			isPrimary: true,
			clientX: box.left + x,
			clientY: box.top + box.height / 2,
		}),
	);
}

/** The pointer comes onto the mark and moves across it, left to right. */
async function sweep(control: Element) {
	point(control, 'pointerenter', 0);
	for (let move = 1; move <= MOVES; move++) {
		await pause(MOVE_GAP_MS);
		point(control, 'pointermove', move * MOVE_PX);
	}
}

describe('the kiln in a brand mark', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('draws only its brick and flame, and lights nothing while pointed at or focused', async () => {
		const { target, control, flame, brick } = await shown(Wordmark, { bricks: true });
		const drawn = () => [...control.querySelectorAll('path')].filter((path) => path !== flame);
		const look = () =>
			drawn().map((path) => [path.getAttribute('fill'), getComputedStyle(path).opacity]);
		const resting = look();
		expect(control.querySelector('radialGradient')).toBeNull();
		expect(drawn().at(-1)).toBe(brick);
		await userEvent.hover(control);
		await pause(STIR_MS);
		expect(look()).toEqual(resting);
		await userEvent.unhover(control);
		await keyboardBefore(target);
		await userEvent.tab();
		expect(document.activeElement).toBe(control);
		expect(look()).toEqual(resting);
	});

	it('bends its flame the way the pointer moves, and stands it up as drawn once the pointer leaves', async () => {
		const { control, flame, rest } = await shown();
		await sweep(control);
		await expect.poll(() => tipOf(flame.getAttribute('d')).x).toBeGreaterThan(tipOf(rest).x);
		point(control, 'pointerleave', MOVES * MOVE_PX);
		await expect.poll(() => flame.getAttribute('d')).toBe(rest);
	});

	it('ducks under a press and stands up again on release', async () => {
		const { control, flame, rest } = await shown();
		point(control, 'pointerdown', 0);
		await expect.poll(() => tipOf(flame.getAttribute('d')).y).toBeGreaterThan(tipOf(rest).y);
		point(control, 'pointerup', 0);
		await expect.poll(() => flame.getAttribute('d')).toBe(rest);
	});

	it('answers the button it stands in as well, as the editor’s Your worlds link holds the kiln', async () => {
		const { control, flame, rest } = await shown(KilnMark, { tag: 'button' });
		await sweep(control);
		await expect.poll(() => tipOf(flame.getAttribute('d')).x).toBeGreaterThan(tipOf(rest).x);
	});

	it('moves nothing where motion is unwanted', async () => {
		const matchMedia = window.matchMedia.bind(window);
		vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
			query === REDUCED_MOTION
				? ({ ...matchMedia(query), matches: true, media: query } as MediaQueryList)
				: matchMedia(query),
		);
		const { control, flame, rest } = await shown();
		await sweep(control);
		point(control, 'pointerdown', 0);
		await pause(STIR_MS);
		expect(flame.getAttribute('d')).toBe(rest);
	});

	it('draws its brick joints only when asked', async () => {
		const plain = await shown();
		const jointed = await shown(Wordmark, { bricks: true });
		expect(jointed.brick.getAttribute('d')).not.toBe(plain.brick.getAttribute('d'));
	});

	it('draws a smaller flame with its joints, as the brand does, which bends all the same', async () => {
		const plain = await shown();
		const jointed = await shown(Wordmark, { bricks: true });
		expect(tipOf(jointed.rest).y).toBeGreaterThan(tipOf(plain.rest).y);
		await sweep(jointed.control);
		await expect
			.poll(() => tipOf(jointed.flame.getAttribute('d')).x)
			.toBeGreaterThan(tipOf(jointed.rest).x);
	});

	it('is named for the product in its link, and passes axe', async () => {
		await shown();
		await expect.element(page.getByRole('link', { name: 'MapKiln' })).toBeVisible();
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
