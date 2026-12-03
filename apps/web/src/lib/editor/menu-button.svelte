<!--
	An icon button in the top bar that opens a menu. Its tooltip names it and keeps out of the
	menu's way while that is open.
-->
<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { MENU_WIDTH } from '../styles/surfaces.js';

	let {
		label,
		icon: Icon,
		marked = false,
		quiet = false,
		children,
	}: {
		label: string;
		icon: Component;
		/** Whether something the menu turns on is on: the button shows it. */
		marked?: boolean;
		/**
		 * Whether the tooltip stays shut, as while a dialog the menu opened is open: the keyboard
		 * comes back to the button as the menu closes, and a tooltip opened by that would take the
		 * dialog's hold of the keyboard from it.
		 */
		quiet?: boolean;
		children: Snippet;
	} = $props();

	let open = $state(false);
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
						<Button
							{...props}
							variant="ghost"
							size="icon"
							aria-label={label}
							class={marked ? 'bg-muted' : undefined}
						>
							<Icon />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="bottom">{label}</Tooltip.Content>
	</Tooltip.Root>
	<DropdownMenu.Content align="end" class={MENU_WIDTH}>
		{@render children()}
	</DropdownMenu.Content>
</DropdownMenu.Root>
