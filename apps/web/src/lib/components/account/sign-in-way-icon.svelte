<!-- The mark of a way to sign in (PLAN D53): the provider's own, a letter for a code by email, FIDO's for a passkey. -->
<script lang="ts">
	import MailIcon from '@lucide/svelte/icons/mail';
	import google from '../../assets/brands/google.svg';
	import passkeyBlack from '../../assets/brands/passkey-black.svg';
	import passkeyWhite from '../../assets/brands/passkey-white.svg';
	import DiscordMark from '../brands/discord-mark.svelte';
	import GithubMark from '../brands/github-mark.svelte';

	let { way, class: className = 'size-5' }: { way: string; class?: string } = $props();

	/** The marks drawn in the text's color; the others are pictures of their own. */
	const MARKS: Record<string, typeof GithubMark> = { discord: DiscordMark, github: GithubMark };
	const Mark = $derived(MARKS[way] ?? MailIcon);
</script>

<span class="flex shrink-0 items-center justify-center {className}" aria-hidden="true">
	{#if way === 'google'}
		<img src={google} alt="" class="size-4" />
	{:else if way === 'passkey'}
		<img src={passkeyBlack} alt="" class="size-4 dark:hidden" />
		<img src={passkeyWhite} alt="" class="hidden size-4 dark:block" />
	{:else}
		<Mark class="size-4" />
	{/if}
</span>
