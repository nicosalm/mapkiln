// The app's own styles: the identicon colors are tokens.
import '../../routes/layout.css';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { identiconOf } from '../account/identicon';
import { frame } from '../components/landing/test-frame';
import type { RoomConnection } from '../sync/room-connection.svelte';
import type { Editor } from './editor.svelte';
import Pointers from './pointers.svelte';

/** Two accounts whose identicons are drawn in different colors. */
const ALEX = 'f874098c-8ae4-4ab0-b2a0-4ae3ef9a8d50';
const MAYA = '2b1f4c4e-7a8d-4f43-9b51-6c0de3a1b7f2';

const editor = { screenOf: (at: { x: number; y: number }) => at } as unknown as Editor;
const room = {
	others: new Map([
		[1, { user: { id: ALEX, name: 'Alex' }, pointer: { x: 40, y: 40 } }],
		[2, { user: { id: MAYA, name: 'Maya' }, pointer: { x: 200, y: 120 } }],
		[3, { user: { id: ALEX, name: 'Off the map' } }],
	]),
} as unknown as RoomConnection;

/** The color a token resolves to here, as the browser writes colors. */
function resolved(token: string): string {
	const probe = document.createElement('span');
	probe.style.color = `var(${token})`;
	document.body.appendChild(probe);
	const color = getComputedStyle(probe).color;
	probe.remove();
	return color;
}

describe('the others’ pointers', () => {
	it('draw each person in their identicon’s color, and only those over the map', async () => {
		expect(identiconOf(ALEX).color).not.toBe(identiconOf(MAYA).color);
		await render(Pointers, { target: frame(320), props: { editor, room } });
		for (const [id, name] of [
			[ALEX, 'Alex'],
			[MAYA, 'Maya'],
		] as const) {
			const label = page.getByText(name, { exact: true });
			await expect.element(label).toBeInTheDocument();
			const hue = resolved(`--identicon-${identiconOf(id).color}`);
			expect(getComputedStyle(label.element()).borderColor).toBe(hue);
		}
		expect(page.getByText('Off the map').elements()).toHaveLength(0);
	});

	it('close an arrow into a hand while its person holds something', async () => {
		const holding = {
			others: new Map([
				[
					1,
					{
						user: { id: ALEX, name: 'Alex' },
						pointer: { x: 40, y: 40 },
						holding: { id: 'e_host', x: 0, y: 0 },
					},
				],
				[2, { user: { id: MAYA, name: 'Maya' }, pointer: { x: 200, y: 120 } }],
			]),
		} as unknown as RoomConnection;
		await render(Pointers, { target: frame(320), props: { editor, room: holding } });
		const pictureOf = (name: string) =>
			page.getByText(name, { exact: true }).element().parentElement?.querySelector('svg');
		await expect.poll(() => pictureOf('Alex')?.classList.contains('lucide-hand-grab')).toBe(true);
		expect(pictureOf('Maya')?.classList.contains('lucide-mouse-pointer-2')).toBe(true);
	});
});
