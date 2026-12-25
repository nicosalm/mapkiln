<!--
	Makes a realm's flag (PLAN D160), over the whole of its Details: the flag large on the left, and on the
	right its layout, its colors and its symbol. Its first color is the realm's own, the one its land, its
	border and its pieces are shown in, unless the flag is given another. Layouts come first and symbols
	last, as most flags are told by their bars. It is part of the Details being edited, and saved with them.
-->
<script lang="ts">
	import DicesIcon from '@lucide/svelte/icons/dices';
	import type { FlagColor } from '@map/doc';
	import { FLAG_SYMBOL_GROUPS } from '@map/packs';
	import { FLAG_ARRANGEMENTS, FLAG_LAYOUT_GROUPS, FLAG_LAYOUTS, type FlagLayoutGroup, flagLayout, stampSymbol, symbolLine } from '@map/scene';
	import { Button } from '../components/ui/button/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import { PANEL_GROUP } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import { shownScheme } from '../theme/scheme';
	import type { Editor } from './editor.svelte';
	import FlagColors, { type Part } from './flag-colors.svelte';
	import FlagPicture from './flag-picture.svelte';
	import {
		type FlagLook,
		firstOf,
		flagColorHex,
		flagColors,
		isSeenOn,
		LAYOUT_GROUP_LABELS,
		layoutGroupOf,
		layoutsOf,
		PLAIN_FLAG,
		randomLook,
		rgbOfHex,
		type SymbolArtOf,
		symbolArt,
		symbolColorFor,
		symbolGroupOf,
		withFirst,
	} from './flags';
	import PictureChoice from './picture-choice.svelte';
	import PixelPicture from './pixel-picture.svelte';

	let {
		editor,
		name,
		look = $bindable(),
	}: {
		editor: Editor;
		/** What the realm is called. */
		name: string;
		look: FlagLook;
	} = $props();

	const id = $props.id();
	const NO_SYMBOL = 'none';
	const LARGE = 4;
	const SMALL = 0.5;
	/** The tile a symbol is shown on: a little larger than the largest of them. */
	const TILE = { width: 56, height: 52 } as const;
	const HEADING = `text-fg-muted ${EYEBROW}`;
	const TILES = 'grid w-full grid-cols-6 items-stretch';

	const style = $derived(editor.sceneStyle);
	const scheme = $derived(shownScheme());
	const layout = $derived(flagLayout(look.flag.layout));
	const symbol = $derived(look.flag.symbol);

	let layoutGroup = $state<FlagLayoutGroup>(layoutGroupOf(look.flag));
	let symbolGroup = $state(symbolGroupOf(look.flag.symbol?.id));
	/** Whether the symbol's color was chosen: until it is, it follows the flag's, so it is always seen. */
	let symbolColorChosen = $state(look.flag.symbol !== undefined);

	let artOf = $state.raw<SymbolArtOf>();
	symbolArt().then(
		(read) => {
			artOf = read;
		},
		(error: unknown) => console.error('The flags’ symbols could not be read', error),
	);

	/** Takes up a change, the symbol's color with it where that follows the rest. */
	function change(next: FlagLook): void {
		const { symbol: borne } = next.flag;
		look =
			borne && !symbolColorChosen
				? { ...next, flag: { ...next.flag, symbol: { ...borne, color: symbolColorFor(next, style) } } }
				: next;
	}

	const withFlag = (part: Partial<FlagLook['flag']>): FlagLook => ({ ...look, flag: { ...look.flag, ...part } });

	function setSymbol(value: string): void {
		if (!value) return;
		if (value === NO_SYMBOL) {
			const { symbol: _, ...bare } = look.flag;
			symbolColorChosen = false;
			change({ ...look, flag: bare });
			return;
		}
		const { color, arrangement } = symbol ?? { color: 'white' as FlagColor, arrangement: 'one' };
		change(withFlag({ symbol: { id: value, color, arrangement } }));
	}

	/** The colors this flag shows. */
	const parts = $derived<{ part: Part; color: FlagColor }[]>([
		{ part: 'first', color: firstOf(look) },
		...(layout.colors > 1 ? [{ part: 'second' as const, color: look.flag.second }] : []),
		...(layout.colors > 2 ? [{ part: 'third' as const, color: look.flag.third }] : []),
		...(symbol ? [{ part: 'symbol' as const, color: symbol.color }] : []),
	]);

	function paint(part: Part, color: FlagColor): void {
		if (part === 'first') change(withFirst(look, color));
		else if (part !== 'symbol') change(withFlag({ [part]: color }));
		else if (symbol) {
			symbolColorChosen = true;
			change(withFlag({ symbol: { ...symbol, color } }));
		}
	}

	function randomize(): void {
		symbolColorChosen = false;
		look = randomLook(look, style);
		layoutGroup = layoutGroupOf(look.flag);
		if (look.flag.symbol) symbolGroup = symbolGroupOf(look.flag.symbol.id);
	}

	/** What the symbols' tiles show them in: what this flag's is or would be in, where it is seen on its first color. */
	const tileInk = $derived.by(() => {
		const field = firstOf(look);
		const own = symbol?.color ?? symbolColorFor(look, style);
		return isSeenOn(own, field, style) ? own : symbolColorFor(withFlag({ layout: PLAIN_FLAG.layout }), style);
	});

	const tileFieldHex = $derived(flagColorHex(firstOf(look), style, scheme));
	const tileInkHex = $derived(flagColorHex(tileInk, style, scheme));

	/** A symbol on the flag's first color, as its tile shows it: drawn again only for another of its two colors. */
	function symbolTile(symbolId: string): Uint8ClampedArray<ArrayBuffer> {
		const pixels = new Uint8ClampedArray(TILE.width * TILE.height * 4);
		const field = rgbOfHex(tileFieldHex);
		const ink = rgbOfHex(tileInkHex);
		const line = symbolLine(ink);
		const put = (x: number, y: number, rgb: readonly number[]) => {
			pixels.set([...rgb, 255], (y * TILE.width + x) * 4);
		};
		for (let y = 0; y < TILE.height; y++) for (let x = 0; x < TILE.width; x++) put(x, y, field);
		const art = artOf?.(symbolId);
		if (art) stampSymbol(art.large, TILE.width / 2, TILE.height / 2, (x, y, isLine) => put(x, y, isLine ? line : ink));
		return pixels;
	}

	const symbolsShown = $derived(FLAG_SYMBOL_GROUPS.find((group) => group.id === symbolGroup)?.symbols ?? []);
	const layoutsShown = $derived(layoutsOf(layoutGroup));
