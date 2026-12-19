<script lang="ts">
	import type { HTMLAttributes } from "svelte/elements";
	import { cn, type WithElementRef } from "#lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<kbd
	bind:this={ref}
	data-slot="kbd"
	class={cn(
		"border-border-strong bg-tile text-muted-foreground shadow-key in-data-[slot=tooltip-content]:border-background/40 in-data-[slot=tooltip-content]:shadow-key-inverse in-data-[slot=tooltip-content]:bg-transparent in-data-[slot=tooltip-content]:text-background h-5 w-fit min-w-5 gap-1 rounded-md border px-1 font-sans text-xs font-medium [&_svg:not([class*='size-'])]:size-3 pointer-events-none inline-flex items-center justify-center select-none",
		className
	)}
	{...restProps}
>
	{@render children?.()}
</kbd>
