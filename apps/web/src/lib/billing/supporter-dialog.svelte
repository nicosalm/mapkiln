<!--
	The frame of the two dialogs about Supporter over Your worlds, the thanks for buying it and the
	word that it has ended (PLAN D162): as wide as a thing's Details are on a laptop and headed as
	they are, an ink scene beside the title. Below stands the plan the account is on now, in the rows of
	Pricing.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { TIER_ENTITLEMENTS } from '../account/limits';
	import { TIER_LABELS, type Tier } from '../account/plan';
	import InkSprite from '../components/brand/ink-sprite.svelte';
	import { drawnRows } from '../components/brand/pixel-runs';
	import Confetti from '../components/confetti.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { PANEL } from '../styles/surfaces.js';
	import type { PlanRow } from './plan-rows';

	let {
		open = $bindable(),
		title,
		text,
		scene,
		confetti = false,
		tier,
		rows,
		standing,
		note,
		action,
	}: {
		open: boolean;
		title: string;
		text: string;
		scene: readonly string[];
		/** Whether confetti is thrown from the scene as it opens. */
		confetti?: boolean;
		tier: Tier;
		rows: readonly PlanRow[];
		/** How the plan stands, beside its name: that it is theirs, or what it waits for. */
		standing: Snippet;
		/** What the rows leave to say, under them. */
		note?: string;
		/** Another way on, before the button that closes it. */
		action?: Snippet;
	} = $props();

	const id = $props.id();
	let picture = $state<HTMLElement>();
	let frame = $state<HTMLElement | null>(null);
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		class="{PANEL} shadow-dialog max-h-[calc(100dvh_-_2rem)] gap-0 p-0 ring-0 sm:max-w-[min(56rem,calc(100%_-_2rem))]"
		bind:ref={frame}
		onOpenAutoFocus={(event) => {
			// Nothing in it needs answering, so no button is lit as it opens.
			event.preventDefault();
			frame?.focus();
		}}
	>
		<!-- What follows stands over the confetti, so that no piece crosses a word. -->
		{#if confetti}<Confetti from={picture} />{/if}
		<div class="relative min-h-0 overflow-y-auto">
			<div class="bg-dots relative flex items-end justify-between gap-6 px-6 pb-1.5 max-sm:flex-col max-sm:items-stretch">
				<div class="bg-neatline border-fg absolute inset-x-0 bottom-0 h-1.5 border-y" aria-hidden="true"></div>
				<div class="flex max-w-lg flex-col gap-3 self-center pt-10 sm:pb-10">
					<Dialog.Title bar={false} class="text-3xl leading-tight tracking-tight text-balance">{title}</Dialog.Title>
					<Dialog.Description class="text-fg text-base leading-relaxed text-pretty">{text}</Dialog.Description>
				</div>
				<div bind:this={picture} class="shrink-0 self-end pb-6 sm:self-center sm:py-6 sm:pr-6"><InkSprite rows={drawnRows(scene)} /></div>
				<Button variant="ghost" size="icon" class="absolute top-1 right-1" aria-label="Close" onclick={() => (open = false)}>
					<XIcon />
				</Button>
			</div>
			<section aria-labelledby="{id}-plan" class="flex flex-col gap-3 p-6">
				<div class="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
					<h3 id="{id}-plan" class="text-lg font-semibold">{TIER_LABELS[tier]}</h3>
					{@render standing()}
				</div>
				<dl class="grid gap-x-10 text-sm sm:grid-cols-2">
					{#each rows as row (row.feature)}
						<div class="flex justify-between gap-4 border-b py-1.5 last:border-b-0 sm:nth-last-2:border-b-0">
							<dt class="text-fg-muted">{row.feature}</dt>
							<dd class="text-right font-medium">{row.value(TIER_ENTITLEMENTS[tier])}</dd>
						</div>
					{/each}
				</dl>
				{#if note}<p class="text-fg-muted text-sm">{note}</p>{/if}
			</section>
		</div>
		<Dialog.Footer class="relative mx-0 mb-0 shrink-0">
			{@render action?.()}
			<Button onclick={() => (open = false)}>Get back to your worlds</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
