<!--
	How the world's map looks, in one menu in the top bar: the style it is drawn in (PLAN D62), each
	shown by its own paper and water in the color scheme on screen; the typeface its names are set
	in (D82), each shown by an "Aa" drawn from its own face; and what is shown on the sheet a print
	is laid on (M6), the frame, the title, the north arrow and the scale bar. Each choice is one
	undo step, and the menu stays open while they are made, so the map behind shows each.
-->
<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import type { SheetPart } from '@map/engine';
	import { STYLE_PACKS } from '@map/packs';
	import type { Face, Typeface } from '@map/text';
	import { TYPEFACES } from '@map/text';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { shownScheme } from '../theme/scheme';
	import type { Editor } from './editor.svelte';
	import { face } from './faces';
	import MenuButton from './menu-button.svelte';
	import { MENU_PARTS, PART_LABELS, TYPEFACE_NAMES } from './style-parts';
	import SubtitleDialog from './subtitle-dialog.svelte';
	import { faceMark } from './typeface-mark';

	let { editor }: { editor: Editor } = $props();

	/** The letters each typeface is shown by. */
	const SHOWN = 'Aa';

	const scheme = $derived(shownScheme());

	/** Each typeface's regular face, once read: what its letters are drawn from. */
	let faces = $state<Partial<Record<Typeface, Face>>>({});
	let asked = false;

	/** The faces are read when the menu first opens: until then nothing shows them. */
	function readFaces(): void {
		if (asked) return;
		asked = true;
		for (const typeface of TYPEFACES) {
			face(typeface, 'regular').then(
				(read) => {
					faces = { ...faces, [typeface]: read };
				},
				() => {
					// Until it is read, its item shows the letters in the page's own face.
				},
			);
		}
	}

	const marks = $derived(
		Object.fromEntries(
			TYPEFACES.map((typeface) => {
				const read = faces[typeface];
				return [typeface, read ? faceMark(read, SHOWN) : undefined];
			}),
		),
	);

	function setTypeface(value: string): void {
		const chosen = TYPEFACES.find((typeface) => typeface === value);
		if (chosen) editor.setTypeface(chosen);
	}

	let subtitling = $state(false);

	function showPart(part: SheetPart, shown: boolean): void {
		// A subtitle is typed before it is shown: there is nothing to show until it says something.
		if (part === 'subtitle' && shown && !editor.subtitle) {
			subtitling = true;
			return;
		}
		const now = new Set(editor.sheet);
		if (shown) now.add(part);
		else now.delete(part);
		editor.setSheet([...now]);
	}
</script>

<MenuButton label="Style" icon={PaletteIcon} labelled onopen={readFaces}>
	<DropdownMenu.RadioGroup aria-label="Style" value={editor.style.id} onValueChange={(id) => editor.setStyle(id)}>
		{#each STYLE_PACKS as style (style.id)}
			{@const colors = style.palette[scheme]}
			<DropdownMenu.RadioItem value={style.id}>
				<svg viewBox="0 0 16 12" class="h-3 w-4" aria-hidden="true" data-style-swatch={style.id}>
					<path d="M0.5 7.5 Q4 5.5 8 7.5 T15.5 7.5 V9.5 Q15.5 11.5 13.5 11.5 H2.5 Q0.5 11.5 0.5 9.5 Z" fill={colors[style.terrain.water.shallow]} />
					<path d="M0.5 7.5 Q4 5.5 8 7.5 T15.5 7.5 V2.5 Q15.5 0.5 13.5 0.5 H2.5 Q0.5 0.5 0.5 2.5 Z" fill={colors.paper} />
					<rect x="0.5" y="0.5" width="15" height="11" rx="2" fill="none" class="stroke-border" />
				</svg>
				{style.name}
			</DropdownMenu.RadioItem>
		{/each}
	</DropdownMenu.RadioGroup>
	<DropdownMenu.Separator />
	<DropdownMenu.RadioGroup value={editor.typeface} onValueChange={setTypeface}>
		<DropdownMenu.GroupHeading>Typeface</DropdownMenu.GroupHeading>
		{#each TYPEFACES as typeface (typeface)}
			{@const mark = marks[typeface]}
			<DropdownMenu.RadioItem value={typeface}>
				<!-- As wide as a style's swatch, so the names below one another start alike. -->
				<span class="flex w-4 justify-center">
					{#if mark}
						<svg viewBox={mark.viewBox} class="h-3 w-auto" aria-hidden="true" data-typeface-mark={typeface}>
							<path d={mark.d} fill="currentColor" />
						</svg>
					{:else}
						<span class="text-xs" aria-hidden="true">{SHOWN}</span>
					{/if}
				</span>
				{TYPEFACE_NAMES[typeface]}
			</DropdownMenu.RadioItem>
		{/each}
	</DropdownMenu.RadioGroup>
	<DropdownMenu.Separator />
	<DropdownMenu.Group>
		<DropdownMenu.GroupHeading>Decorations</DropdownMenu.GroupHeading>
		{#each MENU_PARTS as part (part)}
			{#if part === 'subtitle'}
				<!-- The subtitle has words of its own as well, so it opens a submenu that shows it and edits it, in one row. -->
				{@const shown = editor.sheet.includes(part)}
				<DropdownMenu.Sub>
					<!-- Its check stands where every decoration's does (the checkbox item's indicator), its arrow beside it. -->
					<DropdownMenu.SubTrigger class="relative pr-8" aria-label={shown ? `${PART_LABELS[part]}, shown` : PART_LABELS[part]}>
						{PART_LABELS[part]}
						{#if shown}
							<span class="pointer-events-none absolute right-2 flex items-center justify-center" aria-hidden="true"><CheckIcon /></span>
						{/if}
					</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent>
						<DropdownMenu.CheckboxItem checked={shown} onCheckedChange={(next) => showPart(part, next)}>Show subtitle</DropdownMenu.CheckboxItem>
						<DropdownMenu.Item onSelect={() => (subtitling = true)}>Edit subtitle...</DropdownMenu.Item>
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
			{:else}
				<DropdownMenu.CheckboxItem checked={editor.sheet.includes(part)} onCheckedChange={(shown) => showPart(part, shown)}>
					{PART_LABELS[part]}
				</DropdownMenu.CheckboxItem>
			{/if}
		{/each}
	</DropdownMenu.Group>
</MenuButton>

<SubtitleDialog {editor} bind:open={subtitling} />
