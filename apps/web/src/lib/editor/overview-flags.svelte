<!--
	The realms' flags in the overview (PLAN D160), each by its realm's name: zoomed out, a flag tells a
	realm sooner than its letters do. A flag is part of the map as the name is: one size on it for
	every realm, edged with the halo the letters have, and it comes and goes with them. It takes no
	pointer. It stands over its name, or under it where a piece or another name is in the way there,
	and is left out where both are taken.
-->
<script lang="ts">
	import { FLAG, type LabelItem, PIECE_BODY, pieceFoot } from '@map/scene';
	import { shownScheme } from '../theme/scheme';
	import { METERS_PER_MM } from './config';
	import type { Editor } from './editor.svelte';
	import FlagPicture from './flag-picture.svelte';
	import { worldToScreen } from './view';

	let { editor, share }: { editor: Editor; /** How far the overview has come, from 0 to 1. */ share: number } = $props();

	/** How tall a flag is and how far off its name, as the style has it: the engine leaves it that room. */
	const { heightMm, gapMm } = $derived(editor.sceneStyle.labels.overview.flag);

	interface Box {
		left: number;
		top: number;
		right: number;
		bottom: number;
	}
	const meet = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

	const pxPerMm = $derived(editor.pixelsPerMeter * METERS_PER_MM);
	const scale = $derived((heightMm * pxPerMm) / FLAG.height);

	/** What a name covers of the screen, its halo with it. */
	function boxOf(label: LabelItem): Box {
		const { x, y } = editor.labelMiddle(label);
		const { minX, minY, maxX, maxY } = label.bounds;
		const px = editor.pixelsPerMeter;
		return { left: x + minX * px, top: y + minY * px, right: x + maxX * px, bottom: y + maxY * px };
	}

	/** What each piece covers of the screen, where it stands: one in a hand moves no flag until it is put down. */
	const pieces = $derived.by((): Box[] => {
		const { pieces: standing = [], terrain } = editor.scene ?? {};
		if (!terrain) return [];
		return standing.map((item) => {
			const { x, y } = worldToScreen(pieceFoot(item, terrain.liftPerM), editor.view, editor.bounds, editor.viewport);
			const { halfWidth, above, below } = PIECE_BODY[item.look];
			const side = item.sizeM * editor.pixelsPerMeter;
			return { left: x - halfWidth * side, top: y - above * side, right: x + halfWidth * side, bottom: y + below * side };
		});
	});

	const flags = $derived.by(() => {
		if (share === 0) return [];
		const names = (editor.scene?.overview ?? [])
			.map((label) => ({ id: label.provenance[0] ?? '', label, box: boxOf(label) }))
			.filter(({ id }) => !editor.hiddenLabels.has(id));
		const taken = [...names.map(({ box }) => box), ...pieces];
		const seen = new Set<string>();
		return names.flatMap(({ id, label, box }) => {
			const look = editor.flagOf(id);
			if (!look || seen.has(id)) return [];
			seen.add(id);
			const [width, height] = [FLAG.width * scale, FLAG.height * scale];
			const edge = (label.halo?.widthM ?? 0) * editor.pixelsPerMeter;
			const left = (box.left + box.right - width) / 2;
			const away = gapMm * pxPerMm + edge;
			const boxAt = (top: number) => ({ left: left - edge, top: top - edge, right: left + width + edge, bottom: top + height + edge });
			const top = [box.top - away - height, box.bottom + away].find((each) => !taken.some((other) => meet(boxAt(each), other)));
			if (top === undefined) return [];
			taken.push(boxAt(top));
			const halo = label.halo && editor.sceneStyle.palette[shownScheme()][label.halo.color];
			return [{ id, look, left, top, edge, halo }];
		});
	});
</script>

{#each flags as { id, look, left, top, edge, halo } (id)}
	<div class="pointer-events-none absolute top-0 left-0" style:transform="translate({left}px, {top}px)" style:opacity={share} aria-hidden="true" data-overview-flag={id}>
		<div style:box-shadow={halo && `0 0 0 ${edge}px ${halo}`}>
			<FlagPicture {look} style={editor.sceneStyle} {scale} />
		</div>
	</div>
{/each}
