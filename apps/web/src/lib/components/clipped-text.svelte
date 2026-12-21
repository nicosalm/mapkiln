<!--
	A text its box may cut short, such as a long name on a card. When it is cut off, its whole
	text appears beside the pointer and follows it, or at the text's corner when the keyboard
	comes to it. When the text fits, nothing appears. The caller draws the element and attaches
	`reveal` to it. The element's own text is its accessible name, so the reveal is hidden from
	screen readers.
-->
<script lang="ts">
	import { Portal } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { REVEAL } from '../styles/surfaces.js';

	let {
		text,
		always = false,
		cut,
		element,
		body,
	}: {
		/** The whole text, as the reveal shows it. */
		text: string;
		/** Shown whenever it is pointed at, cut off or not: a preview of what a link leads to. */
		always?: boolean;
		/**
		 * Whether part of the text is out of sight in a way its own box does not show: a part of it
		 * cut in a box of its own, or something laid over it, as a row's actions are.
		 */
		cut?: (target: HTMLElement) => boolean;
		/** The element that holds the text, drawn by the caller. */
		element: Snippet<[{ reveal: Attachment<HTMLElement> }]>;
		/** What the reveal shows in place of the text alone, as a mention's preview of its thing. */
		body?: Snippet;
	} = $props();

	const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
	/** Marks an element that shows its text whole when cut: a control may hold more than one. */
	const REVEALS = 'data-reveals';
	/** How far from the pointer the reveal stands, right of it and above it. */
	const POINTER_GAP_PX = { x: 14, y: 4 };
	/** The least room kept between the reveal and the window's edges. */
	const EDGE_PX = 8;

	let at = $state<{ x: number; y: number } | undefined>(undefined);
	let box = $state<HTMLElement | undefined>(undefined);

	/** Of a line's height, how much more must be hidden below the box before a line counts as cut. */
	const HIDDEN_LINE_SHARE = 0.5;

	/**
	 * Whether the text is cut off: wider than its box, or with a line hidden below it. A letter that
	 * hangs below its line, as p does, overflows the box by a pixel or two, and is not a cut.
	 */
	const isClipped = (target: HTMLElement) => {
		if (target.scrollWidth > target.clientWidth || cut?.(target)) return true;
		const lineHeightPx = Number.parseFloat(getComputedStyle(target).lineHeight);
		return target.scrollHeight - target.clientHeight > lineHeightPx * HIDDEN_LINE_SHARE;
	};

	/** Where the reveal goes for a point, kept inside the window. */
	const placed = $derived.by(() => {
		if (!at) return undefined;
		const width = box?.offsetWidth ?? 0;
		const height = box?.offsetHeight ?? 0;
		let left = at.x + POINTER_GAP_PX.x;
		let top = at.y - height - POINTER_GAP_PX.y;
		if (left + width > window.innerWidth - EDGE_PX) left = at.x - width - POINTER_GAP_PX.x;
		if (top < EDGE_PX) top = at.y + POINTER_GAP_PX.x + POINTER_GAP_PX.y;
		return `translate(${Math.round(Math.max(EDGE_PX, left))}px, ${Math.round(top)}px)`;
	});

	const reveal: Attachment<HTMLElement> = (target) => {
		const hide = () => {
			at = undefined;
		};
		// A control taken away with the keyboard on it loses its focus as Svelte takes it down, when
		// no state may be set: the reveal goes just after, and only where it shows.
		const letGo = () => {
			if (at !== undefined) queueMicrotask(hide);
		};
		const follow = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
			at = always || isClipped(target) ? { x: event.clientX, y: event.clientY } : undefined;
		};
		const focus = () => {
			if (target.matches(':hover') || !(always || isClipped(target))) return;
			// A control holding more than one such text shows the first that is cut, not all at once.
			const first = [...focusable.querySelectorAll<HTMLElement>(`[${REVEALS}]`)].find((each) => always || isClipped(each));
			if (focusable !== target && first !== target) return;
			const corner = target.getBoundingClientRect();
			at = { x: corner.right, y: corner.bottom + corner.height };
		};
		// The keyboard comes to the control that holds the text, where the text itself takes no focus.
		const focusable = target.closest<HTMLElement>(FOCUSABLE) ?? target;
		target.setAttribute(REVEALS, '');
		target.addEventListener('pointermove', follow);
		target.addEventListener('pointerleave', hide);
		target.addEventListener('pointerdown', hide);
		focusable.addEventListener('focus', focus);
		focusable.addEventListener('blur', letGo);
		return () => {
			target.removeEventListener('pointermove', follow);
			target.removeEventListener('pointerleave', hide);
			target.removeEventListener('pointerdown', hide);
			focusable.removeEventListener('focus', focus);
			focusable.removeEventListener('blur', letGo);
		};
	};

	// Only while it shows: Escape puts it away, and scrolling anything, a panel too, hides it.
	$effect(() => {
		if (!at) return;
		const hide = () => {
			at = undefined;
		};
		const dismiss = (event: KeyboardEvent) => {
			if (event.key === 'Escape') hide();
		};
		window.addEventListener('keydown', dismiss);
		window.addEventListener('scroll', hide, { capture: true, passive: true });
		return () => {
			window.removeEventListener('keydown', dismiss);
			window.removeEventListener('scroll', hide, { capture: true });
		};
	});
</script>

<!-- Nothing stands between the element and what follows it: a space would show beside inline text. -->
{@render element({ reveal })}{#if at}
	<Portal>
		<div
			bind:this={box}
			aria-hidden="true"
			data-slot="reveal"
			class="{REVEAL} pointer-events-none fixed top-0 left-0 z-50 w-max max-w-xs [overflow-wrap:anywhere]"
			style:transform={placed}
		>
			{#if body}{@render body()}{:else}{text}{/if}
		</div>
	</Portal>
{/if}
