<!--
	The founder lifetime's offer (PLAN D87): how many places are left and until when, from the real
	count, and the way to buy it, for whoever may: someone signed in who does not hold it, while the
	offer is open and this deployment sells it. Buying goes to Stripe's checkout page. Where it is
	`drawn`, every place stands above the count as a dot, those taken filled (D118).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import {
		type CheckoutRefusal,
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
		/** Whether each place is drawn as a dot above the count. */
		drawn?: boolean;
		send?: typeof fetch;
		/** Leaves for Stripe's checkout page. */
		go?: (url: string) => void;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	/** The dots stand 25 across, so the offer's 200 places make eight even rows. */
	const PLACES_ACROSS = 'grid-cols-25';
	let offer = $state<OfferState | undefined>(undefined);
	let busy = $state(false);
	let refusal = $state<CheckoutRefusal | undefined>(undefined);

	const places = $derived.by(() => {
		if (!offer) return '';
		if (!offer.open) return 'The founder offer has ended.';
		const left = Math.max(0, offer.places - offer.sold).toLocaleString('en-US');
		const until = offer.closesAt ? `, until ${DATE.format(new Date(offer.closesAt))}` : '';
		return `${left} of ${offer.places.toLocaleString('en-US')} places left${until}.`;
	});

	onMount(() => {
		void readOffer(send).then((read) => {
			offer = read;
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

{#if offer}
	<div class="flex flex-col items-start gap-3">
		{#if drawn && offer.open}
			<!-- A picture of the count the line below gives, so it is not read aloud twice. -->
			<div class="grid w-fit {PLACES_ACROSS} gap-1" aria-hidden="true" data-slot="places">
				{#each { length: offer.places } as _, place (place)}
					<span class={['size-1.5 rounded-full sm:size-2', place < offer.sold ? 'bg-primary' : 'border-primary/60 border']} data-taken={place < offer.sold}></span>
				{/each}
			</div>
		{/if}
		<p class="text-fg-muted">{places}</p>
		{#if founder}
			<p>You hold the founder lifetime.</p>
		{:else if offer.open && !offer.checkout}
			<p class="text-fg-muted">Checkout is not open yet.</p>
		{:else if offer.open && !signedIn}
			<Button href={signInHref}>Sign in to buy</Button>
		{:else if offer.open}
			<Button disabled={busy} onclick={() => void buy()}>Buy the founder lifetime</Button>
		{/if}
		{#if refusal}<p role="alert" class="text-danger-text text-sm">{REFUSAL_MESSAGES[refusal]}</p>{/if}
	</div>
{/if}
