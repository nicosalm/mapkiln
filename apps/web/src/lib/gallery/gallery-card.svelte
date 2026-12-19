<!--
	A listed world in the gallery (PLAN D86, D101), drawn as a world's card on the worlds page is:
	its picture as the server drew it, its name and description, its owner with their mark, and its
	votes. The name's link opens the world's live view at its own address and stretches over the
	whole card for the pointer; the vote, and on a world of one's own the menu that sets its
	visibility, stand above it.
-->
<script lang="ts">
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { UNNAMED_USER } from '../account/initials';
	import type { Mark } from '../account/marks';
	import Avatar from '../components/account/avatar.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { MENU_WIDTH, PAGE_CARD } from '../styles/surfaces.js';
	import { shownScheme } from '../theme/scheme';
	import { cardPicture } from '../worlds/cards';
	import type { Visibility } from '../worlds/cloud';
	import { VISIBILITIES, VISIBILITY_LABELS } from '../worlds/visibility';
	import WorldPicture from '../worlds/world-picture.svelte';
	import type { GalleryCard } from './gallery';
	import VoteButton from './vote-button.svelte';

	let {
		card,
		mark,
		signInHref,
		vote,
		eager = false,
		onvisibility,
	}: {
		card: GalleryCard;
		mark?: Mark;
		signInHref?: string;
		vote: (up: boolean) => Promise<number>;
		/** On the page's first screen: its picture, read ahead with the page, is shown with it rather than once near the screen. */
		eager?: boolean;
		/** Sets the world's visibility; present on a world the person owns. */
		onvisibility?: (visibility: Visibility) => void;
	} = $props();

	const LISTED: Visibility = 'listed';
	const href = $derived(`/w/${card.id}`);
	/** The world's picture in the page's color scheme; none until the server has drawn one. */
	const picture = $derived(cardPicture(card, shownScheme()));
</script>

<li class="{PAGE_CARD} hover:border-fg-muted group relative flex flex-col transition-colors">
	<WorldPicture preview={picture} loading={eager ? 'eager' : 'lazy'} />
	<div class="flex flex-1 flex-col gap-1 p-4">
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
				<Avatar id={card.owner.id} photo={card.owner.photo} {mark} />
				<span class="truncate">{card.owner.name ?? UNNAMED_USER}</span>
			</span>
			<div class="relative flex shrink-0 items-center gap-1">
				<VoteButton worldName={card.name} votes={card.votes} voted={card.voted} member={card.member} {signInHref} {vote} />
				{#if onvisibility}
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Button {...props} variant="ghost" size="icon-sm" aria-label="Options for {card.name}">
									<EllipsisIcon />
								</Button>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content align="end" class={MENU_WIDTH}>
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
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				{/if}
			</div>
		</div>
	</div>
</li>
