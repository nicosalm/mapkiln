<!--
	The world's name in the editor's bar. Whoever may change the world renames it where it is read
	(naming is pointing): a click makes the name a field, Enter or leaving the field gives what
	was typed, and Escape gives it up. A name emptied stays as it was. Where the world also has a
	description to set, for the gallery and its link, the name opens a menu of Rename and Edit
	description. The subtitle is part of the map, so it is set from the Style panel.
-->
<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { tick } from 'svelte';
	import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Input } from '../components/ui/input/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { MENU_WIDTH } from '../styles/surfaces.js';

	let {
		name,
		onrename,
		ondescribe,
	}: {
		name: string;
		/** Absent where the person may not rename the world. */
		onrename?: (name: string) => void;
		/** Opens the description's dialog; absent for a world with none to set, a guest's. */
		ondescribe?: () => void;
	} = $props();

	const menu = $derived(onrename !== undefined && ondescribe !== undefined);

	const HEADING = 'min-w-0 text-sm font-semibold tracking-tight';
	const RENAME = 'Rename';
	/** The field is as wide as what is typed, in the width of a digit, between these, with room for the next letter. */
	const FIELD_MIN_CH = 12;
	const FIELD_MAX_CH = 40;
	const FIELD_SLACK_CH = 3;

	/** What is typed while the world is renamed. */
	let typed = $state<string>();
	let field = $state<HTMLInputElement | null>(null);
	let button = $state<HTMLButtonElement | null>(null);
	const hintId = $props.id();

	const fieldCh = $derived(Math.min(FIELD_MAX_CH, Math.max(FIELD_MIN_CH, (typed ?? '').length)) + FIELD_SLACK_CH);

	function start(): void {
		typed = name;
		void tick().then(() => {
			field?.focus();
			field?.select();
		});
	}

	function give(): void {
		if (typed === undefined) return;
		const given = typed.trim();
		typed = undefined;
		if (given !== '' && given !== name) onrename?.(given);
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' && event.key !== 'Escape') return;
		event.preventDefault();
		if (event.key === 'Enter') give();
		else typed = undefined;
		// The keyboard goes back to the name it was on.
		void tick().then(() => button?.focus());
	}
</script>

{#if typed !== undefined}
	<Input
		bind:ref={field}
		bind:value={typed}
		maxlength={WORLD_NAME_MAX_LENGTH}
		autocomplete="off"
		spellcheck={false}
		aria-label="World name"
		class="h-7 max-w-full px-1.5 text-sm font-semibold tracking-tight md:text-sm"
		style="width: {fieldCh}ch"
		{onkeydown}
		onblur={give}
	/>
{:else if menu}
	<h1 class="{HEADING} flex">
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<button
						{...props}
						bind:this={button}
						type="button"
						class="hover:bg-muted focus-visible:ring-focus-ring/50 flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 outline-none focus-visible:ring-3"
					>
						<span class="truncate">{name}</span>
						<ChevronDownIcon class="text-fg-muted size-3.5 shrink-0" aria-hidden="true" />
					</button>
				{/snippet}
			</DropdownMenu.Trigger>
			<!-- Renaming keeps the keyboard in its field, not on the name the menu came from. -->
			<DropdownMenu.Content
				align="start"
				class={MENU_WIDTH}
				onCloseAutoFocus={(event) => {
					if (typed !== undefined) event.preventDefault();
				}}
			>
				<DropdownMenu.Item onSelect={start}>{RENAME}</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={ondescribe}>Edit description...</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</h1>
{:else if onrename}
	<h1 class="{HEADING} flex">
		<Tooltip.Root>
			<Tooltip.Trigger>
				{#snippet child({ props })}
					<button
						{...props}
						bind:this={button}
						type="button"
						aria-describedby={hintId}
						class="hover:bg-muted focus-visible:ring-focus-ring/50 min-w-0 cursor-text truncate rounded-md px-1.5 py-1 outline-none focus-visible:ring-3"
						onclick={start}
					>
						{name}
					</button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content side="bottom">{RENAME}</Tooltip.Content>
		</Tooltip.Root>
	</h1>
	<span id={hintId} class="sr-only">{RENAME}</span>
{:else}
	<h1 class="{HEADING} truncate px-1.5">{name}</h1>
{/if}
