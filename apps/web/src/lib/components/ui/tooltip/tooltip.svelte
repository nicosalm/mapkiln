<script lang="ts" generics="T = never">
	import { Tooltip as TooltipPrimitive } from "bits-ui";
	import { setTapOpener } from "./tap.js";

	let { open = $bindable(false), ...restProps }: TooltipPrimitive.RootProps<T> = $props();

	setTapOpener({
		isOpen: () => open,
		open: () => {
			open = true;
		},
	});
</script>

<TooltipPrimitive.Root bind:open {...restProps} />
