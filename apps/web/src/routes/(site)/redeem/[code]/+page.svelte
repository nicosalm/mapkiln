<!--
	A grant code's own page (PLAN D88): its /redeem link opens here. Someone signed in redeems it
	with one press; anyone else signs in first and comes back.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { type Redeemed, redeemCode } from '#lib/account/codes.js';
	import { redeemedLine } from '#lib/account/plan-line.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { SITE_COLUMN, WORLDS_PATH } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let busy = $state(false);
	let redeemed = $state<Redeemed | undefined>(undefined);
	let message = $state<string | undefined>(undefined);
	const signedIn = $derived(accountSession.status === 'signed-in');

	async function redeem() {
		busy = true;
		message = undefined;
		const result = await redeemCode(data.code);
		busy = false;
		if ('message' in result) message = result.message;
		else redeemed = result;
	}
</script>

<svelte:head>
	<title>Redeem a code · {SITE.name}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="{SITE_COLUMN} flex max-w-2xl flex-col gap-6 py-16 sm:py-24">
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Redeem a code</h1>
	<p class="text-2xl font-semibold tracking-wide break-all">{data.code}</p>
	{#if redeemed}
		<p role="status">Redeemed. Your account is on {redeemedLine(redeemed)}.</p>
		<Button href={WORLDS_PATH} class="self-start">Go to your worlds</Button>
	{:else if signedIn}
		<p class="text-fg-muted">It counts for the account you are signed in to, {accountSession.account?.name}.</p>
		<Button class="self-start" disabled={busy} onclick={() => void redeem()}>Redeem</Button>
	{:else if accountSession.status !== 'loading'}
		<p class="text-fg-muted">Sign in, and it counts for your account.</p>
		<Button href={signInHref(page.url)} class="self-start">Sign in to redeem</Button>
	{/if}
	{#if message}<p role="alert" class="text-danger-text">{message}</p>{/if}
</section>
