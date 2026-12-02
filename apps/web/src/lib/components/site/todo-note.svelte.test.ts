// The app's own styles: axe judges the note's contrast as it is drawn.
import '../../../routes/layout.css';
import axe from 'axe-core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { DARK_CLASS, frame } from '../landing/test-frame';
import TodoNote from './todo-note.svelte';

const text = (words: string) => createRawSnippet(() => ({ render: () => `<span>${words}</span>` }));

describe('todo note', () => {
	it('stands as a block, or in place of a picture at its shape', async () => {
		await render(TodoNote, {
			target: frame(400),
			props: { children: text('Write this.'), aspect: '2 / 1' },
		});
		const note = page
			.getByText('Write this.')
			.element()
			.closest('[data-slot="todo"]') as HTMLElement;
		expect(note.tagName).toBe('P');
		const box = note.getBoundingClientRect();
		expect(box.width / box.height).toBeCloseTo(2, 1);
	});

	it('runs on in a sentence when inline', async () => {
		await render(TodoNote, {
			target: frame(),
			props: { children: text('the address'), inline: true },
		});
		expect(page.getByText('the address').element().closest('[data-slot="todo"]')?.tagName).toBe(
			'SPAN',
		);
	});

	it.each(['light', DARK_CLASS])('passes axe in the %s theme', async (theme) => {
		document.documentElement.classList.toggle(DARK_CLASS, theme === DARK_CLASS);
		await render(TodoNote, { target: frame(), props: { children: text('Write this.') } });
		expect((await axe.run(document.body)).violations).toEqual([]);
	});
});
