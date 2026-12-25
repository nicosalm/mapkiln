<!--
	A list that draws only the rows near the part of it that shows, for lists that can be thousands
	of rows long. All rows have the same height, and the list keeps the height of all of them, so
	the scroll bar behaves as if every row were drawn. The row that holds the keyboard's focus is
	drawn wherever it is, and so is the row to `keep`, such as the selected one, so that either can
	be scrolled to. A screen reader is told each row's place in the whole list.
-->
<script lang="ts" generics="Item">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { on } from 'svelte/events';
	import { rowsNear } from './row-window';

	let {
		items,
		keyOf,
		rowRem,
		scroller,
		keep,
		class: className,
		item: content,
	}: {
		items: readonly Item[];
		keyOf: (item: Item) => string;
		/** The height of a row. */
		rowRem: number;
		/** The element the list scrolls in. All its content is in one element, so that a change of its height is seen. */
		scroller: HTMLElement | undefined;
		/** The key of a row to draw even when it is out of view. */
		keep?: string;
		class?: ClassValue;
		/** What is in an item's row. */
		item: Snippet<[Item]>;
	} = $props();

	let list = $state<HTMLElement>();
	let from = $state(0);
	let to = $state(0);
	/** The key of the row the keyboard's focus is in. */
	let focused = $state<string>();

	function look(): void {
		if (!list || !scroller) return;
		({ from, to } = rowsNear(list.getBoundingClientRect(), scroller.getBoundingClientRect(), items.length));
	}

	// Looks again when the list gets longer or shorter.
	$effect(look);

	$effect(() => {
		if (!scroller) return;
		// Content above the list moves it when it changes height.
		const sizes = new ResizeObserver(look);
		sizes.observe(scroller);
		if (scroller.firstElementChild) sizes.observe(scroller.firstElementChild);
		const stop = on(scroller, 'scroll', look, { passive: true });
		return () => {
			sizes.disconnect();
			stop();
		};
	});

	/** The rows to draw, in the order of the list, which is the order the Tab key goes through them. */
	const drawn = $derived.by(() => {
		const rows = items.slice(from, to).map((item, k) => ({ item, index: from + k }));
		for (const key of new Set([keep, focused])) {
			const index = key === undefined ? -1 : items.findIndex((item) => keyOf(item) === key);
			const item = items[index];
			if (item !== undefined && (index < from || index >= to)) rows.push({ item, index });
		}
		return rows.sort((a, b) => a.index - b.index);
	});

	function onFocusIn({ target }: FocusEvent): void {
		focused = (target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row;
	}

	function onFocusOut(): void {
		// The window losing its focus leaves the page's own where it is.
		if (!list?.contains(document.activeElement)) focused = undefined;
	}
</script>

<ul
	bind:this={list}
	class={['relative', className]}
	style:height="{items.length * rowRem}rem"
	onfocusin={onFocusIn}
	onfocusout={onFocusOut}
>
	{#each drawn as { item, index } (keyOf(item))}
		<li
			class="absolute inset-x-0"
			style:top="{index * rowRem}rem"
			style:height="{rowRem}rem"
			data-row={keyOf(item)}
			aria-setsize={items.length}
			aria-posinset={index + 1}
		>
			{@render content(item)}
		</li>
	{/each}
</ul>
