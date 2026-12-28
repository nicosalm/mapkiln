<!--
	A person's profile (PLAN D135): their avatar, name, username, bio and website; MapKiln staff
	for staff (D91), written out in place of the avatar's mark, or for anyone else Supporter while
	they are one; when they joined and their badges, each kind at the highest level held with the way
	to the next. That stands in a column down the left, and their listed worlds beside it, most voted
	or latest, as the gallery's cards; on a narrow page the worlds come under it. One's own profile
	leads to Account settings, where it is changed.
-->
<script lang="ts">
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import FlameIcon from '@lucide/svelte/icons/flame';
	import HeartIcon from '@lucide/svelte/icons/heart';
	import LinkIcon from '@lucide/svelte/icons/link';
	import { UNNAMED_USER } from '#lib/account/initials.js';
	import { MARK_LABELS } from '#lib/account/marks.js';
	import { ownMarks } from '#lib/account/own-marks.svelte.js';
	import { TIER_LABELS } from '#lib/account/plan.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import BadgeTile from '#lib/badges/badge-tile.svelte';
	import { earnedBadges } from '#lib/badges/badges.js';
	import Avatar from '#lib/components/account/avatar.svelte';
	import { ACCOUNT_PATH, SITE_COLUMN, tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { cardVote, FIRST_SCREEN_CARDS, GALLERY_ORDER_LABELS, GALLERY_ORDERS, isGalleryOrder } from '#lib/gallery/gallery.js';
	import GalleryCard from '#lib/gallery/gallery-card.svelte';
	import KarmaFigure from '#lib/gallery/karma-figure.svelte';
	import { GALLERY_PARAMS } from '#lib/gallery/pages.js';
	import { DEFAULT_PROFILE_ORDER, monthJoined, profileHref, websiteLabel } from '#lib/gallery/profile.js';
	import ReportPersonButton from '#lib/reports/report-person-button.svelte';
	import { TAG, WORLD_GRID } from '#lib/styles/surfaces.js';
	import { SECTION_HEADING } from '#lib/styles/type.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const profile = $derived(data.profile);
	const name = $derived(profile.name ?? UNNAMED_USER);
	const signedInId = $derived(accountSession.status === 'signed-in' ? accountSession.account?.id : undefined);
	const own = $derived(signedInId === profile.id);
	/** Staff open someone's account in the admin area, where they act on it, in place of reporting it. */
	const staffViewer = $derived(signedInId !== undefined && ownMarks.value.includes('staff'));
	const signIn = $derived(signedInId ? undefined : signInHref(page.url));
	const asked = $derived(page.url.searchParams.get(GALLERY_PARAMS.order));
	/** The order the address asks for, as the gallery's does. Both orders come with the page, so choosing one loads nothing. */
	const order = $derived(isGalleryOrder(asked) ? asked : DEFAULT_PROFILE_ORDER);
	const cards = $derived(profile.worlds[order]);
	const listed = $derived(profile.worlds.latest.length > 0);
	/** One world has no order to choose. */
	const sortable = $derived(profile.worlds.latest.length > 1);
	const badges = $derived(
		earnedBadges({
			karma: profile.karma,
			listed: profile.listedCount,
			favorite: profile.bestVotes,
			coeditors: profile.coeditors,
		}),
	);
	/** Karma stands among the facts until it earns the badge that counts it. */
	const karmaAlone = $derived(profile.karma > 0 && !badges.some((badge) => badge.kind === 'karma'));
</script>

<svelte:head>
	<title>{tabTitle(`${name} (@${profile.username})`)}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-8 pt-8 pb-6 font-sans lg:flex-row">
	<header class="flex shrink-0 flex-col gap-5 max-lg:border-b max-lg:pb-6 lg:w-72">
		<div class="flex gap-4 lg:flex-col">
			<Avatar id={profile.id} photo={profile.photo} size="lg" />
			<div class="flex min-w-0 flex-col gap-1">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<h1 class="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{name}</h1>
					{#if data.mark}
						<span class="{TAG} inline-flex items-center gap-1"><FlameIcon class="text-mark-staff size-3 fill-current" aria-hidden="true" />{MARK_LABELS[data.mark]}</span>
					{:else if profile.supporter}
						<span class="{TAG} inline-flex items-center gap-1"><HeartIcon class="text-mark-supporter size-3 fill-current" aria-hidden="true" />{TIER_LABELS.supporter}</span>
					{/if}
				</div>
				<p class="text-fg-muted text-sm">@{profile.username}</p>
			</div>
		</div>
		{#if profile.bio}<p class="max-w-prose text-sm text-pretty [overflow-wrap:anywhere]">{profile.bio}</p>{/if}
		<ul class="text-fg-muted flex flex-col gap-1.5 text-sm" aria-label="About {name}">
			{#if karmaAlone}<li><KarmaFigure value={profile.karma} unit /></li>{/if}
			{#if profile.website}
				<li>
					<a
						href={profile.website}
						target="_blank"
						rel="nofollow ugc noopener noreferrer"
						class="focus-visible:ring-focus-ring/50 hover:text-fg flex w-fit max-w-full items-center gap-1.5 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
					>
						<LinkIcon class="size-3.5 shrink-0" aria-hidden="true" /><span class="truncate">{websiteLabel(profile.website)}</span>
					</a>
				</li>
			{/if}
			<li class="flex items-center gap-1.5">
				<CalendarIcon class="size-3.5 shrink-0" aria-hidden="true" />Joined {monthJoined(profile.memberSinceMs)}
			</li>
		</ul>
		{#if own}
			<Button variant="outline" class="w-fit" href={ACCOUNT_PATH}>Account settings</Button>
		{:else if staffViewer}
			<Button variant="outline" class="w-fit" href="/admin/accounts/{profile.id}">Open in admin</Button>
		{/if}
		{#if badges.length > 0}
			<ul class="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-5 lg:grid-cols-1" aria-label="Badges">
				{#each badges as badge (badge.kind)}
					<li><BadgeTile {badge} /></li>
				{/each}
			</ul>
		{/if}
		{#if signedInId && !own && !staffViewer}<ReportPersonButton accountId={profile.id} {name} />{/if}
	</header>

	<section aria-labelledby="listed-worlds" class="flex min-w-0 flex-1 flex-col gap-4">
		<div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<h2 id="listed-worlds" class={SECTION_HEADING}>Listed worlds</h2>
			{#if sortable}
				<ToggleGroup.Root
					type="single"
					variant="outline"
					value={order}
					onValueChange={(value) => {
						if (isGalleryOrder(value)) void goto(profileHref(profile.username, value), { reset: false });
					}}
					aria-label="Sort by"
				>
					{#each GALLERY_ORDERS as choice (choice)}
						<ToggleGroup.Item value={choice}>{GALLERY_ORDER_LABELS[choice]}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			{/if}
		</div>
		{#if listed}
			<ul class={WORLD_GRID} aria-label="{GALLERY_ORDER_LABELS[order]} worlds">
				{#each cards as card, i (card.id)}
					<GalleryCard
						{card}
						mark={data.mark}
						signInHref={signIn}
						vote={cardVote(card.id)}
						eager={i < FIRST_SCREEN_CARDS}
						reportable={signedInId !== undefined && !own}
						byline={false}
					/>
				{/each}
			</ul>
		{:else}
			<p class="text-fg-muted text-sm">No worlds are listed yet.</p>
		{/if}
	</section>
</div>
