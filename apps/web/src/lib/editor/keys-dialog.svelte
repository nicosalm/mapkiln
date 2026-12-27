<!--
	The editor's keys in one place (PLAN D98), in the editor's panel frame: opened by its own key
	or from beside the zoom, and closed by Escape. Where the world is only viewed it lists the keys
	that look, and none that change it.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { PANEL, PANEL_BODY, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { TEXT_LINK } from '../styles/type.js';
	import type { Editor } from './editor.svelte';
	import { KEYS_LABEL, keyGroups } from './key-list';
	import KeyList from './key-list.svelte';

	let { open = $bindable(false), editor }: { open?: boolean; editor: Editor } = $props();

	let frame = $state<HTMLElement | null>(null);
	const HELP_PATH = '/help';
	const groups = $derived(keyGroups(editor.content, !editor.readOnly));
</script>

<Dialog.Root bind:open>
	<Dialog.Content showCloseButton={false} class="{PANEL} max-h-[calc(100dvh_-_2rem)] shadow-dialog gap-0 p-0 ring-0 sm:max-w-2xl lg:max-w-5xl" bind:ref={frame} onOpenAutoFocus={(event) => {
		// To the list, not its close button, which lit up as if to be pressed.
		event.preventDefault();
		frame?.focus();
	}}>
		<div class="{PANEL_HEADER} shrink-0 pl-4">
			<Dialog.Title bar={false} class={PANEL_TITLE}>{KEYS_LABEL}</Dialog.Title>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon" aria-label="Close"><XIcon /></Button>
				{/snippet}
			</Dialog.Close>
		</div>
		<Dialog.Description class="sr-only">The editor’s keyboard shortcuts.</Dialog.Description>
		<div class="{PANEL_BODY} px-4 text-sm">
			<KeyList {groups} class="-mb-3 sm:columns-2 lg:columns-3" />
			<a
				class="{TEXT_LINK} self-start"
				href={HELP_PATH}
				target="_blank"
				rel="noopener"
			>
				Help
			</a>
		</div>
	</Dialog.Content>
</Dialog.Root>
