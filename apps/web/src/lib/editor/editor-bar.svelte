<!--
	The bar over the editor (PLAN D114, D115), as tall as the bar over every other page and on the
	same ground. Its left says where the world is: the level above as a link, the kiln beside that
	level's name, then the world's own name. A world with nothing above it but the site, one opened
	by its public link, leads home by the wordmark. Then the stages in the middle, and what acts on
	the world with the account at the end. The middle stands in the bar's middle while both sides
	have room; a side that needs more takes it from the other, so nothing ever lies over anything
	else.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import AccountControl from '../components/account/account-control.svelte';
	import KilnMark from '../components/brand/kiln-mark.svelte';
	import Wordmark from '../components/brand/wordmark.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { BAR_BAND, BAR_HEIGHT } from '../styles/surfaces.js';

	let {
		up,
		heading,
		center,
		actions,
	}: {
		/** The level above the world, and what it is called; none for a world under the site itself. */
		up?: { href: string; label: string };
		/** The world's name, renamed there by whoever may edit it; none while the world is still opening. */
		heading?: Snippet;
		center?: Snippet;
		actions?: Snippet;
	} = $props();

	const HOME_LINK = 'group/brand focus-visible:ring-focus-ring/50 shrink-0 rounded-sm outline-none focus-visible:ring-3';
</script>

<header class="{BAR_BAND} {BAR_HEIGHT} sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 max-sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:gap-1">
	<!--
		Clipped where the bar is too narrow for it, so it never runs under the middle, and padded so
		a focus ring at its edge still shows. A container: what it holds can say less where it is narrow.
	-->
	<div class="@container -m-1 flex min-w-0 items-center gap-1.5 overflow-hidden p-1">
		{#if up}
			<!-- Where the bar is narrow the link keeps the kiln alone, and its tooltip names it there alone. -->
			<Tooltip.Root>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<Button {...props} href={up.href} variant="ghost" aria-label={up.label} class="group/brand text-fg-muted gap-2 px-1.5">
							<KilnMark class="text-fg size-5" />
							<span class="max-lg:hidden">{up.label}</span>
						</Button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="bottom" class="lg:hidden">{up.label}</Tooltip.Content>
			</Tooltip.Root>
		{:else}
			<a href="/" class="{HOME_LINK} mx-1.5">
				<Wordmark class="h-5 w-auto max-sm:hidden" />
				<KilnMark class="size-5 sm:hidden" />
			</a>
		{/if}
		{#if heading}
			<span aria-hidden="true" class="text-border-strong select-none">/</span>
			{@render heading()}
		{/if}
	</div>
	<div class="flex items-center">{@render center?.()}</div>
	<div class="flex items-center justify-end gap-2">
		{@render actions?.()}
		<AccountControl />
	</div>
</header>
