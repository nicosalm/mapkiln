<script lang="ts">
	import type { Component } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { HELD, UNAVAILABLE } from '#lib/styles/surfaces.js';
	import KeyCue from './key-cue.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { keyCue } from './shortcuts';

	let {
		label,
		icon: Icon,
		binding,
		cue = true,
		disabledReason,
		hint,
		onclick,
		side = 'right',
		pressed,
		size = 'icon',
		ref = $bindable(null),
	}: {
		label: string;
		icon: Component;
		binding?: string;
		/** Whether its key is shown in its corner too, and not in its tooltip alone. */
		cue?: boolean;
		/** When set, the button cannot be pressed and the tooltip explains why. */
		disabledReason?: string;
		/** What it does, under its name in the tooltip, where the name does not say. */
		hint?: string;
		onclick: () => void;
		side?: 'right' | 'top' | 'left' | 'bottom';
		/** For toggles: whether the setting is on (shown highlighted, announced as pressed). */
		pressed?: boolean;
		/** The larger size leaves the corner free for a key cue: every button of a bar that shows cues takes it. */
		size?: 'icon' | 'icon-lg';
		/** The button element, for a caller that returns focus to it. */
		ref?: HTMLElement | null;
	} = $props();

	/** The line under its name: why it cannot be pressed, or else what it does. */
	const said = $derived(disabledReason ?? hint);
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				bind:ref
				variant="ghost"
				{size}
				aria-label={label}
				aria-pressed={pressed}
				aria-keyshortcuts={binding ? keyCue(binding) : undefined}
				aria-disabled={disabledReason ? 'true' : undefined}
				class={['relative', UNAVAILABLE, HELD]}
				onclick={() => {
					if (!disabledReason) onclick();
				}}
			>
				<Icon />
				{#if binding && cue}<KeyCue {binding} />{/if}
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<!-- The control's name and key, as every tooltip leads with; a disabled one says why below, and one whose name does not say it, what it does. -->
	<Tooltip.Content {side} class={said ? 'max-w-56 flex-col items-start gap-1 has-data-[slot=kbd]:pr-3' : 'flex items-center gap-2'}>
		{#if said}
			<div class="flex items-center gap-2 font-medium">
				{label}
				{#if binding}<ShortcutHint {binding} />{/if}
			</div>
			<p class="opacity-80">{said}</p>
		{:else}
			{label}
			{#if binding}<ShortcutHint {binding} />{/if}
		{/if}
	</Tooltip.Content>
</Tooltip.Root>
