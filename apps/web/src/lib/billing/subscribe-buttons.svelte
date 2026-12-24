<!--
	Supporter's card on Pricing ends here (PLAN D87): yearly, the default, or monthly, each opening
	Stripe's checkout for the account signed in; a visitor signs in first and comes back. An
	account that subscribes already is given Stripe's portal instead. Whether it subscribes is drawn
	as this browser last read it, so the right buttons stand from the first frame (D124).
-->
<script lang="ts">
	import { page } from '$app/state';
	import { accountSession } from '../account/session.svelte';
	import { signInHref } from '../account/sign-in';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import type { Supabase } from '../supabase/types';
	import { SUPPORTER_PRICE } from './prices';
	import {
		type Billing,
		DEFAULT_INTERVAL,
		INTERVALS,
		type Interval,
		keptBilling,
		openPortal,
		REFUSAL_MESSAGES,
		readBilling,
		startCheckout,
	} from './supporter';

	let {
		client,
		send = fetch,
		go = (url: string) => location.assign(url),
	}: {
		client: Supabase | undefined;
		send?: typeof fetch;
		/** Leaves for Stripe's checkout or portal. */
		go?: (url: string) => void;
	} = $props();

	const LABELS: Record<Interval, string> = {
		year: `Subscribe for ${SUPPORTER_PRICE.year}/year`,
		month: `Subscribe for ${SUPPORTER_PRICE.month}/month`,
	};
	const account = $derived(accountSession.account);
	const signedIn = $derived(accountSession.status === 'signed-in' && account !== undefined);

	let billing = $state<Billing | undefined>(undefined);
	let pressed = $state<Interval | 'portal' | undefined>(undefined);
	let refusal = $state<string | undefined>(undefined);

	$effect(() => {
		if (!account) return;
		billing = keptBilling(account.id);
		if (client) void readBilling(client, account.id).then((read) => (billing = read), () => undefined);
	});

	async function open(which: Interval | 'portal') {
		pressed = which;
		refusal = undefined;
		const opened = which === 'portal' ? await openPortal(send) : await startCheckout(which, send);
		if ('url' in opened) {
			go(opened.url);
			return;
		}
		refusal = REFUSAL_MESSAGES[opened.refused];
		pressed = undefined;
	}
</script>

<div class="@container flex flex-col gap-2">
	{#if signedIn && billing?.subscribed}
		<Button class="w-full" variant="outline" disabled={pressed !== undefined} onclick={() => void open('portal')}>
			{#if pressed === 'portal'}<Busy>Opening billing</Busy>{:else}Manage billing{/if}
		</Button>
	{:else}
		<div class="grid gap-2 @md:grid-cols-2">
			{#each INTERVALS as interval (interval)}
				{#if signedIn}
					<Button
						variant={interval === DEFAULT_INTERVAL ? 'default' : 'outline'}
						disabled={pressed !== undefined}
						onclick={() => void open(interval)}
					>
						{#if pressed === interval}<Busy>Opening checkout</Busy>{:else}{LABELS[interval]}{/if}
					</Button>
				{:else}
					<Button variant={interval === DEFAULT_INTERVAL ? 'default' : 'outline'} href={signInHref(page.url)}>{LABELS[interval]}</Button>
				{/if}
			{/each}
		</div>
	{/if}
	{#if refusal}<p role="alert" class="text-danger-text text-sm">{refusal}</p>{/if}
</div>
