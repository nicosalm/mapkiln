import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../../account/session.svelte';
import PagePart from '../../testing/page-part.svelte';
import { addWorld, removeWorld } from '../../worlds/world-list';
import SiteFrame from './site-frame.svelte';

const PAGE = createRawSnippet(() => ({ render: () => '<p>A page</p>' }));

/** The bar's text as drawn on the first frame, before anything the frame asks for has answered. */
async function firstFrameBar(): Promise<string> {
	const target = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, { target, props: { component: SiteFrame, props: { children: PAGE } } });
	return target.querySelector('header')?.textContent ?? '';
}

// Another file's tests may have left word that this browser holds worlds.
beforeEach(() => localStorage.clear());

describe('the site’s frame', () => {
	// A browser holding no session is a guest's from the first frame (`recall`).
	accountSession.recall(false);

	it('offers Start drawing from the first frame in a browser that holds no world', async () => {
		expect(await firstFrameBar()).toContain('Start drawing');
	});

	it('leaves it out from the first frame in a browser that holds a world', async () => {
		const id = crypto.randomUUID();
		await addWorld({ id, name: 'Held', createdAt: 1, updatedAt: 1 });
		onTestFinished(() => removeWorld(id));
		expect(await firstFrameBar()).not.toContain('Start drawing');
	});

	it('ends a page of the app in the footer only where asked, set in the site’s face', async () => {
		for (const footer of [false, true]) {
			const target = document.body.appendChild(document.createElement('div'));
			onTestFinished(() => {
				target.remove();
			});
			await render(PagePart, {
				target,
				props: { component: SiteFrame, props: { family: 'app', footer, children: PAGE } },
			});
			const foot = target.querySelector('footer');
			expect(foot !== null).toBe(footer);
			if (foot) expect(foot.closest('.font-site')).not.toBeNull();
		}
	});
});
