<!--
	Round out (PLAN D150) steps through a world's issues one at a time, in a strip along the foot
	of the map. Each step selects a thing, centers the map on it and says what is wrong. The user
	fixes it with the editor's own tools. The strip offers the first step as a button, and says
	Resolved once the issue no longer applies. The menu filters by kind and shows each kind's count.
-->
<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import XIcon from '@lucide/svelte/icons/x';
	import ClippedText from '../components/clipped-text.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Separator } from '../components/ui/separator/index.js';
	import { FLOAT_CARD, MAP_FOOT_ROW, MENU_WIDTH } from '../styles/surfaces.js';
	import type { Editor } from './editor.svelte';
	import { ROUND_OUT_LABEL } from './round-out';
	import { ALL_KINDS, type RoundOut } from './round-out.svelte';
	import { SHORTCUTS } from './shortcuts';
	import ToolButton from './tool-button.svelte';

	let { editor, roundOut }: { editor: Editor; roundOut: RoundOut } = $props();

	const GROUP_GAP = 'mx-0.5 data-vertical:h-5 data-vertical:self-center';
	/** The thing's name is a button that centers the map on it again. It keeps the text color, as an outline row does. */
	const TITLE =
		'focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3';
	const NO_ISSUES = 'No issues.';
	const NONE_OF_KIND = 'No issues of this kind.';
	const RESOLVED = 'Resolved.';
	const FILTER = 'Filter';
	const FILTER_BY = 'Filter by';

	const count = $derived(roundOut.issues.length);
	const issue = $derived(roundOut.current);
	const action = $derived(roundOut.action);
	const chosen = $derived(
		roundOut.filter === ALL_KINDS.id
			? ALL_KINDS.label
			: (roundOut.kinds.find(({ id }) => id === roundOut.filter)?.label ?? ALL_KINDS.label),
	);
	/** The current issue's place in the list, or how many remain once it is resolved. */
	const tally = $derived.by(() => {
		const at = roundOut.position;
		if (at !== undefined) return `${at + 1} of ${count}`;
		return issue ? `${count} left` : '';
	});
	const none = $derived(roundOut.all.length === 0 ? NO_ISSUES : NONE_OF_KIND);
	/** Set when there is nothing to step through. The step buttons show it as their reason. */
	const noSteps = $derived(count > 0 ? undefined : none);

	// Unnamed things come from the engine. They are asked for again whenever the map changes.
	$effect(() => {
		if (!roundOut.open) return;
		void editor.sceneRevision;
		void roundOut.refresh();
	});

	// Round out works in Places. It closes when the stage changes or editing is no longer allowed.
	$effect(() => {
		if (editor.stage !== 'places' || !editor.canEdit) roundOut.close();
	});
</script>

{#if roundOut.open}
	<section aria-label={ROUND_OUT_LABEL} class="{FLOAT_CARD} {MAP_FOOT_ROW} flex items-center gap-0.5 p-1" data-slot="round-out">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="sm" class="h-8 shrink-0" aria-label={`${FILTER}: ${chosen}`}>
						{chosen}
						<ChevronDownIcon class="text-fg-muted" aria-hidden="true" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" side="top" class={MENU_WIDTH}>
				<DropdownMenu.Label>{FILTER_BY}</DropdownMenu.Label>
				<!-- A choice jumps to the first issue of its kind, so the menu closes on it. -->
				<DropdownMenu.RadioGroup
					aria-label={FILTER_BY}
					value={roundOut.filter}
					onValueChange={(value) => {
						const kind = roundOut.kinds.find(({ id }) => id === value);
						roundOut.choose(kind ? kind.id : ALL_KINDS.id);
					}}
				>
					<DropdownMenu.RadioItem value={ALL_KINDS.id} closeOnSelect>
						<span class="flex-1">{ALL_KINDS.label}</span>
						<span class="text-fg-muted pl-4 tabular-nums">{roundOut.all.length}</span>
					</DropdownMenu.RadioItem>
					{#each roundOut.kinds as kind (kind.id)}
						<DropdownMenu.RadioItem value={kind.id} closeOnSelect>
							<span class="flex-1">{kind.label}</span>
							<span class="text-fg-muted pl-4 tabular-nums">{kind.count}</span>
						</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<ToolButton
			label="Previous"
			icon={ChevronLeftIcon}
			binding={SHORTCUTS.roundOutPrevious}
			side="top"
			disabledReason={noSteps}
			onclick={() => roundOut.previous()}
		/>
		<span class="text-fg-muted min-w-16 shrink-0 text-center text-xs tabular-nums">{tally}</span>
		<ToolButton
			label="Next"
			icon={ChevronRightIcon}
			binding={SHORTCUTS.roundOutNext}
			side="top"
			disabledReason={noSteps}
			onclick={() => roundOut.next()}
		/>
		<Separator orientation="vertical" class={GROUP_GAP} />
		<!-- A live region, so a screen reader announces each step and a resolved issue. -->
		<p class="flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden px-1.5 text-sm" aria-live="polite" data-issue={issue?.key}>
			{#if issue}
				<ClippedText text={issue.title}>
					{#snippet element({ reveal })}
						<button
							{@attach reveal}
							type="button"
							class="{TITLE} max-w-[45%] min-w-0 shrink-0 truncate"
							aria-label={`Go to ${issue.title}`}
							onclick={() => roundOut.revisit()}
						>
							{issue.title}
						</button>
					{/snippet}
				</ClippedText>
				{#if issue.noun}<span class="text-fg-muted shrink-0 text-xs">{issue.noun}</span>{/if}
				{#if roundOut.resolved}
					<span class="text-fg-muted flex min-w-0 items-center gap-1 self-center truncate">
						<CheckIcon class="size-3.5 shrink-0" aria-hidden="true" />{RESOLVED}
					</span>
				{:else}
					<ClippedText text={issue.note}>
						{#snippet element({ reveal })}
							<span {@attach reveal} class="text-fg-muted min-w-0 truncate">{issue.note}</span>
						{/snippet}
					</ClippedText>
				{/if}
			{:else}
				<span class="text-fg-muted truncate">{none}</span>
			{/if}
		</p>
		{#if action}
			{@const Icon = action.icon}
			<Button variant="outline" size="sm" class="shrink-0" onclick={() => roundOut.act()}>
				<Icon />{action.label}
			</Button>
		{/if}
		<Separator orientation="vertical" class={GROUP_GAP} />
		<Button variant="ghost" size="icon" class="shrink-0" aria-label="Close {ROUND_OUT_LABEL}" onclick={() => roundOut.close()}>
			<XIcon />
		</Button>
	</section>
{/if}
