<!--
	The founder lifetime's offer (PLAN D87): how many places are left and until when, from the real
	count, and the way to buy it, for whoever may: someone signed in who does not hold it, while the
	offer is open and this deployment sells it. Buying goes to Stripe's checkout page.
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
		send = fetch,
		go = (url: string) => location.assign(url),
	}: {
		signedIn: boolean;
		/** Whether the account signed in holds it already. */
		founder: boolean;
		signInHref: string;
		send?: typeof fetch;
		/** Leaves for Stripe's checkout page. */
		go?: (url: string) => void;
	} = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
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
