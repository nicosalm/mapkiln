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
	} = $props();

	let reporting = $state(false);

	const LISTED: Visibility = 'listed';
	const href = $derived(`/w/${card.id}`);
	/** The world's picture in the page's color scheme; none until the server has drawn one. */
	const picture = $derived(cardPicture(card, shownScheme()));
</script>

<!-- Set in the interface's face, as the world cards of Your worlds are, though the gallery is a page of the site. -->
<li class="{PAGE_CARD} hover:border-fg-muted group relative flex flex-col font-sans transition-colors">
	<WorldPicture preview={picture} loading={eager ? 'eager' : 'lazy'} />
	<div class="flex flex-1 flex-col gap-1 p-4 pr-12 pb-2">
		<h2 class="truncate text-sm font-medium">
			<a
				{href}
				class="focus-visible:after:ring-focus-ring/50 outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3"
			>
				{card.name}
			</a>
		</h2>
		{#if card.description}
			<p class="text-fg-muted line-clamp-2 text-xs">{card.description}</p>
		{/if}
		<div class="mt-auto flex items-center justify-between gap-3 pt-2">
			<span class="flex min-w-0 items-center gap-2 text-xs">
				<span class="relative flex"><PersonMenu person={card.owner} {mark} {reportable} /></span>
				{#if card.owner.username}
					<!-- Above the name's link, which stretches over the card. -->
					<a
						href={profileHref(card.owner.username)}
						class="focus-visible:ring-focus-ring/50 relative truncate rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
					>
						{card.owner.name ?? UNNAMED_USER}
					</a>
				{:else}
					<span class="truncate">{card.owner.name ?? UNNAMED_USER}</span>
				{/if}
			</span>
			<div class="relative flex shrink-0 items-center gap-1">
				<VoteButton worldName={card.name} votes={card.votes} voted={card.voted} member={card.member} {signInHref} {vote} />
				{#if reportable}
					<ReportDialog bind:open={reporting} target={{ kind: 'world', id: card.id, name: card.name }} />
				{/if}
			</div>
		</div>
	</div>
	<!-- Where the world cards of Your worlds keep theirs, so the menu stands in one place on every card. -->
	{#if onvisibility || reportable}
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
