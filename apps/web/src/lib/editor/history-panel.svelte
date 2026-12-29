<!--
	A world's history (PLAN D151), in the stage panels' place and frame. First the changes of this
	session: the person's own steps as a tree, the first at the top, each to be gone to by a
	press. A step undone before another change was made stays as a branch, set in under the step
	it left from. What the others in the world changed meanwhile is listed under the step the
	world stood at, with who they were: it is theirs, and not to be gone back on from here. Then
	the versions saved of the world, to restore (`version-history.svelte`), for whoever may keep
	them.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { GROUP_HEADING } from '../styles/type.js';
	import type { Supabase } from '../supabase/types';
	import { relativeTime } from '../worlds/relative-time';
	import type { WorldMarks } from '../worlds/world-marks.svelte';
	import type { Editor } from './editor.svelte';
	import { type HistoryRow, historyRows, othersRows, SOMEONE, stepWords } from './history-words';
	import VersionHistory from './version-history.svelte';

	let {
		editor,
		client,
		versionsShut,
		marks,
		selfId,
		keptDays,
		onclose,
	}: {
		editor: Editor;
		/** Supabase, where the person may keep and restore the world's versions. */
		client?: Supabase;
		/** Why no versions are kept here, where signing in would keep them: a guest's world. */
		versionsShut?: string;
		marks?: WorldMarks;
		/** The person's own account, where they have one. */
		selfId?: string;
		/** How many days the world's plan keeps versions; none where it keeps them all. */
		keptDays?: number | null;
		onclose: () => void;
	} = $props();

	/** How far apart the tree's columns stand, how tall its rows are, and the sizes of its marks, in pixels. */
	const COLUMN_PX = 14;
	const ROW_PX = 32;
	const OTHERS_ROW_PX = 26;
	const DOT_RADIUS_PX = 3.5;
	const CURRENT_RADIUS_PX = 5;
	const LINE = 'stroke-border-strong fill-none';
	const ROW =
		'focus-visible:ring-focus-ring/50 flex w-full items-center gap-2 rounded-md pr-2 text-left text-sm outline-none focus-visible:ring-3';

	let list = $state<HTMLOListElement | null>(null);

	const rows = $derived(historyRows(editor.historySteps, editor.historyAt));
	const gutterPx = $derived((Math.max(0, ...rows.map(({ column }) => column)) + 1) * COLUMN_PX);
	/** Read as the steps change: the times shown are as of the last change, or of opening. */
	const now = $derived.by(() => {
		editor.historySteps;
		return Date.now();
	});
	const when = (at: number | undefined) => (at === undefined ? '' : relativeTime(at, now));
	const x = (column: number) => column * COLUMN_PX + COLUMN_PX / 2;

	// The step the world stands at is kept in sight as the history grows and as it is moved through.
	$effect(() => {
		editor.historyAt;
		editor.historySteps;
		void tick().then(() => list?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' }));
	});
</script>

<!-- The lines of the tree past one row: the branches that run on beside it, and its own column's. -->
{#snippet lines(row: HistoryRow, heightPx: number, own: 'mark' | 'through' | 'none')}
	{#each row.through as column (column)}
		<line x1={x(column)} y1="0" x2={x(column)} y2={heightPx} class={LINE} />
	{/each}
	{#if own === 'through'}
		<line x1={x(row.column)} y1="0" x2={x(row.column)} y2={heightPx} class={LINE} />
	{:else if own === 'mark'}
		{#if row.branches}
			<path d="M{x(row.column - 1)} 0 Q{x(row.column - 1)} {heightPx / 2} {x(row.column)} {heightPx / 2}" class={LINE} />
		{:else if row.step.parent !== undefined}
			<line x1={x(row.column)} y1="0" x2={x(row.column)} y2={heightPx / 2} class={LINE} />
		{/if}
		{#if row.continues}
			<line x1={x(row.column)} y1={heightPx / 2} x2={x(row.column)} y2={heightPx} class={LINE} />
		{/if}
	{/if}
{/snippet}

<aside class="{PANEL} {PANEL_DOCK} z-20" aria-labelledby="history" {@attach editor.docks}>
	<div class={PANEL_HEADER}>
		<h2 id="history" class={PANEL_TITLE}>History</h2>
		<Button variant="ghost" size="icon" aria-label="Close history" onclick={onclose}><XIcon /></Button>
	</div>
	<div class="{PANEL_BODY} flex-1">
		<section aria-labelledby="history-session" class="flex min-h-0 flex-col gap-3">
			<h3 id="history-session" class={GROUP_HEADING}>This session</h3>
			{#if rows.length <= 1}
				<p class="text-fg-muted text-sm">No changes yet.</p>
			{:else}
				<ol bind:this={list} class="-mx-2 flex max-h-80 flex-col overflow-y-auto px-px py-px" aria-label="Changes">
					{#each rows as row (row.step.id)}
						{@const { step, onWay } = row}
						{@const current = step.id === editor.historyAt}
						<li>
							<button
								type="button"
								aria-current={current ? 'step' : undefined}
								aria-pressed={current}
								class={[ROW, current ? 'bg-muted' : 'hover:bg-muted/60', onWay ? 'text-fg' : 'text-fg-muted']}
								style:height="{ROW_PX}px"
								onclick={() => editor.goToStep(step.id)}
							>
								<svg width={gutterPx} height={ROW_PX} class="ml-1 shrink-0" aria-hidden="true">
									{@render lines(row, ROW_PX, 'mark')}
									<circle
										cx={x(row.column)}
										cy={ROW_PX / 2}
										r={current ? CURRENT_RADIUS_PX : DOT_RADIUS_PX}
										class={current ? 'fill-primary' : onWay ? 'fill-fg' : 'fill-surface-raised stroke-border-strong'}
									/>
								</svg>
								<span class="min-w-0 flex-1 truncate {onWay ? 'font-medium' : ''}">{stepWords(step, editor.content, row.shownBefore)}</span>
								<span class="text-fg-muted shrink-0 text-xs">{when(step.at)}</span>
							</button>
							{#each othersRows(step.others, editor.content) as other, index (index)}
								{@const name = other.by?.name ?? SOMEONE}
								{@const mark = other.by ? marks?.of(other.by.id) : undefined}
								<p class="text-fg-muted flex items-center gap-2 pr-2 text-sm" style:height="{OTHERS_ROW_PX}px" data-slot="others-change">
									<svg width={gutterPx} height={OTHERS_ROW_PX} class="ml-1 shrink-0" aria-hidden="true">
										{@render lines(row, OTHERS_ROW_PX, row.continues ? 'through' : 'none')}
									</svg>
									<span class="min-w-0 flex-1 truncate" data-mark={mark}>{name}: {other.words}{other.times > 1 ? ` (${other.times})` : ''}</span>
									<span class="shrink-0 text-xs">{when(other.at)}</span>
								</p>
							{/each}
						</li>
					{/each}
				</ol>
			{/if}
		</section>
		{#if client}
			<VersionHistory world={editor.world} {client} {marks} {selfId} {keptDays} />
		{:else if versionsShut}
			<section aria-labelledby="versions-shut" class="flex flex-col gap-3">
				<h3 id="versions-shut" class={GROUP_HEADING}>Versions</h3>
				<p class="text-fg-muted text-sm">{versionsShut}</p>
			</section>
		{/if}
	</div>
</aside>
