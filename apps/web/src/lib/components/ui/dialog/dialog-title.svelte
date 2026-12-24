<script lang="ts">
	import { Dialog as DialogPrimitive } from "bits-ui";
	import { cn } from "#lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		bar = true,
		...restProps
	}: DialogPrimitive.TitleProps & {
		/** Whether it is set in the dialog's own bar, over a rule; not where a caller draws the bar itself. */
		bar?: boolean;
	} = $props();
</script>

<DialogPrimitive.Title
	bind:ref
	data-slot="dialog-title"
	class={cn("text-sm font-semibold", bar && "-mx-4 -mt-4 flex min-h-10 items-center border-b py-2 pr-12 pl-4", className)}
	{...restProps}
/>
