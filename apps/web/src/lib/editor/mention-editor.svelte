<!--
	Writing a named thing's description: its own words, and other named things mentioned by
	typing @ and choosing among the names that hold what follows it. A mention is set in the
	words whole, as the thing's name, and goes as one when deleted. It is one field of a form, which
	hears every change and saves it: Enter asks for that, and Shift Enter starts a new line.
-->
<script lang="ts">
	import type { DescriptionPart } from '@map/doc';
	import { Portal } from 'bits-ui';
	import { untrack } from 'svelte';
	import type { CommandRootApi } from '#lib/components/ui/command/command.svelte';
	import * as Command from '#lib/components/ui/command/index.js';
	import { FLAT_FOCUS, PANEL } from '../styles/surfaces.js';
	import { otherNameOf } from './details';
	import type { Editor } from './editor.svelte';
	import { findNames } from './find';
	import FoundName from './found-name.svelte';
	import { capitalized } from './names';
	import { byText } from './text-order';

	let {
		editor,
		entityId,
		value,
		label,
		onsave,
		onchange,
	}: {
		editor: Editor;
		/** The thing described, which is not offered to mention itself. */
		entityId: string;
		value: readonly DescriptionPart[];
		label: string;
		/** Asks the form to save. */
		onsave: () => void;
		/** Hears every change as it is written. */
		onchange: (parts: DescriptionPart[]) => void;
	} = $props();

	/** Names offered at once, and how much may follow an @ before it is taken for words. */
	const MOST_OFFERED = 8;
	const MOST_TYPED = 40;
	/** The picker opens this far from the line it was asked for on, and stays this far inside the window. */
	const PICKER_GAP_PX = 4;
	const CHIP =
		'bg-muted text-primary rounded-sm px-0.5 font-medium whitespace-nowrap';
	const listId = $props.id();

	let field = $state<HTMLDivElement>();
	/** What follows the @ being typed, while names are offered for it; and where that @ is. */
	let typed = $state<string>();
	let sign: { node: Text; at: number } | undefined;
	/** The line the @ stands on, in the window: the picker opens under it, or over it where the window ends. */
	let line = $state({ left: 0, top: 0, bottom: 0 });
	let pickerWidth = $state(0);
	let pickerHeight = $state(0);
	const pickerLeft = $derived(
		Math.min(Math.max(line.left, PICKER_GAP_PX), window.innerWidth - pickerWidth - PICKER_GAP_PX),
	);
	const pickerTop = $derived(
		line.bottom + PICKER_GAP_PX + pickerHeight <= window.innerHeight - PICKER_GAP_PX
			? line.bottom + PICKER_GAP_PX
			: line.top - PICKER_GAP_PX - pickerHeight,
	);
	let list = $state<CommandRootApi | null>(null);
	let chosen = $state('');

	const mentionable = $derived(
		editor.entities
			.filter((entity) => entity.id !== entityId)
			.map((entity) => ({
				id: entity.id,
				name: entity.name,
				otherName: otherNameOf(editor.content, entity),
				noun: capitalized(editor.nounOfEntity(entity)),
			})),
	);
	const offered = $derived.by(() => {
		if (typed === undefined) return [];
		if (typed.trim().length > 0) return findNames(typed, mentionable, MOST_OFFERED);
		return [...mentionable]
			.sort((a, b) => byText(a.name, b.name))
			.slice(0, MOST_OFFERED);
	});

	const offeredIds = $derived(offered.map(({ id }) => id).join());
	$effect(() => {
		// Back to the first only for other names, not for the same ones read again after an edit to the world.
		offeredIds;
		chosen = untrack(() => offered[0]?.id ?? '');
	});

	/** Whether names are offered now, and the one the arrows are on: said of the field, which keeps the keyboard. */
	const offering = $derived(typed !== undefined && offered.length > 0);
	const optionId = (id: string) => `${listId}-${id}`;

	/** A mention as it stands in the words: the thing's name, whole, holding its id. */
	function chip(id: string, name: string): HTMLSpanElement {
		const span = document.createElement('span');
		span.contentEditable = 'false';
		span.dataset.mention = id;
		span.dataset.name = name;
		span.className = CHIP;
		span.textContent = editor.entity(id)?.name ?? name;
		return span;
	}

	/**
	 * Sets the words written so far in the field, with the caret after them. An attachment runs
	 * again when what it read changes: this one reads nothing, so it never takes the keyboard back.
	 */
	function fill(node: HTMLDivElement): void {
		node.replaceChildren(
			...untrack(() =>
				value.map((part) =>
					'text' in part ? document.createTextNode(part.text) : chip(part.mention, part.name),
				),
			),
		);
		node.focus();
		const caret = document.createRange();
		caret.selectNodeContents(node);
		caret.collapse(false);
		window.getSelection()?.removeAllRanges();
		window.getSelection()?.addRange(caret);
	}

	/** The words in the field, its mentions by the names their things bear now. */
	function partsOf(root: Node): DescriptionPart[] {
		const parts: DescriptionPart[] = [];
		const walk = (node: Node) => {
			for (const child of node.childNodes) {
				if (child.nodeType === Node.TEXT_NODE) {
					const text = child.textContent ?? '';
					if (text.length > 0) parts.push({ text });
				} else if (child instanceof HTMLElement) {
					const id = child.dataset.mention;
					if (id) {
						const name = editor.entity(id)?.name ?? child.dataset.name ?? child.textContent ?? '';
						parts.push({ mention: id, name });
					} else if (child.tagName === 'BR') parts.push({ text: '\n' });
					else {
						// A block the browser made of a new line stands for that line.
						if (parts.length > 0 && child.tagName !== 'SPAN') parts.push({ text: '\n' });
						walk(child);
					}
				}
			}
		};
		walk(root);
		return parts;
	}

	/** Puts text in at the caret, as typing would. */
	function insert(text: string): void {
		document.execCommand('insertText', false, text);
		changed();
	}

	/** Whether an @ is being typed before the caret: offers names for what follows it, or none. */
	function look(): void {
		const range = window.getSelection()?.rangeCount ? window.getSelection()?.getRangeAt(0) : undefined;
		const node = range?.startContainer;
		if (!range?.collapsed || !(node instanceof Text) || !field?.contains(node)) {
			typed = undefined;
			return;
		}
		const before = (node.textContent ?? '').slice(0, range.startOffset);
		const at = before.lastIndexOf('@');
		const after = at < 0 ? '' : before.slice(at + 1);
		const opens =
			at >= 0 &&
			(at === 0 || /\s/.test(before[at - 1] ?? '')) &&
			after.length <= MOST_TYPED &&
			!after.includes('\n');
		if (!opens) {
			typed = undefined;
			return;
		}
		sign = { node, at };
		typed = after;
		const from = document.createRange();
		from.setStart(node, at);
		from.setEnd(node, at + 1);
		const { left, top, bottom } = from.getBoundingClientRect();
		line = { left, top, bottom };
	}

	/** Sets the chosen thing in the words in place of the @ and what follows it. */
	function mention(id: string): void {
		const thing = mentionable.find((each) => each.id === id);
		if (!thing || !sign || typed === undefined) return;
		const range = document.createRange();
		range.setStart(sign.node, sign.at);
		range.setEnd(sign.node, Math.min(sign.node.length, sign.at + 1 + typed.length));
		range.deleteContents();
		const space = document.createTextNode(' ');
		range.insertNode(space);
		range.insertNode(chip(thing.id, thing.name));
		const caret = document.createRange();
		caret.setStartAfter(space);
		caret.collapse(true);
		window.getSelection()?.removeAllRanges();
		window.getSelection()?.addRange(caret);
		typed = undefined;
		sign = undefined;
		changed();
	}

	function onkeydown(event: KeyboardEvent): void {
		if (offering) {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				event.stopPropagation();
				list?.updateSelectedByItem(event.key === 'ArrowDown' ? 1 : -1);
				return;
			}
			if (event.key === 'Enter' || event.key === 'Tab') {
				event.preventDefault();
				event.stopPropagation();
				mention(chosen || (offered[0]?.id ?? ''));
				return;
			}
		}
		if (event.key === 'Escape' && typed !== undefined) {
			event.preventDefault();
			event.stopPropagation();
			typed = undefined;
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			event.stopPropagation();
			if (event.shiftKey) insert('\n');
			else onsave();
		}
	}

	function onpaste(event: ClipboardEvent): void {
		event.preventDefault();
		insert(event.clipboardData?.getData('text/plain') ?? '');
	}

	/** Tells a form that holds the description what it now says. */
	function changed(): void {
		if (field) onchange(partsOf(field));
	}
