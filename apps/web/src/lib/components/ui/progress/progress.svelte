<script lang="ts">
	import { Progress as ProgressPrimitive } from "bits-ui";
	import { cn, type WithoutChildrenOrChild } from "#lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		max = 100,
		value,
		"data-slot": dataSlot = "progress",
		...restProps
	}: WithoutChildrenOrChild<ProgressPrimitive.RootProps> = $props();

	const PERCENT = 100;
</script>

<ProgressPrimitive.Root
	bind:ref
	data-slot={dataSlot}
	class={cn("bg-well inset-shadow-groove relative h-1.5 w-full overflow-hidden rounded-full", className)}
	{value}
	{max}
	{...restProps}
>
	{#if value === null || value === undefined}
		<!-- With no amount to show, a part of the bar runs along it; where motion is unwanted, the whole bar stands, dimmed. -->
		<div
			data-slot="progress-indicator"
			class="bg-primary animate-progress h-full w-1/3 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50"
		></div>
	{:else}
		<div
			data-slot="progress-indicator"
			class="bg-primary h-full w-full flex-1 transition-transform duration-(--duration-base)"
			style:transform="translateX(-{PERCENT - (PERCENT * value) / (max ?? 1)}%)"
		></div>
	{/if}
</ProgressPrimitive.Root>
