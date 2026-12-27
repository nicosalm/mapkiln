<!--
	Finding a name by typing it (Nico's idea, 2026-11-28). A button in the top bar, beside the
	others that act on the whole world (PLAN D149), or its shortcut, opens a field that lists the
	names holding what is typed, each with what it names. Choosing one selects what it names and takes
	the map there (PLAN D163). A name with nothing left on the map to hold on to is not among them: the outline lists it.
-->
<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { CommandRootApi } from '#lib/components/ui/command/command.svelte';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PANEL, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { otherNameOf } from './details';
	import type { Editor } from './editor.svelte';
	import { findNames } from './find';
	import FoundName from './found-name.svelte';
	import { capitalized } from './names';
	import ShortcutHint from './shortcut-hint.svelte';
	import { ariaShortcut, FIND_TOO, SHORTCUTS } from './shortcuts';

	let {
		editor,
		onfound,
	}: {
		editor: Editor;
		/** Something was found and the dialog has closed: the keyboard is there to be given to the map. */
		onfound?: () => void;
	} = $props();

	let open = $state(false);
	/** Whether the dialog closes on a name chosen. Closed otherwise, the keyboard goes back where it was. */
	let chosen = false;
	let typed = $state('');
	/** The name in the list that Enter chooses, by its id. The list lights its first again once this is cleared. */
	let lit = $state('');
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
				otherName: otherNameOf(editor.content, entity),
				// A hidden name is found too: it is set nowhere, and here is how it is shown again.
				noun: `${capitalized(editor.nounOfEntity(entity))}${editor.labelOf(entity.id)?.hidden ? ', hidden' : ''}`,
			})),
	);
	const found = $derived(findNames(typed, findable));
	const wanted = $derived(typed.trim());

	/** Opens the field, empty. */
	export function show(): void {
		typed = '';
		lit = '';
		chosen = false;
		open = true;
	}

	function go(id: string): void {
		chosen = true;
		open = false;
		editor.lookUp(id);
	}

	/** On the button that opened it, the keyboard would bring up that button's tooltip over the map. */
	function onCloseAutoFocus(event: Event): void {
		if (!chosen) return;
		event.preventDefault();
		onfound?.();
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
			<Button
				{...props}
				variant="ghost"
				size="icon"
				aria-label="Find"
				aria-keyshortcuts="{ariaShortcut(SHORTCUTS.find)} {ariaShortcut(FIND_TOO)}"
				onclick={show}
			>
				<SearchIcon />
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
	bind:value={lit}
	title="Find a name"
	description="Search the map’s names."
	shouldFilter={false}
	class="{PANEL} rounded-lg! ring-0"
	{onCloseAutoFocus}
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
	<Command.List id={listId} class="p-1 pt-2">
		{#if findable.length === 0 || wanted.length > 0}
			<Command.Empty class="text-fg-muted px-2 py-1.5 text-left">
				{findable.length === 0 ? 'Nothing on the map is named yet.' : `No names match “${wanted}”.`}
			</Command.Empty>
		{/if}
		{#each found as each (each.id)}
			<Command.Item value={each.id} onSelect={() => go(each.id)}>
				<FoundName found={each} {typed} />
			</Command.Item>
		{/each}
	</Command.List>
</Command.Dialog>
