<!--
	A grant code's own page (PLAN D88): its /redeem link opens here. Someone signed in redeems it
	with one press; anyone else signs in first and comes back.
-->
<script lang="ts">
	import { type Redeemed, redeemCode } from '#lib/account/codes.js';
	import { redeemedLine } from '#lib/account/plan-line.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import InkSprite from '#lib/components/brand/ink-sprite.svelte';
	import { CHEST_OPEN } from '#lib/components/brand/scenes/chest-open.js';
	import { CHEST_SHUT } from '#lib/components/brand/scenes/chest-shut.js';
	import Busy from '#lib/components/busy.svelte';
	import { tabTitle, WORLDS_PATH } from '#lib/components/site/site.js';
	import SparsePage from '#lib/components/site/sparse-page.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { SITE_TITLE } from '#lib/styles/type.js';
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
	<title>{tabTitle('Redeem a code')}</title>
</svelte:head>

<SparsePage>
	{#snippet scene()}<InkSprite rows={redeemed ? CHEST_OPEN : CHEST_SHUT} />{/snippet}
	<h1 class={SITE_TITLE}>Redeem a code</h1>
	<p class="text-2xl font-semibold tracking-wide break-all">{data.code}</p>
	{#if redeemed}
		<p role="status">Redeemed. Your account is on {redeemedLine(redeemed)}.</p>
		<Button href={WORLDS_PATH} class="self-start">Go to your worlds</Button>
	{:else if signedIn}
		<p class="text-fg-muted">It applies to your account, {accountSession.account?.name}.</p>
		<Button class="self-start" disabled={busy} onclick={() => void redeem()}>
			{#if busy}<Busy>Redeeming</Busy>{:else}Redeem{/if}
		</Button>
	{:else if accountSession.status !== 'loading'}
		<Button href={signInHref(page.url)} class="self-start">Sign in to redeem</Button>
	{/if}
	{#if message}<p role="alert" class="text-danger-text">{message}</p>{/if}
</SparsePage>
