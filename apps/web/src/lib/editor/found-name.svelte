<!-- A name in a list of names found: what it names, and the other name it was found by. -->
<script lang="ts">
	import { type Findable, otherNameFound } from './find';

	let { found, typed }: { found: Findable & { noun: string }; /** What it was found by. */ typed: string } = $props();

	const otherName = $derived(otherNameFound(typed, found));
</script>

<span class="flex min-w-0 flex-col">
	<!-- As its row in the outline reads: the name, and what it names beside it. -->
	<span class="flex min-w-0 items-baseline gap-2">
		<span class="truncate font-medium">{found.name}</span>
		<span class="text-fg-muted shrink-0 text-xs">{found.noun}</span>
	</span>
	{#if otherName}<span class="text-fg-muted truncate text-xs">{otherName}</span>{/if}
</span>
