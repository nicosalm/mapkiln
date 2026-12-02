<script lang="ts">
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import type { Editor } from './editor.svelte';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, chordCue } from './shortcuts';
	import { STAGES } from './stages';

	let { editor }: { editor: Editor } = $props();

	/** Why a stage that changes the world cannot be entered where it may only be viewed. */
	const READ_ONLY_HINT = 'You can only view this world';

	function enter(value: string) {
		const stage = STAGES.find((candidate) => candidate.id === value);
		if (stage) editor.stage = stage.id;
	}
</script>

<!-- One stage is always the one in use: pressing it again leaves it so. -->
<ToggleGroup.Root
	type="single"
	variant="outline"
	bind:value={() => editor.stage, enter}
	aria-label="Stage"
>
	{#each STAGES as stage (stage.id)}
		{@const waiting = stage.waiting?.count(editor) ?? 0}
		{@const closed = editor.readOnly && !stage.viewOnly}
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<ToggleGroup.Item
						{...props}
						value={stage.id}
						aria-disabled={closed ? 'true' : undefined}
						aria-keyshortcuts={ariaShortcut(stage.shortcut)}
						class="gap-1.5 px-3! text-sm aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
					>
						{stage.label}
						{#if stage.waiting && waiting > 0}
							<span
								class="bg-fg text-surface text-2xs rounded-full px-1.5 py-0.5 font-semibold tabular-nums"
								data-slot="stage-waiting"
							>
								{waiting}<span class="sr-only">{` ${stage.waiting.what}`}</span>
							</span>
						{/if}
						<!-- Its key, after its name as a menu shows one: the stage names it to assistive technology. -->
						<span
							aria-hidden="true"
							data-slot="key-cue"
							class="text-fg-muted text-2xs group-data-[state=on]/toggle:text-fg font-medium tabular-nums"
						>
							{chordCue(stage.shortcut)}
						</span>
					</ToggleGroup.Item>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom" class="flex max-w-64 items-center gap-2">
				{#if closed}
					{READ_ONLY_HINT}
				{:else}
					{stage.hint}
					<ShortcutHint binding={stage.shortcut} />
				{/if}
			</Tooltip.Content>
		</Tooltip.Root>
	{/each}
</ToggleGroup.Root>
