<!--
	A badge on a profile (PLAN D135): its pixel tile at two screen pixels a pixel, named by a
	tooltip with its level and how it is earned. It takes a stop of the Tab key, so the keyboard
	reads the tooltip as the pointer does. A tap opens the tooltip too, and nothing else happens.
-->
<script lang="ts">
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import type { Badge } from './badges';

	let { badge }: { badge: Badge } = $props();

	const title = $derived(badge.level ? `${badge.name} (Level ${badge.level})` : badge.name);
</script>

<Tooltip.Root>
	<Tooltip.Trigger explains>
		{#snippet child({ props })}
			<!-- A stop of the Tab key though it does nothing pressed: the keyboard reads its tooltip there. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<span
				{...props}
				tabindex="0"
				role="img"
				aria-label="{title}: {badge.earnedBy}"
				class="focus-visible:ring-focus-ring/50 inline-flex rounded-md outline-none focus-visible:ring-3"
			>
				<img src={badge.picture} alt="" class="size-18 [image-rendering:pixelated]" />
			</span>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content>
		<span class="flex flex-col">
			<span class="font-semibold">{title}</span>
			<span>{badge.earnedBy}</span>
		</span>
	</Tooltip.Content>
</Tooltip.Root>
