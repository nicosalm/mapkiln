<!--
	Joining a world by an invite link (PLAN D15). The link's code is read from after the `#` and
	taken out of the address. A visitor sees which world it is and who sent the invite, and signs
	in to join. The code is kept for this tab meanwhile. Once signed in they join in the link's
	role. An account that still has the starting name is then asked for one, and the world opens.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { onMount } from 'svelte';
	import NameForm from '#lib/account/name-form.svelte';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { needsName } from '#lib/account/shown-name.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { endSession } from '#lib/account/sign-out.js';
	import Busy from '#lib/components/busy.svelte';
	import { SITE_COLUMN, tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { CHECK_CONNECTION, couldNot } from '#lib/failures.js';
	import { SITE_TITLE } from '#lib/styles/type.js';
	import { acceptInvite, cloudContext, type InvitePreview, type InviteRole, invitePreview } from '#lib/worlds/cloud.js';
	import { joinRefusal } from '#lib/worlds/join.js';
	import { joinTokenOf } from '#lib/worlds/links.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	/** The code is kept here while its holder signs in, the sign-in page's return carrying no `#`. */
	const PENDING_KEY = 'mapkiln:join';

	const TITLE = 'Join a world';
	const ROLE_VERBS: Record<InviteRole, string> = { editor: 'edit', viewer: 'view' };

	type JoinStep = 'reading' | 'sign-in' | 'name' | 'joining' | 'no-code' | 'no-accounts' | 'expired' | 'other-email' | 'full' | 'failed';
	let step = $state<JoinStep>('reading');
	/** The world and sender behind this invite. Undefined until they load, or if they cannot. */
	let invite = $state.raw<InvitePreview | undefined>();
	let code: string | undefined;
	let asking = false;
	/** The world just joined. The page asks for a display name before opening it. */
	let joined = $state<string | undefined>(undefined);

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
		else if (status === 'guest' || status === 'second-factor') void askToSignIn(code);
		else void join(code);
	});

	/** Shows the invite and asks the visitor to sign in, or says that the invite has expired. */
	async function askToSignIn(token: string) {
		if (step === 'sign-in' || asking) return;
		asking = true;
		const client = cloudContext()?.client;
		try {
			invite = client && (await invitePreview(client, token));
			step = invite ? 'sign-in' : 'expired';
			if (!invite) remember(undefined);
		} catch {
			// The preview did not load, but the invite may still work.
			step = 'sign-in';
		} finally {
			asking = false;
		}
	}

	const open = (worldId: string) => goto(`/w/${worldId}`, { replace: true });

	async function join(token: string) {
		const cloud = cloudContext();
		if (!cloud) {
			step = 'no-accounts';
			return;
		}
		step = 'joining';
		const unnamed = needsName(accountSession.account);
		try {
			// Accepting an email invite deletes it, so its preview is read first.
			if (unnamed) invite ??= await invitePreview(cloud.client, token).catch(() => undefined);
			const worldId = await acceptInvite(cloud.client, token);
			remember(undefined);
			if (unnamed) {
				joined = worldId;
				step = 'name';
				return;
			}
			await open(worldId);
		} catch (error) {
			const refusal = joinRefusal(error);
			// The code is kept for another try unless the link itself is done with.
			if (refusal === 'expired' || refusal === 'full') remember(undefined);
			step = refusal ?? 'failed';
		}
	}
</script>

<svelte:head>
	<title>{tabTitle(TITLE)}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex justify-center py-20">
	<section aria-labelledby="join" class="flex w-full max-w-sm flex-col gap-4" aria-busy={step === 'reading' || step === 'joining'}>
		<h1 id="join" class={[SITE_TITLE, 'wrap-anywhere', step === 'reading' && 'sr-only']}>
			{invite ? `Join “${invite.worldName}”` : TITLE}
		</h1>
		{#if invite && (step === 'sign-in' || step === 'name')}
			{@const can = ROLE_VERBS[invite.role]}
			<p class="wrap-anywhere">
				{invite.inviterName ? `${invite.inviterName} invited you to ${can} this world.` : `You’ve been invited to ${can} this world.`}
			</p>
		{/if}
		{#if step === 'sign-in'}
			<Button href={signInHref(page.url)} size="lg" class="w-full">Sign in to join</Button>
		{:else if step === 'name'}
			<NameForm action="Continue" busyLabel="Saving" takesFocus onsaved={() => joined && void open(joined)} />
		{:else if step === 'reading'}
			<p class="text-fg-muted" role="status"><Busy>Loading</Busy></p>
		{:else if step === 'joining'}
			<p class="text-fg-muted" role="status"><Busy>Joining</Busy></p>
		{:else if step === 'expired'}
			<p role="alert">This invite link has expired. Ask the sender for a new one.</p>
		{:else if step === 'full'}
			<p role="alert">This world has reached its owner’s editor limit. Ask the owner to free up an editor spot, or to send you a link to view it.</p>
		{:else if step === 'other-email'}
			<p role="alert">This invite was sent to another email address. Sign in with that address to join.</p>
			<Button variant="outline" size="lg" class="w-full" onclick={() => void endSession().then(() => (step = 'sign-in'))}>Sign out</Button>
		{:else if step === 'failed'}
			<p role="alert">{couldNot('join this world', CHECK_CONNECTION)}</p>
			<Button variant="outline" size="lg" class="w-full" onclick={() => code && void join(code)}>Try again</Button>
		{:else if step === 'no-code'}
			<p role="alert">This invite link is incomplete. Copy the full link and try again.</p>
		{:else}
			<p class="text-fg-muted">This copy of {SITE.name} has no accounts, so it has no worlds to join.</p>
		{/if}
	</section>
</div>
