<!--
	The gallery (PLAN D86, D94, D101): the worlds their owners have listed, as cards in the order
	Latest or Popular, each opening its live view at its own address, with an upvote for anyone
	signed in who is not in it, and on a world of one's own a menu that sets its visibility. It is
	headed as a page to work in is (D115), so its cards begin near the top.
-->
<script lang="ts">
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { GALLERY_PATH, PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { FIRST_SCREEN_CARDS, GALLERY_ORDER_LABELS, GALLERY_ORDERS, isGalleryOrder, voteForWorld } from '#lib/gallery/gallery.js';
	import GalleryCard from '#lib/gallery/gallery-card.svelte';
	import { galleryHref } from '#lib/gallery/pages.js';
	import { notify } from '#lib/notify.js';
	import { PAGE_COLUMN, WORLD_GRID } from '#lib/styles/surfaces.js';
	import { cloudContext, setVisibility, type Visibility } from '#lib/worlds/cloud.js';
	import { VISIBILITY_LABELS } from '#lib/worlds/visibility.js';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const H2 = 'text-2xl font-semibold tracking-tight';
	const signIn = $derived(accountSession.status === 'signed-in' ? undefined : signInHref(page.url));

	/** The person signed in, who owns some cards and may report the rest. */
	const ownerId = $derived(accountSession.status === 'signed-in' ? accountSession.account?.id : undefined);

	/** Takes a world of one's own out of the gallery, to be shared by link or kept private. */
	function visibilityOf(worldId: string, name: string) {
		return async (visibility: Visibility) => {
			const client = cloudContext()?.client;
			try {
				if (!client) throw new Error('No cloud to change the world in');
				await setVisibility(client, worldId, visibility);
			} catch {
				notify.error('Could not change the visibility', { description: 'Try again.' });
				return;
			}
			notify.success(`${name} is now ${VISIBILITY_LABELS[visibility].toLowerCase()}`);
			await invalidateAll();
		};
	}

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

<PageHead title={PUBLIC_PAGE_WORDS[GALLERY_PATH].name}>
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
</PageHead>

<div class={PAGE_COLUMN}>
	{#if data.cards.length > 0}
		<ul class={WORLD_GRID} aria-label="Listed worlds">
			{#each data.cards as { card, mark }, i (card.id)}
				<GalleryCard
					{card}
					{mark}
					signInHref={signIn}
					vote={voteFor(card.id)}
					eager={i < FIRST_SCREEN_CARDS}
					onvisibility={card.owner.id === ownerId ? visibilityOf(card.id, card.name) : undefined}
					reportable={ownerId !== undefined && card.owner.id !== ownerId}
				/>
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

	<section aria-labelledby="listing" class="mt-6 grid gap-6 border-t pt-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
		<h2 id="listing" class={H2}>Listing a world</h2>
		<div class="flex flex-col gap-4">
			<p class="text-fg text-lg leading-relaxed text-pretty">
				Any world you own can be listed here from its share settings. Listing shows the whole world to everyone who opens it,
				with your display name beside it, and you can take it out of the gallery at any time. You keep every right to your map.
			</p>
		</div>
	</section>
</div>
