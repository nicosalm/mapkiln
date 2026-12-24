<!--
	How the world's map looks, in a panel on the right, where World settings and the Outline open
	(PLAN D149): the style it is drawn in (D62), each shown by its own ground and water in the color
	scheme on screen; the typeface its names are set in (D82), each shown by an "Aa" drawn from its
	own face; and what is shown on the sheet a print is laid on (M6), the title and its subtitle,
	the compass, the scale bar, the legend and the frame. Each choice is one undo step, and the map beside
	the panel shows it at once.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { PIECE_LOOKS, type SheetPart } from '@map/engine';
	import { STYLE_PACKS, type StylePack } from '@map/packs';
	import type { Face, Typeface } from '@map/text';
	import { TYPEFACES } from '@map/text';
	import { Button } from '../components/ui/button/index.js';
	import { Switch } from '../components/ui/switch/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import { PANEL, PANEL_BODY, PANEL_DOCK, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import { shownScheme } from '../theme/scheme';
	import { cn } from '../utils.js';
	import type { Editor } from './editor.svelte';
	import { face } from './faces';
	import { capitalized } from './names';
	import { USUAL_LIGHT } from './piece-art';
	import PiecePicture from './piece-picture.svelte';
	import { MENU_PARTS, PART_LABELS, PIECE_LOOK_NAMES, TYPEFACE_NAMES } from './style-parts';
	import SubtitleDialog from './subtitle-dialog.svelte';
	import { faceMark } from './typeface-mark';

	let { editor, onclose }: { editor: Editor; onclose: () => void } = $props();

	/** The letters each typeface is shown by. */
	const SHOWN = 'Aa';
	const GROUP = 'flex flex-col gap-3';
	const HEADING = `text-fg-muted ${EYEBROW}`;
	/** A row of the panel: what it is, then its control at the row's end, as a world setting's. */
	const ROW = 'flex h-6 items-center gap-2';

	const id = $props.id();
	const scheme = $derived(shownScheme());

	/** How wet the ground a style is shown by is: between parched, a style's paper, and soaked. */
	const SWATCH_WETNESS = 0.5;

	/** A style's ground in a mild climate, as the surface mixes it. */
	function groundOf({ palette, terrain: { wet } }: StylePack): string {
		const colors = palette[scheme];
		return `color-mix(in srgb, ${colors.paper}, ${colors[wet.color]} ${wet.opacity * SWATCH_WETNESS * 100}%)`;
	}

	/** Each typeface's regular face, once read: what its letters are drawn from. */
	let faces = $state<Partial<Record<Typeface, Face>>>({});

	// Read once, when the panel first opens: until then nothing shows the faces.
	for (const typeface of TYPEFACES) {
		face(typeface, 'regular').then(
			(read) => {
				faces = { ...faces, [typeface]: read };
			},
			() => {
				// Until it is read, its row shows the letters in the page's own face.
			},
		);
	}

	const marks = $derived(
		Object.fromEntries(
			TYPEFACES.map((typeface) => {
				const read = faces[typeface];
				return [typeface, read ? faceMark(read, SHOWN) : undefined];
			}),
		),
	);

	/** One style and one typeface are always chosen: pressing the chosen one again leaves it so. */
	function setStyle(value: string): void {
		if (value) editor.setStyle(value);
	}

	function setTypeface(value: string): void {
		const chosen = TYPEFACES.find((typeface) => typeface === value);
		if (chosen) editor.setTypeface(chosen);
	}

	/** The piece each look is shown by, and how large. */
	const SHOWN_PIECE = 'knight';
	const PIECE_PX = 84;

	function setPieceLook(value: string): void {
		const chosen = PIECE_LOOKS.find((look) => look === value);
		if (chosen) editor.setPieceLook(chosen);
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

<section aria-label="Style settings" class="{PANEL} {PANEL_DOCK}" {@attach editor.docks}>
	<div class={PANEL_HEADER}>
		<h2 class={PANEL_TITLE}>Style settings</h2>
		<Button variant="ghost" size="icon" aria-label="Close style settings" onclick={onclose}>
			<XIcon />
		</Button>
	</div>
	<div class={cn(PANEL_BODY, 'gap-8')}>
		<section aria-labelledby="{id}-style" class={GROUP}>
			<h3 id="{id}-style" class={HEADING}>Map style</h3>
			<ToggleGroup.Root
				type="single"
				variant="outline"
				spacing={2}
				bind:value={() => editor.style.id, setStyle}
				aria-labelledby="{id}-style"
				class="grid w-full grid-cols-2"
			>
				{#each STYLE_PACKS as style (style.id)}
					{@const colors = style.palette[scheme]}
					<ToggleGroup.Item value={style.id} class="h-auto flex-col items-stretch gap-1.5 p-1.5">
						<!-- The style's ground over its shallow water. The frame gives the picture its size: a toggle sizes any bare icon in it. -->
						<span class="border-border-strong block aspect-2/1 overflow-hidden rounded-sm border">
							<svg viewBox="0 0 32 16" preserveAspectRatio="none" class="size-full" aria-hidden="true" data-style-swatch={style.id}>
								<rect width="32" height="16" fill={colors[style.terrain.water.shallow]} />
								<path d="M0 10 Q8 5 16 9 T32 7 V0 H0 Z" fill={groundOf(style)} />
							</svg>
						</span>
						<span class="px-0.5 text-left">{style.name}</span>
					</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
		</section>
		<section aria-labelledby="{id}-typeface" class={GROUP}>
			<h3 id="{id}-typeface" class={HEADING}>Typeface</h3>
			<ToggleGroup.Root
				type="single"
				variant="outline"
				orientation="vertical"
				bind:value={() => editor.typeface, setTypeface}
				aria-labelledby="{id}-typeface"
				class="w-full"
			>
				{#each TYPEFACES as typeface (typeface)}
					{@const mark = marks[typeface]}
					<ToggleGroup.Item value={typeface} class="justify-start gap-2">
						<span class="flex w-5 justify-center">
							{#if mark}
								<svg viewBox={mark.viewBox} class="h-3 w-auto" aria-hidden="true" data-typeface-mark={typeface}>
									<path d={mark.d} fill="currentColor" />
								</svg>
							{:else}
								<span class="text-xs" aria-hidden="true">{SHOWN}</span>
							{/if}
						</span>
						{TYPEFACE_NAMES[typeface]}
					</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
		</section>
		{#if editor.content.pieces.classes.length > 0}
			{@const light = editor.scene?.terrain.light ?? USUAL_LIGHT}
			<section aria-labelledby="{id}-pieces" class={GROUP}>
				<h3 id="{id}-pieces" class={HEADING}>{capitalized(editor.content.pieces.plural)}</h3>
				<ToggleGroup.Root
					type="single"
					variant="outline"
					spacing={2}
					bind:value={() => editor.pieceLook, setPieceLook}
					aria-labelledby="{id}-pieces"
					class="grid w-full grid-cols-2"
				>
					{#each PIECE_LOOKS as look (look)}
						<ToggleGroup.Item value={look} class="h-auto flex-col items-stretch gap-1.5 p-1.5">
							<!-- Shown on the style's own ground, as they stand on the map. -->
							<span class="border-border-strong flex h-16 items-center justify-center overflow-hidden rounded-sm border" style:background-color={groundOf(editor.style)}>
								<PiecePicture piece={{ shape: SHOWN_PIECE, look, color: 'realm-1' }} style={editor.style} {light} sidePx={PIECE_PX} />
							</span>
							<span class="px-0.5 text-left">{PIECE_LOOK_NAMES[look]}</span>
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</section>
		{/if}
		<section aria-labelledby="{id}-decorations" class={GROUP}>
			<h3 id="{id}-decorations" class={HEADING}>Decorations</h3>
			{#each MENU_PARTS as part (part)}
				<div class={ROW} data-part={part}>
					<span id="{id}-{part}" class="flex-1 text-sm">{PART_LABELS[part]}</span>
					<!-- The subtitle has words of its own as well: once it has some, they are changed from its row. -->
					{#if part === 'subtitle' && editor.subtitle}
						<Button variant="ghost" size="sm" class="h-6 px-2 text-xs" aria-label="Edit subtitle" onclick={() => (subtitling = true)}>
							Edit
						</Button>
					{/if}
					<Switch
						checked={editor.sheet.includes(part)}
						aria-labelledby="{id}-{part}"
						onCheckedChange={(shown: boolean) => showPart(part, shown)}
					/>
				</div>
			{/each}
		</section>
	</div>
</section>

<SubtitleDialog {editor} bind:open={subtitling} />