</script>

<div class="relative">
	<div
		bind:this={field}
		{@attach fill}
		role="textbox"
		tabindex="0"
		aria-label={label}
		aria-multiline="true"
		aria-autocomplete="list"
		aria-haspopup="listbox"
		aria-controls={offering ? listId : undefined}
		aria-activedescendant={offering && chosen ? optionId(chosen) : undefined}
		contenteditable="true"
		class="bg-surface border-border-strong inset-shadow-field {FLAT_FOCUS} -mx-[calc(--spacing(2)+1px)] -mt-[calc(--spacing(1.5)+1px)] min-h-16 rounded-lg border px-2 py-1.5 whitespace-pre-wrap break-words outline-none"
		data-slot="description-field"
		{onkeydown}
		oninput={() => {
			look();
			changed();
		}}
		onkeyup={(event) => {
			if (event.key.startsWith('Arrow') && typed === undefined) look();
		}}
		onclick={look}
		{onpaste}
	></div>
	{#if offering}
		<!-- Over everything, so nothing round the field clips it or is scrolled by it; a press here keeps
		     the field's keyboard, so choosing a name leaves the words being written. -->
		<Portal>
		<div
			class="{PANEL} fixed z-50 w-64"
			style:left="{pickerLeft}px"
			style:top="{pickerTop}px"
			bind:clientWidth={pickerWidth}
			bind:clientHeight={pickerHeight}
			onpointerdown={(event) => event.preventDefault()}
			role="presentation"
		>
			<Command.Root bind:api={list} bind:value={chosen} shouldFilter={false} label="Names to mention">
				<Command.List id={listId}>
					{#each offered as each (each.id)}
						<Command.Item id={optionId(each.id)} value={each.id} onSelect={() => mention(each.id)}>
							<FoundName found={each} typed={typed ?? ''} />
						</Command.Item>
					{/each}
				</Command.List>
			</Command.Root>
		</div>
		</Portal>
	{/if}
</div>
