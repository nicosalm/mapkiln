<!--
	A button that cannot be pressed now and says why in its tooltip (`UNAVAILABLE`): it keeps its
	place in the Tab order, where a disabled one loses it, so the keyboard can read the reason.
	Available, it is a plain button with no tooltip.
-->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { UNAVAILABLE } from '../styles/surfaces.js';
	import { Button } from './ui/button/index.js';
	import * as Tooltip from './ui/tooltip/index.js';

	let {
		unavailable,
		onclick,
		class: className,
		children,
		ref = $bindable(null),
		...rest
	}: Omit<ComponentProps<typeof Button>, 'href' | 'onclick'> & {
		/** Why it cannot be pressed now; nothing while it can. */
		unavailable?: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<Tooltip.Root disabled={unavailable === undefined}>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				{...rest}
				bind:ref
				class={[UNAVAILABLE, className]}
				aria-disabled={unavailable === undefined ? undefined : 'true'}
				onclick={(event) => {
					if (unavailable !== undefined) {
						event.preventDefault();
						return;
					}
					onclick?.(event);
				}}
			>
				{@render children?.()}
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content>{unavailable}</Tooltip.Content>
</Tooltip.Root>
