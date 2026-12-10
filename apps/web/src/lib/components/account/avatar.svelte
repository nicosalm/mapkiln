<!--
	A person's avatar (PLAN D54): their photo, else their initials, with at most one mark at its
	foot (D91), named by a tooltip, or left to the text beside it where its name is written: staff in
	the UI's one blue (`--mark-staff`), a founder in the ember (`--mark-founder`), each a glyph of the
	one icon set (Nico's pick of three looks, 2026-12-03).
-->
<script lang="ts">
	import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
	import FlameIcon from '@lucide/svelte/icons/flame';
	import { initialsOf } from '../../account/initials';
	import { MARK_LABELS, type Mark } from '../../account/marks';
	import * as Tooltip from '../ui/tooltip/index.js';

	let {
		photo,
		name,
		mark,
		size = 'sm',
		tooltip = true,
	}: {
		photo?: string;
		name: string;
		mark?: Mark;
		size?: 'sm' | 'md' | 'lg';
		/** Name the mark in a tooltip; off where the avatar's name is written beside it. */
		tooltip?: boolean;
	} = $props();

	const SIZES = { sm: 'size-8', md: 'size-12', lg: 'size-24' } as const;
	const MARK_SIZES = { sm: 'size-4', md: 'size-5', lg: 'size-8' } as const;
	/** Initials stand at the same share of the circle at every size: 12 px in the 32 px circle. */
	const INITIALS_SIZES = { sm: 'text-xs', md: 'text-lg', lg: 'text-4xl' } as const;
	const BADGE = $derived(`${MARK_SIZES[size]} bg-surface absolute -right-1 -bottom-1 flex items-center justify-center rounded-full p-px`);
	const initials = $derived(initialsOf(name));
</script>

<span class="relative inline-flex shrink-0">
	{#if photo}
		<!-- The circle stands on its ground before the photo has loaded, so nothing shifts when it does. -->
		<img src={photo} alt="" class="{SIZES[size]} bg-surface-sunken rounded-full object-cover" />
	{:else}
		<span class="{SIZES[size]} bg-surface-sunken text-fg border-border-strong flex items-center justify-center rounded-full border {INITIALS_SIZES[size]} font-semibold">{initials}</span>
	{/if}
	{#if mark}
		{#snippet glyph()}
			{#if mark === 'staff'}
				<BadgeCheckIcon class="text-mark-staff size-full" />
			{:else}
				<FlameIcon class="text-mark-founder size-full" />
			{/if}
		{/snippet}
		{#if tooltip}
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<span {...props} class={BADGE} role="img" aria-label={MARK_LABELS[mark]}>{@render glyph()}</span>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content>{MARK_LABELS[mark]}</Tooltip.Content>
			</Tooltip.Root>
		{:else}
			<span class={BADGE} aria-hidden="true">{@render glyph()}</span>
		{/if}
	{/if}
</span>
