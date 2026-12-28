<!--
	A badge on a profile (PLAN D135): its pixel tile at one screen pixel a pixel, its name, and its
	count over what the next level takes, or the count alone at the highest. A tooltip gives its
	level and what earns it. It takes a stop of the Tab key, so the keyboard reads the tooltip as the
	pointer does. A tap opens the tooltip too, and nothing else happens.
-->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import KarmaFigure from '../gallery/karma-figure.svelte';
	import { BADGE_LEVELS, type Badge } from './badges';

	let { badge }: { badge: Badge } = $props();

	/** Where a profile stands in two columns (Tailwind's `lg`), its badges one under another. */
	const inColumn = new MediaQuery('min-width: 64rem');

	const TOOLTIP_GAP_PX = 4;

	const figure = (n: number) => n.toLocaleString('en-US');

	const title = $derived(badge.level ? `${badge.name} (Level ${badge.level})` : badge.name);
	const progress = $derived(badge.progress);
	const label = $derived.by(() => {
		if (!progress) return title;
		const of = progress.next ? ` of ${figure(progress.next)}` : '';
		return `${title}, ${figure(progress.count)}${of} ${progress.unit}`;
	});
</script>

<Tooltip.Root>
	<Tooltip.Trigger explains>
		{#snippet child({ props })}
			<!-- A stop of the Tab key though it does nothing pressed: the keyboard reads its tooltip there. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				{...props}
				tabindex="0"
				role="img"
				aria-label="{label}: {badge.earnedBy}"
				class="focus-visible:ring-focus-ring/50 flex w-fit items-center gap-2 rounded-md outline-none focus-visible:ring-3"
			>
				<!-- The picture has a clear margin round its tile, drawn in by here so the tile stands under the text above. -->
				<img src={badge.picture} alt="" class="-ml-0.75 size-9 shrink-0 [image-rendering:pixelated]" />
				<div class="flex flex-col">
					<span class="text-sm leading-5 font-medium">{badge.name}</span>
					{#if progress}
						<span class="text-fg-muted text-xs whitespace-nowrap tabular-nums">
							{#if badge.kind === 'karma'}<KarmaFigure value={progress.count} />{:else}<span class="text-fg font-medium">{figure(progress.count)}</span>{/if}{#if progress.next}/{figure(progress.next)}{/if}
							{progress.unit}
						</span>
					{/if}
				</div>
			</div>
		{/snippet}
	</Tooltip.Trigger>
	<!-- Beside its badge where they stand in a column, no taller than the badge's own row, and over it on a narrow page. -->
	<Tooltip.Content side={inColumn.current ? 'right' : 'top'} sideOffset={TOOLTIP_GAP_PX}>
		<span class="flex flex-col">
			{#if badge.level}<span class="font-semibold">Level {badge.level} of {BADGE_LEVELS.length}</span>{/if}
			<span>{badge.earnedBy}</span>
		</span>
	</Tooltip.Content>
</Tooltip.Root>
