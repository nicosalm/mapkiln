import '../../../routes/layout.css';
import { describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PagePart from '../../testing/page-part.svelte';
import Avatar from './avatar.svelte';

async function shown(props: { mark?: 'staff'; overlapping?: boolean }) {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: { component: Avatar, props: { id: 'nico', tooltip: false, ...props } },
	});
	const picture = target.querySelector('svg[viewBox]');
	const mark = target.querySelector('[aria-hidden="true"]:has(.lucide-flame)');
	if (!picture) throw new Error('no avatar shown');
	return {
		notched: getComputedStyle(picture).maskImage !== 'none',
		ground: mark ? getComputedStyle(mark).backgroundColor : undefined,
	};
}

const CLEAR = 'rgba(0, 0, 0, 0)';

describe('an avatar', () => {
	// Regression: the staff flame stood on a disc of the page's color, a black circle on a card or a
	// menu by night.
	it('shows whatever it stands on behind its mark', async () => {
		expect(await shown({ mark: 'staff' })).toEqual({ notched: true, ground: CLEAR });
	});

	it('hides the avatar under it behind its mark, where two overlap', async () => {
		const { notched, ground } = await shown({ mark: 'staff', overlapping: true });
		expect(notched).toBe(false);
		expect(ground).not.toBe(CLEAR);
	});

	it('is whole without a mark', async () => {
		expect(await shown({})).toEqual({ notched: false, ground: undefined });
	});
});
