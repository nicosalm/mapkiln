<!-- The mark of a way to sign in (PLAN D53): the provider's own, a letter for a code by email, FIDO's for a passkey. -->
<script lang="ts">
	import MailIcon from '@lucide/svelte/icons/mail';
	import google from '../../assets/brands/google.svg';
	import passkeyBlack from '../../assets/brands/passkey-black.svg';
	import passkeyWhite from '../../assets/brands/passkey-white.svg';
	import GithubMark from '../brands/github-mark.svelte';

	let { way }: { way: string } = $props();
</script>

<span class="flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
	{#if way === 'google'}
		<img src={google} alt="" class="size-4" />
	{:else if way === 'github'}
		<GithubMark class="size-4" />
	{:else if way === 'passkey'}
		<img src={passkeyBlack} alt="" class="size-4 dark:hidden" />
		<img src={passkeyWhite} alt="" class="hidden size-4 dark:block" />
	{:else}
		<MailIcon class="size-4" />
	{/if}
</span>
