<script lang="ts" module>
	import type { ContentPack } from '@map/packs';
	import type { StageId } from './stages';
	import type { ToolId } from './tools';

	/**
	 * What the toolbar reads of the editor and asks of it: the editor itself, or the editor's
	 * state at rest where a page shows the toolbar before the editor has loaded (the landing
	 * page's, PLAN D94).
	 */
	export interface ToolbarEditor {
		readonly stage: StageId;
		readonly content?: ContentPack;
		tool: ToolId;
		readonly canEdit: boolean;
		readonly canUndo: boolean;
		readonly canRedo: boolean;
		readonly brush: { readonly paintPx: number };
		readonly canGrowBrush: boolean;
		readonly canShrinkBrush: boolean;
		undo(): void;
		redo(): void;
		resizeBrush(step: number): void;
	}
</script>

<script lang="ts">
	import * as Kbd from '#lib/components/ui/kbd/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { FLOAT_CARD, TOOLS_DOCK, TOOLS_FROM } from '../styles/surfaces';
	import BrushSize from './brush-size.svelte';
	import KeyCue from './key-cue.svelte';
	import KeyedText from './keyed-text.svelte';
	import { keyCue } from './shortcuts';
	import {
		inPack,
		stageRuns,
		TOOLS,
		toolBrushes,
		toolHint,
		toolLabel,
		toolRuns,
		toolsOf,
	} from './tools';
	import UndoRedo from './undo-redo.svelte';

	let {
		editor,
		only,
	}: {
		editor: ToolbarEditor;
		/**
		 * The tools offered, of whichever stage, where a page has a few of them (the landing page's
		 * editor); else every one of the stage in use. They then stand alone at the top: the page
		 * puts what takes a change back and the brush's size where it has room for them.
		 */
		only?: readonly ToolId[];
	} = $props();

	/**
	 * The tools of the stage in use, then those at hand in every stage (PLAN D67): those the
	 * world's content pack has anything for, each called what the pack calls it.
	 */
	const tools = $derived(
		only
			? TOOLS.filter((tool) => only.includes(tool.id) && inPack(tool, editor.content))
			: toolsOf(editor.stage, editor.content),
	);
	const runs = $derived(only ? stageRuns(tools) : toolRuns(tools));
	/** Whether the stage has a tool that works with the brush: its size then has a card of its own. */
	const stageBrushes = $derived(!only && tools.some(toolBrushes));
	/** The line between groups of tools. */
	const RULE = 'my-1';
	const CARD = `${FLOAT_CARD} flex flex-col items-center p-1`;

	function selectTool(value: string) {
		const tool = TOOLS.find((candidate) => candidate.id === value);
		if (tool) editor.tool = tool.id as ToolId;
	}
</script>

<!--
	Two cards down the canvas's left side: the tools, in groups, with what takes a change back, and under them
	the brush's size. The second keeps its place while the tool in hand has no brush, so choosing
	a tool never moves the tools under the pointer. The column itself takes no pointer: the map
	beside the cards is the map's.
-->
<div class={[TOOLS_DOCK, 'pointer-events-none flex flex-col gap-2', !only && TOOLS_FROM]}>
	<div class="{CARD} pointer-events-auto">
		<!-- One tool is always chosen: pressing the chosen one again leaves it chosen. -->
		<ToggleGroup.Root
			type="single"
			orientation="vertical"
			size="lg"
			bind:value={() => editor.tool, selectTool}
			aria-label="Tools"
			class="flex-col"
		>
			{#each runs as run, index (run[0]?.id)}
				{#if index > 0}<Separator class={RULE} />{/if}
				{#each run as tool (tool.id)}
					<Tooltip.Root>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<ToggleGroup.Item
									{...props}
									value={tool.id}
									aria-label={toolLabel(tool, editor.content)}
									aria-keyshortcuts={keyCue(tool.shortcut)}
									class="relative"
								>
									<tool.icon />
									<KeyCue binding={tool.shortcut} />
								</ToggleGroup.Item>
							{/snippet}
						</Tooltip.Trigger>
						<!--
							The tool's name and key over what it does. A tooltip is laid out as a row with a
							key at its end, and padded for that: this one is a column, padded alike on both sides.
						-->
						<Tooltip.Content side="right" class="max-w-56 flex-col items-start gap-1 has-data-[slot=kbd]:pr-3">
							<div class="flex items-center gap-2 font-medium" data-slot="tool-name">
								{toolLabel(tool, editor.content)}
								<Kbd.Root>{tool.shortcut.toUpperCase()}</Kbd.Root>
							</div>
							<p class="opacity-80"><KeyedText words={toolHint(tool, editor.stage, editor.content)} /></p>
						</Tooltip.Content>
					</Tooltip.Root>
				{/each}
			{/each}
		</ToggleGroup.Root>

		<!-- Where the world is only viewed there is nothing to take back: no change is made there. -->
		{#if editor.canEdit && !only}
			<Separator class={RULE} />
			<UndoRedo {editor} size="icon-lg" />
		{/if}
	</div>

	{#if stageBrushes}<BrushSize {editor} />{/if}
</div>
