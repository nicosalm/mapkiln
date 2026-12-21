<!--
	A person's avatar (PLAN D54): the photo they chose, else their identicon, with at most one mark at its
	foot (D91), named by a tooltip, or left to the text beside it where its name is written: staff as
	the kiln's flame in the ember (`--mark-staff`), a glyph of the one icon set (2026-12-18).
-->
<script lang="ts">
	import FlameIcon from '@lucide/svelte/icons/flame';
	import { IDENTICON_CELLS, IDENTICON_MARGIN, identiconOf } from '../../account/identicon';
	import { MARK_LABELS, type Mark } from '../../account/marks';
	import * as Tooltip from '../ui/tooltip/index.js';

	let {
		id,
		photo,
		mark,
		size = 'sm',
		tooltip = true,
		pointerOnly = false,
	}: {
		/** The account's id, which its identicon is drawn from. */
		id: string;
		photo?: string;
		mark?: Mark;
		size?: 'sm' | 'md' | 'lg';
		/** Name the mark in a tooltip; off where the avatar's name is written beside it. */
		tooltip?: boolean;
		/**
		 * The tooltip opens to the pointer alone, for an avatar inside a menu, where only its items
		 * take focus; the mark's name is then the caller's to give screen readers.
		 */
		pointerOnly?: boolean;
	} = $props();

	const SIZES = { sm: 'size-8', md: 'size-12', lg: 'size-24' } as const;
	const MARK_SIZES = { sm: 'size-4', md: 'size-5', lg: 'size-8' } as const;
	/** The identicon's square, its grid with the ground around it, in cells. */
	const SPAN = IDENTICON_CELLS + 2 * IDENTICON_MARGIN;
	const BADGE = $derived(`${MARK_SIZES[size]} bg-surface absolute -right-1 -bottom-1 flex items-center justify-center rounded-full p-px`);
	const identicon = $derived(identiconOf(id));
	const hue = $derived(`var(--identicon-${identicon.color})`);
</script>

<span class="relative inline-flex shrink-0">
	{#if photo}
		<!-- The circle stands on its ground before the photo has loaded, so nothing shifts when it does. -->
		<img src={photo} alt="" class="{SIZES[size]} bg-surface-sunken rounded-full object-cover" />
	{:else}
		<svg
			class="{SIZES[size]} rounded-full"
			viewBox="0 0 {SPAN} {SPAN}"
			shape-rendering="crispEdges"
			aria-hidden="true"
			style:background-color="color-mix(in oklch, {hue} var(--identicon-ground), var(--surface))"
		>
			{#each identicon.cells as [column, row] (`${column},${row}`)}
				<rect x={column + IDENTICON_MARGIN} y={row + IDENTICON_MARGIN} width="1" height="1" fill={hue} />
			{/each}
		</svg>
	{/if}
	{#if mark}
		{#snippet glyph()}
			<!-- A menu item's focus recolors every element it holds, the icon's path among them, so the
			stroke is set as a color the path inherits, not as the currentColor it would resolve itself. -->
			<FlameIcon class="stroke-mark-staff size-full" />
		{/snippet}
		{#if tooltip}
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						{#if pointerOnly}
							<span {...props} class={BADGE} tabindex="-1" aria-hidden="true">{@render glyph()}</span>
						{:else}
							<span {...props} class={BADGE} role="img" aria-label={MARK_LABELS[mark]}>{@render glyph()}</span>
						{/if}
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{MARK_LABELS[mark]}</Tooltip.Content>
			</Tooltip.Root>
		{:else}
			<span class={BADGE} aria-hidden="true">{@render glyph()}</span>
		{/if}
	{/if}
</span>
