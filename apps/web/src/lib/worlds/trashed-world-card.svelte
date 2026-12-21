<!--
	A world in the trash, on its owner's worlds page (PLAN D115): its picture, so it can be told from
	others of its name, when it was moved there and the day it is deleted permanently, and the two
	things to do with it. It cannot be opened, so it is no link.
-->
<script lang="ts">
	import { Button } from '../components/ui/button/index.js';
	import { LOCALE } from '../locale';
	import { PAGE_CARD } from '../styles/surfaces.js';
	import { relativeTime } from './relative-time';
	import { keptInTrashThrough } from './trash';
	import WorldPicture from './world-picture.svelte';

	let {
		world,
		now,
		preview,
		onrestore,
		onerase,
	}: {
		world: { name: string; deletedAt?: number };
		now: number;
		/** The address of the world's picture, in the color scheme the page is shown in. */
		preview?: string;
		onrestore: () => void;
		/** Asks to delete it permanently; the page asks the person first. */
		onerase: () => void;
	} = $props();

	const DAY = new Intl.DateTimeFormat(LOCALE, { month: 'long', day: 'numeric' });
	const movedAt = $derived(world.deletedAt ?? now);
</script>

<article class="{PAGE_CARD} flex h-full flex-col">
	<WorldPicture {preview} />
	<div class="flex flex-1 flex-col gap-3 p-4">
		<div class="flex flex-col gap-1">
			<h2 class="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{world.name}</h2>
			<p class="text-fg-muted text-xs">
				This world was moved to the trash {relativeTime(movedAt, now)}, and will be deleted permanently after {DAY.format(keptInTrashThrough(movedAt))}.
			</p>
		</div>
		<!-- Each names its world to a reader that hears the buttons one by one, after the words the button shows. -->
		<div class="mt-auto flex gap-2">
			<Button variant="outline" size="sm" aria-label="Restore, {world.name}" onclick={onrestore}>Restore</Button>
			<Button variant="ghost" size="sm" aria-label="Delete permanently, {world.name}" onclick={onerase}>Delete permanently</Button>
		</div>
	</div>
</article>
