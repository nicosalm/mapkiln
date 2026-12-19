<!--
	The end of every bar (PLAN D54): the account menu for someone signed in; for a guest, Sign in and
	the Dark theme button. While the session is still being read the bar shows the account this
	browser last saw signed in, so its avatar is there from the first frame; with none remembered
	only the theme shows, so nothing flashes. Where the site has no accounts (no Supabase project
	configured) a guest never sees Sign in. Signing out leads home.
-->
<script lang="ts">
	import { preloadCode } from '$app/navigation';
	import { ownMarks } from '../../account/own-marks.svelte';
	import { accountSession } from '../../account/session.svelte';
	import { signOut } from '../../account/sign-out';
	import { karma } from '../../gallery/karma.svelte';
	import { cloudContext } from '../../worlds/cloud';
	import ThemeToggle from '../theme-toggle.svelte';
	import AccountMenu from './account-menu.svelte';
	import SignInButton from './sign-in-button.svelte';

	/** The landing page's route, by which its code is asked for. */
	const HOME_ROUTE = '/(site)';

	function readKarma() {
		const accountId = accountSession.account?.id;
		const client = cloudContext()?.client;
		if (accountId && client) void karma.refresh(client, accountId);
	}

	/** The menu holds Sign out, which leads home: home's code is read now, so that leaving waits on nothing. */
	function opened() {
		readKarma();
		void preloadCode(HOME_ROUTE).catch(() => undefined);
	}

	/** Who the bar shows: the account once it is known, and until then the one remembered here. */
	const shown = $derived(
		accountSession.account
			? { ...accountSession.account, karma: karma.value, marks: ownMarks.value }
			: accountSession.remembered,
	);

	$effect(readKarma);
	$effect(() => {
		const accountId = accountSession.account?.id;
		if (accountId) void ownMarks.read(accountId);
	});
</script>

{#if shown}
	<AccountMenu
		account={shown}
		onopen={opened}
		onsignout={() => void signOut()}
	/>
{:else}
	{#if accountSession.status === 'guest' || accountSession.status === 'second-factor'}<SignInButton />{/if}
	<ThemeToggle />
{/if}
