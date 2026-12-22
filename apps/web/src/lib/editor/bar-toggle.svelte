<!--
	A button of the editor's bar that opens a panel on the right, pressed while that panel is open.
	It says its name itself where the bar has room, or a shorter word its icon completes (World,
	beside the settings' sliders). Where the bar is narrow it keeps its icon, and its tooltip names
	it there alone. It is always named in full to assistive technology, in words that begin with
	what it reads.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { Toggle } from '../components/ui/toggle/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';

	let {
		label,
		short = label,
		icon: Icon,
		pressed,
		onchange,
		ref = $bindable(null),
	}: {
		label: string;
		/** What the button reads, where that is less than its whole name. */
		short?: string;
		icon: Component;
		pressed: boolean;
		onchange: (open: boolean) => void;
		/** The button itself: the keyboard goes back to it when its panel closes. */
		ref?: HTMLButtonElement | null;
	} = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Toggle {...props} bind:ref aria-label={label} bind:pressed={() => pressed, onchange}>
				<Icon />
				<span class="max-xl:hidden">{short}</span>
			</Toggle>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom" class="xl:hidden">{label}</Tooltip.Content>
</Tooltip.Root>
