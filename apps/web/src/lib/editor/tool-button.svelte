<script lang="ts">
	import type { Component } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import KeyCue from './key-cue.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { keyCue } from './shortcuts';

	let {
		label,
		icon: Icon,
		binding,
		disabledReason,
		onclick,
		side = 'right',
		pressed,
		size = 'icon',
	}: {
		label: string;
		icon: Component;
		binding?: string;
		/** When set, the button is disabled and the tooltip explains why. */
		disabledReason?: string;
		onclick: () => void;
		side?: 'right' | 'top' | 'left' | 'bottom';
		/** For toggles: whether the setting is on (shown highlighted, announced as pressed). */
		pressed?: boolean;
		/** The larger size leaves the corner free for a key cue: every button of a bar that shows cues takes it. */
		size?: 'icon' | 'icon-lg';
	} = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<!-- The wrapper keeps the tooltip reachable when the button itself is disabled. -->
			<span {...props} class="inline-flex">
				<Button
					variant="ghost"
					{size}
					aria-label={label}
					aria-pressed={pressed}
					aria-keyshortcuts={binding ? keyCue(binding) : undefined}
					class={['relative', pressed && 'bg-surface-hover']}
					disabled={Boolean(disabledReason)}
					{onclick}
				>
					<Icon />
					{#if binding}<KeyCue {binding} />{/if}
				</Button>
			</span>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content {side} class="flex items-center gap-2">
		{#if disabledReason}
			{disabledReason}
		{:else}
			{label}
			{#if binding}<ShortcutHint {binding} />{/if}
		{/if}
	</Tooltip.Content>
</Tooltip.Root>
