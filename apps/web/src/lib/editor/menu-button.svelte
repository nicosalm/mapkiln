<!--
	A button in a bar or a panel's header that opens a menu. Its tooltip names it and keeps out of
	the menu's way while that is open. A `labelled` button says its name itself where the bar has
	room, and its tooltip says it only where it does not.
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
		labelled = false,
		quiet = false,
		onopen,
		children,
	}: {
		label: string;
		icon: Component;
		labelled?: boolean;
		/**
		 * Whether the tooltip stays shut, as while a dialog the menu opened is open: the keyboard
		 * comes back to the button as the menu closes, and a tooltip opened by that would take the
		 * dialog's hold of the keyboard from it.
		 */
		quiet?: boolean;
		onopen?: () => void;
		children: Snippet;
	} = $props();

	let open = $state(false);
	let tipOpen = $state(false);
</script>

<DropdownMenu.Root
	bind:open
	onOpenChange={(opened) => {
		if (!opened) return;
		tipOpen = false;
		onopen?.();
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
							size={labelled ? 'default' : 'icon'}
							aria-label={label}
							class={labelled ? 'max-xl:size-8 max-xl:px-0' : undefined}
						>
							<Icon />
							{#if labelled}<span class="max-xl:hidden">{label}</span>{/if}
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="bottom" class={labelled ? 'xl:hidden' : undefined}>{label}</Tooltip.Content>
	</Tooltip.Root>
	<DropdownMenu.Content align="end" class={MENU_WIDTH}>
		{@render children()}
	</DropdownMenu.Content>
</DropdownMenu.Root>