</script>

{#snippet kinds(label: string, offered: readonly { id: string; label: string }[], chosen: string, choose: (id: string) => void)}
	<ToggleGroup.Root
		type="single"
		size="sm"
		aria-label={label}
		class="flex-wrap justify-start"
		bind:value={
			() => chosen,
			(value) => {
				if (value) choose(value);
			}
		}
	>
		{#each offered as each (each.id)}
			<ToggleGroup.Item value={each.id} class="px-2! text-sm">{each.label}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
{/snippet}

<div class="grid min-h-0 flex-1 overflow-y-auto @3xl:grid-cols-[minmax(0,1fr)_28rem] @5xl:grid-cols-[minmax(0,1fr)_32rem] @3xl:overflow-hidden" data-slot="flag-maker">
	<div class="bg-surface-sunken flex items-center justify-center gap-4 p-6 @3xl:flex-col @max-3xl:sticky @max-3xl:top-0 @max-3xl:z-10 @max-3xl:border-b @max-3xl:p-3 @3xl:border-r">
		<FlagPicture {look} {style} scale={LARGE} cloth label={`Flag of ${name}`} class="@max-5xl:h-48! @max-5xl:w-72! @max-3xl:h-32! @max-3xl:w-48!" />
		<Button variant="outline" size="sm" onclick={randomize}><DicesIcon />Randomize</Button>
	</div>
	<div class="flex min-w-0 flex-col gap-8 p-6 @3xl:overflow-y-auto @3xl:[scrollbar-gutter:stable]">
		<section aria-labelledby="{id}-layout" class={PANEL_GROUP}>
			<h3 id="{id}-layout" class={HEADING}>Layout</h3>
			{@render kinds(
				'Kind of layout',
				FLAG_LAYOUT_GROUPS.map((group) => ({ id: group, label: LAYOUT_GROUP_LABELS[group] })),
				layoutGroup,
				(group) => (layoutGroup = FLAG_LAYOUT_GROUPS.find((each) => each === group) ?? layoutGroup),
			)}
			<ToggleGroup.Root
				type="single"
				variant="outline"
				spacing={1.5}
				aria-labelledby="{id}-layout"
				class={TILES}
				bind:value={
					() => look.flag.layout,
					(value) => {
						if (FLAG_LAYOUTS.some((each) => each.id === value)) change(withFlag({ layout: value }));
					}
				}
			>
				{#each layoutsShown as each (each.id)}
					<PictureChoice value={each.id} label={each.label}>
						<FlagPicture look={{ color: look.color, flag: { layout: each.id, first: look.flag.first, second: look.flag.second, third: look.flag.third } }} {style} scale={SMALL} class="h-auto! w-full!" />
					</PictureChoice>
				{/each}
			</ToggleGroup.Root>
		</section>

		<section aria-labelledby="{id}-colors" class={PANEL_GROUP}>
			<h3 id="{id}-colors" class={HEADING}>Colors</h3>
			<FlagColors {parts} offered={flagColors(style, scheme)} {style} labelledby="{id}-colors" onpaint={paint} />
		</section>

		<section aria-labelledby="{id}-symbol" class={PANEL_GROUP}>
			<h3 id="{id}-symbol" class={HEADING}>Symbol</h3>
			{@render kinds('Kind of symbol', FLAG_SYMBOL_GROUPS, symbolGroup, (group) => (symbolGroup = group))}
			<ToggleGroup.Root
				type="single"
				variant="outline"
				spacing={1.5}
				aria-labelledby="{id}-symbol"
				class={TILES}
				bind:value={() => symbol?.id ?? NO_SYMBOL, setSymbol}
			>
				<ToggleGroup.Item value={NO_SYMBOL} class="h-auto w-full min-w-0 p-1.5!">None</ToggleGroup.Item>
				{#each symbolsShown as each (each.id)}
					<PictureChoice value={each.id} label={each.label}>
						<PixelPicture pixels={symbolTile(each.id)} width={TILE.width} height={TILE.height} class="h-auto! w-full!" />
					</PictureChoice>
				{/each}
			</ToggleGroup.Root>
		</section>

		{#if symbol}
			<section aria-labelledby="{id}-arrangement" class={PANEL_GROUP}>
				<h3 id="{id}-arrangement" class={HEADING}>Arrangement</h3>
				<ToggleGroup.Root
					type="single"
					variant="outline"
					spacing={1.5}
					aria-labelledby="{id}-arrangement"
					class={TILES}
					bind:value={
						() => symbol.arrangement,
						(value) => {
							if (value) change(withFlag({ symbol: { ...symbol, arrangement: value } }));
						}
					}
				>
					{#each FLAG_ARRANGEMENTS as each (each.id)}
						<PictureChoice value={each.id} label={each.label}>
							<FlagPicture look={{ ...look, flag: { ...look.flag, symbol: { ...symbol, arrangement: each.id } } }} {style} scale={SMALL} class="h-auto! w-full!" />
						</PictureChoice>
					{/each}
				</ToggleGroup.Root>
			</section>
		{/if}
	</div>
</div>
