<!--
	A listed world in the gallery (PLAN D86, D101), drawn as a world's card on the worlds page is:
	its picture as the server drew it, its name and description, its owner with their mark, their
	name leading to their profile (D135), and its votes. The world's name opens its live view at
	its own address and stretches over the whole card for the pointer; the owner's name, the vote,
	and on a world of one's own the menu that sets its visibility, or for anyone else signed in the
	report of the world and of its owner, stand above it.
-->
<script lang="ts">
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { UNNAMED_USER } from '../account/initials';
	import type { Mark } from '../account/marks';
	import ClippedText from '../components/clipped-text.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import PersonMenu from '../reports/person-menu.svelte';
	import ReportDialog from '../reports/report-dialog.svelte';
	import { MENU_WIDTH, PAGE_CARD } from '../styles/surfaces.js';
	import { shownScheme } from '../theme/scheme';
	import { cardPicture } from '../worlds/cards';
	import type { Visibility } from '../worlds/cloud';
	import { VISIBILITIES, VISIBILITY_LABELS } from '../worlds/visibility';
	import WorldPicture from '../worlds/world-picture.svelte';
	import type { GalleryCard } from './gallery';
	import { profileHref } from './profile';
	import VoteButton from './vote-button.svelte';

	let {
		card,
		mark,
		signInHref,
		vote,
		eager = false,
		onvisibility,
		reportable = false,
		byline = true,
	}: {
		card: GalleryCard;
		mark?: Mark;
		signInHref?: string;
		vote: (up: boolean) => Promise<number>;
		/** On the page's first screen: its picture, read ahead with the page, is shown with it rather than once near the screen. */
		eager?: boolean;
		/** Sets the world's visibility; present on a world the person owns. */
		onvisibility?: (visibility: Visibility) => void;
		/** Someone signed in who does not own the world may report it and its owner. */
		reportable?: boolean;
		/** Shows who owns the world. Left out on the owner's profile, where every card is theirs. */
		byline?: boolean;
	} = $props();

	let reporting = $state(false);

	const LISTED: Visibility = 'listed';
	const menu = $derived(onvisibility !== undefined || reportable);
	const href = $derived(`/w/${card.id}`);
	/** The world's picture in the page's color scheme; none until the server has drawn one. */
	const picture = $derived(cardPicture(card, shownScheme()));
</script>

<!-- Set in the interface's face, as the world cards of Your worlds are, though the gallery is a page of the site. -->
<li class="{PAGE_CARD} hover:border-fg-muted group @container relative flex flex-col font-sans transition-colors">
	<WorldPicture preview={picture} loading={eager ? 'eager' : 'lazy'} />
	<div class="flex flex-1 flex-col gap-1 p-4 pb-2">
		<!-- Two lines, so a long name keeps the words that tell it apart; one word too long for the card breaks. -->
		<h2 class="text-sm font-medium">
			<ClippedText text={card.name}>
				{#snippet element({ reveal })}
					<a
						{@attach reveal}
						{href}
						class="focus-visible:after:ring-focus-ring/50 line-clamp-2 outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3"
					>
						{card.name}
					</a>
				{/snippet}
			</ClippedText>
		</h2>
		{#if card.description}
			<p class="text-fg-muted line-clamp-2 text-xs [overflow-wrap:anywhere]">{card.description}</p>
		{/if}
		<!-- Room on the right for the card's menu, which stands over the corner. On a narrow card, two to a
		row on a phone, the owner has a line to themselves, so their name is not cut short by the vote. -->
		<div
			class={[
				'mt-auto flex items-center gap-3 pt-2 @max-[12rem]:flex-col @max-[12rem]:items-stretch @max-[12rem]:gap-2',
				byline ? 'justify-between' : 'justify-end',
				menu && 'pr-8',
			]}
		>
			{#if byline}<span class="flex min-w-0 items-center gap-2 text-xs">
				<span class="relative flex shrink-0"><PersonMenu person={card.owner} {mark} {reportable} /></span>
				{#if card.owner.username}
					{@const ownerHref = profileHref(card.owner.username)}
					<!-- Above the name's link, which stretches over the card. -->
					<ClippedText text={card.owner.name ?? UNNAMED_USER}>
						{#snippet element({ reveal })}
							<a
								{@attach reveal}
								href={ownerHref}
								class="focus-visible:ring-focus-ring/50 relative truncate rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
							>
								{card.owner.name ?? UNNAMED_USER}
							</a>
						{/snippet}
					</ClippedText>
				{:else}
					<ClippedText text={card.owner.name ?? UNNAMED_USER}>
						{#snippet element({ reveal })}
							<span {@attach reveal} class="truncate">{card.owner.name ?? UNNAMED_USER}</span>
						{/snippet}
					</ClippedText>
				{/if}
			</span>{/if}
			<div class="relative flex shrink-0 items-center gap-1 @max-[12rem]:self-end">
				<VoteButton worldName={card.name} votes={card.votes} voted={card.voted} member={card.member} {signInHref} {vote} />
				{#if reportable}
					<ReportDialog bind:open={reporting} target={{ kind: 'world', id: card.id, name: card.name }} />
				{/if}
			</div>
		</div>
	</div>
	<!-- Where the world cards of Your worlds keep theirs, so the menu stands in one place on every card. -->
	{#if menu}
		<div class="absolute right-2 bottom-2">
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon-sm" aria-label="Options for {card.name}">
							<EllipsisIcon />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class={MENU_WIDTH}>
					{#if onvisibility}
						<DropdownMenu.Label>Visibility</DropdownMenu.Label>
						<DropdownMenu.RadioGroup
							value={LISTED}
							onValueChange={(value) => {
								const chosen = VISIBILITIES.find((visibility) => visibility === value);
								if (chosen && chosen !== LISTED) onvisibility(chosen);
							}}
						>
							{#each VISIBILITIES as visibility (visibility)}
								<DropdownMenu.RadioItem value={visibility}>{VISIBILITY_LABELS[visibility]}</DropdownMenu.RadioItem>
							{/each}
						</DropdownMenu.RadioGroup>
					{:else}
						<DropdownMenu.Item onSelect={() => (reporting = true)}><FlagIcon />Report...</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	{/if}
</li>
