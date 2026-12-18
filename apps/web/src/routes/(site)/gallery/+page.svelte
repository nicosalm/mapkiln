<!--
	The gallery (PLAN D86, D94, D101): the worlds their owners have listed, as cards ranked Hot or
	New, each opening its live view at its own address, with an upvote for anyone signed in who is
	not in it. It is headed as a page to work in is (D115), so its cards begin near the top.
-->
<script lang="ts">
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { GALLERY_PATH, pageTitle, SITE_COLUMN } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { FIRST_SCREEN_CARDS, GALLERY_ORDER_LABELS, GALLERY_ORDERS, isGalleryOrder, voteForWorld } from '#lib/gallery/gallery.js';
	import GalleryCard from '#lib/gallery/gallery-card.svelte';
	import { galleryHref } from '#lib/gallery/pages.js';
	import { cloudContext } from '#lib/worlds/cloud.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const signIn = $derived(accountSession.status === 'signed-in' ? undefined : signInHref(page.url));

	function voteFor(worldId: string) {
		return async (up: boolean) => {
			const client = cloudContext()?.client;
			if (!client) throw new Error('No cloud to vote in');
			return voteForWorld(client, worldId, up);
		};
	}
</script>

<svelte:head>
	<title>{pageTitle(GALLERY_PATH)}</title>
</svelte:head>

<PageHead title="Gallery">
	{#snippet actions()}
		<ToggleGroup.Root
			type="single"
			variant="outline"
			value={data.order}
			onValueChange={(value) => {
				if (isGalleryOrder(value)) void goto(galleryHref(value), { reset: false });
			}}
			aria-label="Sort by"
		>
			{#each GALLERY_ORDERS as order (order)}
				<ToggleGroup.Item value={order}>{GALLERY_ORDER_LABELS[order]}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	{/snippet}
	Worlds people have made in MapKiln and chosen to share. Sign in to vote for the ones you like.
</PageHead>

<div class="{SITE_COLUMN} flex flex-col gap-10 py-8">
	{#if data.cards.length > 0}
		<!-- One column is said outright: a column left to size itself takes a card's picture at its own width, past a phone's edge. -->
		<ul class="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3" aria-label="Listed worlds">
			{#each data.cards as { card, mark }, i (card.id)}
				<GalleryCard {card} {mark} signInHref={signIn} vote={voteFor(card.id)} eager={i < FIRST_SCREEN_CARDS} />
			{/each}
		</ul>
	{:else}
		<p class="text-fg-muted">{data.page > 0 ? 'There are no more worlds.' : 'No worlds are listed yet.'}</p>
	{/if}

	{#if data.page > 0 || data.more}
		<nav aria-label="Pages" class="flex gap-2">
			{#if data.page > 0}
				<Button variant="outline" href={galleryHref(data.order, data.page - 1)}>Previous</Button>
			{/if}
			{#if data.more}
				<Button variant="outline" href={galleryHref(data.order, data.page + 1)}>Next</Button>
			{/if}
		</nav>
	{/if}

	<section aria-labelledby="listing" class="grid gap-6 border-t pt-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
		<h2 id="listing" class={H2}>Listing a world</h2>
		<div class="flex flex-col gap-4">
			<p class="text-fg text-lg leading-relaxed text-pretty">
				Any world you own can be listed here from its share settings. Listing shows the whole world to everyone who opens it,
				with your display name beside it, and you can take it out of the gallery at any time. You keep every right to your map.
			</p>
		</div>
	</section>
</div>
