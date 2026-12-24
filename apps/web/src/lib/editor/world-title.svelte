<!--
	The world's name in the editor's bar. For whoever may change the world it opens the world's details,
	where its name is, selected to be typed over, with its subtitle and its description.
-->
<script lang="ts">
	import * as Tooltip from '../components/ui/tooltip/index.js';

	let {
		name,
		onopen,
	}: {
		name: string;
		/** Opens the world's details; absent where the person may not change them. */
		onopen?: () => void;
	} = $props();

	const HEADING = 'min-w-0 text-sm font-semibold tracking-tight';
	const DETAILS = 'World details';
	const hintId = $props.id();
</script>

{#if onopen}
	<h1 class="{HEADING} flex">
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<button
						{...props}
						type="button"
						aria-describedby={hintId}
						aria-haspopup="dialog"
						class="hover:bg-muted focus-visible:ring-focus-ring/50 min-w-0 truncate rounded-md px-1.5 py-1 outline-none focus-visible:ring-3"
						onclick={onopen}
					>
						{name}
					</button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">{DETAILS}</Tooltip.Content>
		</Tooltip.Root>
	</h1>
	<span id={hintId} class="sr-only">{DETAILS}</span>
{:else}
	<h1 class="{HEADING} truncate px-1.5">{name}</h1>
{/if}
