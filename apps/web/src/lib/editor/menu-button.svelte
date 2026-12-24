<!--
	A button in a bar or a panel's header that opens a menu. Its tooltip names it and keeps out of
	the menu's way while that is open.
-->
<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { MENU_WIDTH } from '../styles/surfaces.js';
	import KeyCue from './key-cue.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { keyCue } from './shortcuts';

	let {
		label,
		icon: Icon,
		face,
		quiet = false,
		side = 'bottom',
		binding,
		open = $bindable(false),
		children,
	}: {
		label: string;
		icon?: Component;
		/** What the button shows where that is no icon: the color a thing has. */
		face?: Snippet;
		/**
		 * Whether the tooltip stays shut, as while a dialog the menu opened is open: the keyboard
		 * comes back to the button as the menu closes, and a tooltip opened by that would take the
		 * dialog's hold of the keyboard from it.
		 */
		quiet?: boolean;
		/** Where its tooltip and its menu open. */
		side?: 'top' | 'bottom';
		/** The key that opens it too. */
		binding?: string;
		open?: boolean;
		children: Snippet;
	} = $props();

	let tipOpen = $state(false);
</script>

<DropdownMenu.Root
	bind:open
	onOpenChange={(opened) => {
		if (opened) tipOpen = false;
	}}
>
	<Tooltip.Root bind:open={tipOpen} disabled={open || quiet}>
		<Tooltip.Trigger>
			{#snippet child({ props: tooltipProps })}
				<DropdownMenu.Trigger {...tooltipProps}>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon" class="relative" aria-label={label} aria-keyshortcuts={binding ? keyCue(binding) : undefined}>
							{#if Icon}<Icon />{:else}{@render face?.()}{/if}
							{#if binding}<KeyCue {binding} />{/if}
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content {side} class="flex items-center gap-2">{label}{#if binding}<ShortcutHint {binding} />{/if}</Tooltip.Content>
	</Tooltip.Root>
	<DropdownMenu.Content align={side === 'top' ? 'start' : 'end'} {side} class={MENU_WIDTH}>
		{@render children()}
	</DropdownMenu.Content>
</DropdownMenu.Root>
