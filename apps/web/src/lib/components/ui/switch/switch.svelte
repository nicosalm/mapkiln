<script lang="ts">
	import { Switch as SwitchPrimitive } from "bits-ui";
	import { cn, type WithoutChildrenOrChild } from "#lib/utils.js";

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		class: className,
		...restProps
	}: WithoutChildrenOrChild<SwitchPrimitive.RootProps> = $props();
</script>

<SwitchPrimitive.Root
	bind:ref
	bind:checked
	data-slot="switch"
	class={cn(
		"data-[state=checked]:bg-primary data-[state=checked]:[--well-shade:var(--fill-shade)] data-[state=unchecked]:bg-fg-muted/75 inset-shadow-groove focus-visible:border-ring focus-visible:ring-ring/50 peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
		className
	)}
	{...restProps}
>
	<SwitchPrimitive.Thumb
		data-slot="switch-thumb"
		class="bg-thumb shadow-thumb pointer-events-none block size-4 rounded-full transition-transform duration-(--duration-fast) data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5"
	/>
</SwitchPrimitive.Root>
