<!--
	The founder lifetime as the site's pages show it (PLAN D87, D118): a section of the page, set as
	its other sections are and in no frame of its own. What it is stands beside its price and the
	offer, whose count is drawn as a meter. The landing page shows it in brief, under its pricing in
	brief, whose link leads to Pricing for both.
-->
<script lang="ts">
	import { SITE_HEADING, SITE_TEXT } from '../styles/type';
	import { FOUNDER_PLACES } from './founder';
	import FounderOffer from './founder-offer.svelte';

	let {
		signedIn,
		founder,
		signInHref,
		brief = false,
		send,
		go,
	}: {
		signedIn: boolean;
		/** Whether the account signed in holds it already. */
		founder: boolean;
		signInHref: string;
		/** Whether it says less, as on the landing page. */
		brief?: boolean;
		send?: typeof fetch;
		go?: (url: string) => void;
	} = $props();
</script>

<!--
	Two columns where there is room: the offer's begins where the second of the plans' three columns
	does on Pricing, so the two share a line down the page.
-->
<section aria-labelledby="founder" class="grid gap-x-8 gap-y-5 lg:grid-cols-2">
	<h2 id="founder" class="{SITE_HEADING} lg:self-baseline">Founder lifetime</h2>
	<div class="flex flex-col gap-4">
		<p class={SITE_TEXT}>
			Ultimate for the life of MapKiln, for $149 paid once. It is sold for three months after launch or to the first
			{FOUNDER_PLACES} people, whichever comes first, and never again.
			{#if !brief}It covers Ultimate as it grows, its limits never fall, and your avatar carries a founder mark.{/if}
		</p>
		{#if !brief}
			<p class="text-fg-muted">Until the founder offer ends, it is the only thing for sale. Regular and Ultimate open after it.</p>
		{/if}
	</div>
	<!-- The price stands on the heading's line where the two are side by side, and over the offer everywhere. -->
	<p class="flex items-baseline gap-2 max-lg:mt-3 lg:col-start-2 lg:row-start-1 lg:self-baseline" data-slot="founder-price">
		<span class="text-lg font-semibold">$149</span>
		<span class="text-fg-muted">paid once</span>
	</p>
	<!-- Beside the text the meter begins level with the capitals of the text's first line, which stand this far under their line's top. -->
	<div class="lg:col-start-2 lg:row-start-2 lg:pt-2">
		<FounderOffer drawn {signedIn} {founder} {signInHref} {send} {go} />
	</div>
</section>
