<!--
	Joining a world by an invite link (PLAN D15). The link's code is read from after the `#` and
	taken out of the address. Someone not signed in is asked to first, the code kept for this tab
	while they do; once signed in they join, in the link's role, and the world opens.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { onMount } from 'svelte';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { endSession } from '#lib/account/sign-out.js';
	import Busy from '#lib/components/busy.svelte';
	import { SITE_COLUMN, tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { CHECK_CONNECTION, couldNot } from '#lib/failures.js';
	import { acceptInvite, cloudContext } from '#lib/worlds/cloud.js';
	import { joinRefusal } from '#lib/worlds/join.js';
	import { joinTokenOf } from '#lib/worlds/links.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	/** The code is kept here while its holder signs in, the sign-in page's return carrying no `#`. */
	const PENDING_KEY = 'mapkiln:join';

	type JoinStep = 'reading' | 'sign-in' | 'joining' | 'no-code' | 'no-accounts' | 'expired' | 'other-email' | 'full' | 'failed';
	let step = $state<JoinStep>('reading');
	let code: string | undefined;

	function remember(value: string | undefined) {
		try {
			if (value) sessionStorage.setItem(PENDING_KEY, value);
			else sessionStorage.removeItem(PENDING_KEY);
		} catch {
			// Without storage, the code must come back in the link.
		}
	}

	function recall(): string | undefined {
		try {
			return sessionStorage.getItem(PENDING_KEY) ?? undefined;
		} catch {
			return undefined;
		}
	}

	onMount(() => {
		code = joinTokenOf(location.hash) ?? recall();
		if (location.hash) history.replaceState(history.state, '', page.url.pathname);
		remember(code);
	});

	$effect(() => {
		const status = accountSession.status;
		if (step !== 'reading' && step !== 'sign-in') return;
		if (status === 'loading') return;
		if (!code) step = 'no-code';
		else if (status === 'unavailable') step = 'no-accounts';
		else if (status === 'guest' || status === 'second-factor') step = 'sign-in';
		else void join(code);
	});

	async function join(token: string) {
		const cloud = cloudContext();
		if (!cloud) {
			step = 'no-accounts';
			return;
		}
		step = 'joining';
		try {
			const worldId = await acceptInvite(cloud.client, token);
			remember(undefined);
			await goto(`/w/${worldId}`, { replace: true });
		} catch (error) {
			const refusal = joinRefusal(error);
			// The code is kept for another try unless the link itself is done with.
			if (refusal === 'expired' || refusal === 'full') remember(undefined);
			step = refusal ?? 'failed';
		}
	}
</script>

<svelte:head>
	<title>{tabTitle('Join a world')}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex justify-center py-20">
	<section aria-labelledby="join" class="flex w-full max-w-sm flex-col gap-4" aria-busy={step === 'reading' || step === 'joining'}>
		<h1 id="join" class="text-3xl font-semibold tracking-tight">Join a world</h1>
		{#if step === 'sign-in'}
			<Button href={signInHref(page.url)} size="lg" class="w-full">Sign in to join</Button>
		{:else if step === 'joining' || step === 'reading'}
			<p class="text-fg-muted" role="status"><Busy>Joining</Busy></p>
		{:else if step === 'expired'}
			<p role="alert">This invite link no longer works. Ask whoever sent it for a new one.</p>
		{:else if step === 'full'}
			<p role="alert">This world has reached its owner’s editor limit. Ask the owner to free up an editor spot, or to send you a link to view it.</p>
		{:else if step === 'other-email'}
			<p role="alert">This invite was sent to another email address. Sign in with that address to join.</p>
			<Button variant="outline" size="lg" class="w-full" onclick={() => void endSession().then(() => (step = 'sign-in'))}>Sign out</Button>
		{:else if step === 'failed'}
			<p role="alert">{couldNot('join this world', CHECK_CONNECTION)}</p>
			<Button variant="outline" size="lg" class="w-full" onclick={() => code && void join(code)}>Try again</Button>
		{:else if step === 'no-code'}
			<p role="alert">This invite link is incomplete. Check that it was copied whole.</p>
		{:else}
			<p class="text-fg-muted">This copy of {SITE.name} has no accounts, so it has no worlds to join.</p>
		{/if}
	</section>
</div>
