<!--
	The founder lifetime's offer (PLAN D87): how many places are left and until when, from the real
	count, and the way to buy it, for whoever may: someone signed in who does not hold it, while the
	offer is open and this deployment sells it. Buying goes to Stripe's checkout page. Where it is
	`drawn`, a meter stands above the count: a line as long as the offer's places, the part taken
	lit with the ember (D118). While the offer is being read it is drawn as this browser last read
	it, or laid out as it will be once read where it read none, so nothing on the page moves when
	the count arrives (D124).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import {
		type CheckoutRefusal,
		keptOffer,
		type OfferState,
		REFUSAL_MESSAGES,
		readOffer,
		startCheckout,
	} from './founder';

	let {
		signedIn,
		founder,
		signInHref,
		drawn = false,
		send = fetch,
		go = (url: string) => location.assign(url),
	}: {
		signedIn: boolean;
		/** Whether the account signed in holds it already. */
		founder: boolean;
		signInHref: string;
		/** Whether the count is drawn as a meter above it. */
		drawn?: boolean;
		send?: typeof fetch;
		/** Leaves for Stripe's checkout page. */
		go?: (url: string) => void;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const PERCENT = 100;
	/** A line that says nothing yet keeps its height. */
	const NO_WORDS = '\u00a0';
	let offer = $state<OfferState | undefined>(keptOffer());
	/** Whether the server has answered: with no offer then, there is none to show. */
	let read = $state(false);
	let busy = $state(false);
	let refusal = $state<CheckoutRefusal | undefined>(undefined);

	const places = $derived.by(() => {
		if (!offer) return '';
		if (!offer.open) return 'The founder offer has ended.';
		const left = Math.max(0, offer.places - offer.sold).toLocaleString('en-US');
		const until = offer.closesAt ? `, until ${DATE.format(new Date(offer.closesAt))}` : '';
		return `${left} of ${offer.places.toLocaleString('en-US')} places left${until}.`;
	});

	/** How much of the meter is lit: the places taken, as a share of them all. */
	const takenPercent = $derived(
		offer && offer.places > 0 ? Math.min(PERCENT, (PERCENT * offer.sold) / offer.places) : 0,
	);

	onMount(() => {
		void readOffer(send).then((answer) => {
			offer = answer;
			read = true;
		});
	});

	async function buy() {
		busy = true;
		refusal = undefined;
		const started = await startCheckout(send);
		if ('url' in started) {
			go(started.url);
			return;
		}
		refusal = started.refused;
		busy = false;
	}
</script>

{#if offer || !read}
	<div class="flex flex-col items-start gap-3" data-slot="founder-offer" aria-busy={!read}>
		{#if drawn && (!offer || offer.open)}
			<!-- A picture of the count the line below gives, so it is not read aloud twice. It is set at once, as the count is. -->
			<div class="bg-well inset-shadow-groove h-1.5 w-full overflow-hidden rounded-full sm:max-w-xs" aria-hidden="true" data-slot="places">
				<div class="bg-primary h-full" style:width="{takenPercent}%" data-slot="places-taken"></div>
			</div>
		{/if}
		<p class="text-fg-muted">{places || NO_WORDS}</p>
		<!-- As tall as the button it may hold, whatever it holds; an offer that has ended holds nothing more. -->
		{#if !offer || offer.open || founder}
			<div class="flex min-h-8 items-center">
				{#if !offer}
					{NO_WORDS}
				{:else if founder}
					<p>You hold the founder lifetime.</p>
				{:else if !offer.checkout}
					<p class="text-fg-muted">Checkout is not open yet.</p>
				{:else if !signedIn}
					<Button href={signInHref}>Sign in to buy</Button>
				{:else}
					<Button disabled={busy} onclick={() => void buy()}>
						{#if busy}<Busy>Opening checkout</Busy>{:else}Buy the founder lifetime{/if}
					</Button>
				{/if}
			</div>
		{/if}
		<!-- Takes the offer's width and adds none: where the offer is only as wide as what it holds, a long refusal wraps and nothing moves. -->
		{#if refusal}<p role="alert" class="text-danger-text w-0 min-w-full text-sm">{REFUSAL_MESSAGES[refusal]}</p>{/if}
	</div>
{/if}
