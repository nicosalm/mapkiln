<!--
	A listed world in the gallery (PLAN D86, D101): its picture as the server drew it, its name and
	description, its owner with their mark, and its votes. The name's link opens the world's live
	view at its own address, and stretches over the whole card for the pointer; the vote stands
	above it.
-->
<script lang="ts">
	import { mode } from 'mode-watcher';
	import type { Mark } from '../account/marks';
	import Avatar from '../components/account/avatar.svelte';
	import { cardUrl } from '../worlds/cards';
	import type { GalleryCard } from './gallery';
	import VoteButton from './vote-button.svelte';

	let {
		card,
		mark,
		signInHref,
		vote,
	}: {
		card: GalleryCard;
		mark?: Mark;
		signInHref?: string;
		vote: (up: boolean) => Promise<number>;
	} = $props();

	const UNNAMED = 'Someone without a name yet';
	const href = $derived(`/w/${card.id}`);
	/** The world's picture in the page's color scheme; none until the server has drawn one. */
	const picture = $derived(
		card.cardDrawnAtMs === undefined
			? undefined
			: cardUrl(card.id, card.cardDrawnAtMs, mode.current === 'dark' ? 'dark' : 'light'),
	);
	/** The picture that would not load: its place stays empty, as before one is drawn. */
	let failed = $state<string>();
</script>

<li class="group relative flex flex-col gap-3">
	<div class="bg-surface-sunken aspect-2/1 overflow-hidden rounded-md border">
		{#if picture && picture !== failed}
			<img
				src={picture}
				alt=""
				class="size-full object-cover"
				loading="lazy"
				decoding="async"
				draggable="false"
				onerror={() => (failed = picture)}
			/>
		{/if}
	</div>
	<div class="flex items-start justify-between gap-4">
		<div class="flex min-w-0 flex-col gap-1">
			<h2 class="truncate text-lg font-semibold">
				<a
					{href}
					class="focus-visible:after:ring-focus-ring/50 outline-none group-hover:underline after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-3"
				>
					{card.name}
				</a>
			</h2>
			{#if card.description}
				<p class="text-fg-muted line-clamp-2 text-sm">{card.description}</p>
			{/if}
			<span class="mt-1 flex min-w-0 items-center gap-2 text-sm">
				<Avatar name={card.owner.name ?? '?'} {mark} />
				<span class="truncate">{card.owner.name ?? UNNAMED}</span>
			</span>
		</div>
		<div class="relative">
			<VoteButton worldName={card.name} votes={card.votes} voted={card.voted} member={card.member} {signInHref} {vote} />
		</div>
	</div>
</li>
