<!--
	The end of every bar (PLAN D54): the account menu for someone signed in; for a guest, Sign in and
	the Dark theme button. While the session is still being read only the theme shows, so nothing
	flashes, and where the site has no accounts (no Supabase project configured) a guest never sees
	Sign in.
-->
<script lang="ts">
	import { accountSession } from '../../account/session.svelte';
	import ThemeToggle from '../theme-toggle.svelte';
	import AccountMenu from './account-menu.svelte';
	import SignInButton from './sign-in-button.svelte';
</script>

{#if accountSession.status === 'signed-in' && accountSession.account}
	<AccountMenu account={accountSession.account} onsignout={() => void accountSession.signOut()} />
{:else}
	{#if accountSession.status === 'guest' || accountSession.status === 'second-factor'}<SignInButton />{/if}
	<ThemeToggle />
{/if}
