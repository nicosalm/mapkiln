<!-- The world's name in the editor's bar. It opens and shuts the world's own Details (PLAN D164). -->
<script lang="ts">
	import * as Tooltip from '../components/ui/tooltip/index.js';

	let {
		name,
		open,
		ontoggle,
		ref = $bindable(null),
	}: {
		name: string;
		/** Whether the world's Details are open. */
		open: boolean;
		ontoggle: () => void;
		/** The button itself: the keyboard goes back to it when the Details close. */
		ref?: HTMLButtonElement | null;
	} = $props();

	const DETAILS = 'World details';
	const hintId = $props.id();
</script>

<h1 class="flex min-w-0 text-sm font-semibold tracking-tight">
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<button
					{...props}
					bind:this={ref}
					type="button"
					aria-describedby={hintId}
					aria-expanded={open}
					class="hover:bg-muted aria-expanded:bg-muted focus-visible:ring-focus-ring/50 min-w-0 truncate rounded-md px-1.5 py-1 outline-none focus-visible:ring-3"
					onclick={ontoggle}
				>
					{name}
				</button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="bottom">{DETAILS}</Tooltip.Content>
	</Tooltip.Root>
</h1>
<span id={hintId} class="sr-only">{DETAILS}</span>
