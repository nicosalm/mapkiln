<script lang="ts">
	import type { Component } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import ShortcutHint from './shortcut-hint.svelte';

	let {
		label,
		icon: Icon,
		binding,
		disabledReason,
		onclick,
		side = 'right',
		pressed,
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
	} = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<!-- The wrapper keeps the tooltip reachable when the button itself is disabled. -->
			<span {...props} class="inline-flex">
				<Button
					variant="ghost"
					size="icon"
					aria-label={label}
					aria-pressed={pressed}
					class={pressed ? 'bg-surface-hover' : undefined}
					disabled={Boolean(disabledReason)}
					{onclick}
				>
					<Icon />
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
