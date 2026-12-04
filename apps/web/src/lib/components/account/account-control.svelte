<!--
	The end of every bar (PLAN D54): the account menu for someone signed in; for a guest, Sign in and
	the Dark theme button. While the session is still being read only the theme shows, so nothing
	flashes, and where the site has no accounts (no Supabase project configured) a guest never sees
	Sign in.
-->
<script lang="ts">
	import { ownMarks } from '../../account/own-marks.svelte';
	import { accountSession } from '../../account/session.svelte';
	import { karma } from '../../gallery/karma.svelte';
	import { cloudContext } from '../../worlds/cloud';
	import ThemeToggle from '../theme-toggle.svelte';
	import AccountMenu from './account-menu.svelte';
	import SignInButton from './sign-in-button.svelte';

	function readKarma() {
		const accountId = accountSession.account?.id;
		const client = cloudContext()?.client;
		if (accountId && client) void karma.refresh(client, accountId);
	}

	$effect(readKarma);
	$effect(() => {
		const accountId = accountSession.account?.id;
		if (accountId) void ownMarks.read(accountId);
	});
</script>

{#if accountSession.status === 'signed-in' && accountSession.account}
	<AccountMenu
		account={{ ...accountSession.account, karma: karma.value, marks: ownMarks.value }}
		onopen={readKarma}
		onsignout={() => void accountSession.signOut()}
	/>
{:else}
	{#if accountSession.status === 'guest' || accountSession.status === 'second-factor'}<SignInButton />{/if}
	<ThemeToggle />
{/if}
