<!--
	Finding a name by typing it (the owner's idea, 2026-11-28). A button in the top bar, or its
	shortcut, opens a field that lists the names holding what is typed, each with what it names;
	choosing one selects what it names and puts it in the middle of the map.
	A name with nothing left on the map to hold on to is not among them: the outline lists it.
-->
<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { CommandRootApi } from '#lib/components/ui/command/command.svelte';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PANEL, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import type { Editor } from './editor.svelte';
	import { findNames } from './find';
	import { capitalized } from './names';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, SHORTCUTS } from './shortcuts';

	let { editor }: { editor: Editor } = $props();

	let open = $state(false);
	let typed = $state('');
	/** The list's own way of moving through what it lists, once it is open. */
	let list = $state<CommandRootApi | null>(null);
	/** The list the field controls, which it says so a screen reader can follow it. */
	const listId = $props.id();

	const findable = $derived(
		editor.entities
			.filter((entity) => !editor.isUnplaced(entity))
			.map((entity) => ({
				id: entity.id,
				name: entity.name,
				// A hidden name is found too: it is set nowhere, and here is how it is shown again.
				noun: `${capitalized(editor.nounOfEntity(entity))}${editor.labelOf(entity.id)?.hidden ? ', hidden' : ''}`,
			})),
	);
	const found = $derived(findNames(typed, findable));
	const wanted = $derived(typed.trim());

	/** Opens the field, empty. */
	export function show(): void {
		typed = '';
		open = true;
	}

	function go(id: string): void {
		open = false;
		editor.centerNamed(id);
	}

	/** Tab goes down the names found and Shift Tab up them, as the arrow keys do: the field is all the dialog has to tab to. */
	function onkeydown(event: KeyboardEvent): void {
		if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		list?.updateSelectedByItem(event.shiftKey ? -1 : 1);
	}
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<!-- Drawn as a search field is, so it reads as one: what it finds, and its key. Where the bar is narrow it keeps its icon alone. -->
			<Button
				{...props}
				variant="outline"
				class="text-fg-muted hover:text-fg gap-2 pr-1.5 font-normal max-xl:size-8 max-xl:p-0"
				aria-label="Find"
				aria-keyshortcuts={ariaShortcut(SHORTCUTS.find)}
				onclick={show}
			>
				<SearchIcon />
				<span class="contents max-xl:hidden">
					Find
					<ShortcutHint binding={SHORTCUTS.find} />
				</span>
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="bottom" class="flex items-center gap-2">
		Find a name <ShortcutHint binding={SHORTCUTS.find} />
	</Tooltip.Content>
</Tooltip.Root>

<Command.Dialog
	bind:open
	bind:api={list}
	title="Find a name"
	description="Type part of a name to find what bears it on the map."
	shouldFilter={false}
	class="{PANEL} rounded-lg! ring-0"
>
	<Command.Input bind:value={typed} placeholder="Type part of a name" aria-controls={listId} {onkeydown} />
	<!-- The header stands on top, but the field is the dialog's one stop for the keyboard, where Tab goes down the
	     names found; Escape closes it, so the close button is for the pointer. -->
	<div class="{PANEL_HEADER} order-first -mx-1 -mt-1 mb-1">
		<h2 class={PANEL_TITLE}>Find a name</h2>
		<Button variant="ghost" size="icon" aria-label="Close find" tabindex={-1} onclick={() => (open = false)}>
			<XIcon />
		</Button>
	</div>
	<Command.List id={listId}>
		<Command.Empty>
			{#if findable.length === 0}
				Nothing on the map is named yet.
			{:else if wanted.length === 0}
				Type part of a name.
			{:else}
				No name holds “{wanted}”.
			{/if}
		</Command.Empty>
		{#each found as each (each.id)}
			<Command.Item value={each.id} onSelect={() => go(each.id)}>
				<!-- As its row in the outline reads: the name, and what it names beside it. -->
				<span class="flex min-w-0 items-baseline gap-2">
					<span class="truncate font-medium">{each.name}</span>
					<span class="text-fg-muted shrink-0 text-xs">{each.noun}</span>
				</span>
			</Command.Item>
		{/each}
	</Command.List>
</Command.Dialog>
