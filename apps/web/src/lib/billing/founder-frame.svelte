<!--
	The founder lifetime as the site's pages show it (PLAN D87, D118): framed in ember on the page's
	ground, the mascot standing on the frame's line. Inside, what it is, an avatar wearing the mark
	it gives (one's own, once signed in), its price, and the offer with every place drawn as a dot.
	The landing page shows it in brief, leading to Pricing.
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
	/** CSS pixels to one of the mascot's: between the footer's and the About page's. */
	const MASCOT_PIXEL_PX = 3;
	/** The frame's line, and how far above the frame's inside its upper edge lies: the line's own width. */
	const FRAME_LINE = 'border-primary border-2';
	const ON_FRAME_LINE = '-top-0.5';
	const LINK = 'text-fg focus-visible:ring-focus-ring/50 self-start rounded-sm font-medium underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3';
</script>

<section aria-labelledby="founder" class="{FRAME_LINE} relative rounded-xl p-6 sm:p-8">
	<div class="{ON_FRAME_LINE} pointer-events-none absolute inset-x-0 h-0">
		<Ember pixelPx={MASCOT_PIXEL_PX} class="absolute right-8 bottom-0" />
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
		<div class="flex flex-col gap-3 self-center">
			<p class="flex items-baseline gap-3">
				<span class="text-primary text-5xl leading-none font-semibold tracking-tight">$149</span>
				<span class="text-fg-muted">paid once</span>
			</p>
			<FounderOffer drawn {signedIn} {founder} {signInHref} {send} {go} />
		</div>
	</div>
</section>
