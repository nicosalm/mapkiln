<script lang="ts" generics="T = never">
	import { Tooltip as TooltipPrimitive } from "bits-ui";
	import { getTapOpener } from "./tap.js";

	let {
		ref = $bindable(null),
		explains = false,
		...restProps
	}: TooltipPrimitive.TriggerProps<T> & {
		/** Whether the trigger does nothing but explain itself, so a tap opens its tooltip. */
		explains?: boolean;
	} = $props();

	const tooltip = getTapOpener();

	// Listened for on the element itself: a button with a click handler of its own replaces one
	// passed down in its props.
	$effect(() => {
		const trigger = ref;
		if (!trigger || !tooltip) return;
		/** Whether the press under way is a finger's, on a tooltip that was closed. */
		let opens = false;
		const press = (event: PointerEvent) => {
			opens = event.pointerType === "touch" && !tooltip.isOpen();
		};
		const click = () => {
			// The library closes a tooltip on every press, so this one opens once the press is over.
			if (opens && (explains || trigger.ariaDisabled === "true")) queueMicrotask(tooltip.open);
			opens = false;
		};
		trigger.addEventListener("pointerdown", press);
		trigger.addEventListener("click", click);
		return () => {
			trigger.removeEventListener("pointerdown", press);
			trigger.removeEventListener("click", click);
		};
	});
</script>

<TooltipPrimitive.Trigger bind:ref data-slot="tooltip-trigger" {...restProps} />
