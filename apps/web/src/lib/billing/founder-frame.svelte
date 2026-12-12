<!--
	The founder lifetime as the site's pages show it (PLAN D87, D118): inside a hairline of ember on
	the page's ground, the mascot standing on the line as it does on the footer's. Inside, what it
	is, an avatar wearing the mark it gives (one's own, once signed in), its price, and the offer
	with every place drawn as a dot. The ember is kept for the line, the places taken and the way
	to buy: the price and the places still open are drawn as the page's text and rules are, so the
	frame sets the offer apart without shouting it. The landing page shows it in brief, leading to
	Pricing.
-->
<script lang="ts">
	import Avatar from '../components/account/avatar.svelte';
	import Ember from '../components/brand/ember.svelte';
	import { SITE_HEADING, SITE_TEXT } from '../styles/type';
	import { FOUNDER_PLACES } from './founder';
	import FounderOffer from './founder-offer.svelte';

	let {
		signedIn,
		founder,
		signInHref,
		account,
		brief = false,
		send,
		go,
	}: {
		signedIn: boolean;
		/** Whether the account signed in holds it already. */
		founder: boolean;
		signInHref: string;
		/** Whose avatar wears the mark; someone not signed in is shown an example. */
		account?: { name: string; photo?: string };
		/** Whether it says less and leads to Pricing, as on the landing page. */
		brief?: boolean;
		send?: typeof fetch;
		go?: (url: string) => void;
	} = $props();

	/** Whose initials the example avatar shows. */
	const EXAMPLE_NAME = 'Ada Lane';
	/** The frame's line, a hairline as the page's rules are with the ember at under half its strength, and how far above the frame's inside its upper edge lies: the line's own width. */
	const FRAME_LINE = 'border-primary/40 border';
	const ON_FRAME_LINE = '-top-px';
	/** The room inside the frame, and the mascot as far in from the frame's end, so it stands over the end of what the frame holds. */
	const FRAME_PADDING = 'p-6 sm:p-8';
	const MASCOT_INSET = 'right-6 sm:right-8';
	const LINK = 'text-fg focus-visible:ring-focus-ring/50 self-start rounded-sm font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
</script>

<section aria-labelledby="founder" class="{FRAME_LINE} {FRAME_PADDING} relative rounded-xl">
	<div class="{ON_FRAME_LINE} pointer-events-none absolute inset-x-0 h-0">
		<Ember class="{MASCOT_INSET} absolute bottom-0" />
	</div>
	<div class="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
		<div class="flex flex-col gap-4">
			<h2 id="founder" class={SITE_HEADING}>Founder lifetime</h2>
			<p class={SITE_TEXT}>
				Ultimate for the life of MapKiln, for $149 paid once. It is sold for three months after launch or to the first
				{FOUNDER_PLACES} people, whichever comes first, and never again.
				{#if !brief}It covers Ultimate as it grows, its limits never fall, and your avatar carries a founder mark.{/if}
			</p>
			<div class="flex items-center gap-3">
				<Avatar name={account?.name ?? EXAMPLE_NAME} photo={account?.photo} mark="founder" size="md" tooltip={false} />
				<span class="text-fg-muted">Your avatar carries the founder mark, wherever it shows.</span>
			</div>
			{#if brief}
				<a href="/pricing" class={LINK}>See pricing</a>
			{:else}
				<p class="text-fg-muted">Until the founder offer ends, it is the only thing for sale. Regular and Ultimate open after it.</p>
			{/if}
		</div>
		<!--
			Beside the text the offer is as wide as what it holds and stands at the frame's far edge,
			under the mascot. Its gap is there wider than the text's under the heading, by the depth of
			the text's capitals in their line, so the places begin level with the text across from them.
		-->
		<div class="flex flex-col gap-3 lg:gap-6 lg:justify-self-end">
			<!-- Set as the heading is and begun level with it, so the two stand on one line where they are side by side. -->
			<p class="flex items-baseline gap-3">
				<span class={SITE_HEADING}>$149</span>
				<span class="text-fg-muted">paid once</span>
			</p>
			<FounderOffer drawn {signedIn} {founder} {signInHref} {send} {go} />
		</div>
	</div>
</section>
