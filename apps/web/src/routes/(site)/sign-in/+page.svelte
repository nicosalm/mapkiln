<!--
	Signing in and signing up (PLAN D53, D95): one page for both. It offers the ways this
	deployment's Supabase has turned on, checks against bots before a code is sent where the
	deployment asks, and returns the person to where they came from once signed in.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { onMount } from 'svelte';
	import { CaptchaTokens } from '#lib/account/captcha.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { afterSignIn, providerReturnUrl } from '#lib/account/sign-in.js';
	import { SignInFlow } from '#lib/account/sign-in-flow.svelte.js';
	import {
		type EnabledMethods,
		enabledMethods,
		lastUsedMethod,
		rememberedMethods,
		type SignInMethod,
	} from '#lib/account/sign-in-methods.js';
	import { endSession } from '#lib/account/sign-out.js';
	import SignInForm from '#lib/components/account/sign-in-form.svelte';
	import Turnstile from '#lib/components/account/turnstile.svelte';
	import { SITE_COLUMN, tabTitle } from '#lib/components/site/site.js';
	import { couldNot } from '#lib/failures.js';
	import { supabase, supabaseConfig } from '#lib/supabase/client.js';
	import { TURNSTILE_SITE_KEY } from '$app/env/public';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	/** A provider sends the person back with this when they were not signed in. */
	const PROVIDER_ERROR_PARAM = 'error_description';
	const PROVIDER_ERROR = couldNot('sign in with that account', 'Try again, or choose another way.');
	/**
	 * Supabase joins a provider's sign-in to the account with the same email. Where the provider
	 * vouches for emails of several accounts, it will not choose one, and says so in these words.
	 */
	const SEVERAL_ACCOUNTS = /multiple accounts with the same email/i;
	const SEVERAL_ACCOUNTS_ERROR = `That account’s email address matches more than one ${SITE.name} account. Sign in another way.`;

	const LINK = 'text-fg underline underline-offset-4';

	const client = supabase();
	const config = supabaseConfig();
	const captcha = TURNSTILE_SITE_KEY ? new CaptchaTokens() : undefined;
	const flow = client
		? new SignInFlow(
				client,
				() => providerReturnUrl(page.url),
				async () => captcha?.take(),
			)
		: undefined;
	const returnedError = providerError(page.url.searchParams.get(PROVIDER_ERROR_PARAM));
	const passkeySupported = 'PublicKeyCredential' in window;

	function providerError(description: string | null): string | undefined {
		if (description === null) return undefined;
		return SEVERAL_ACCOUNTS.test(description) ? SEVERAL_ACCOUNTS_ERROR : PROVIDER_ERROR;
	}

	/** The ways to sign in: those this browser read last, at once, then those Supabase has on now. */
	let methods = $state<EnabledMethods | undefined>(undefined);
	let lastUsed = $state<SignInMethod | undefined>(undefined);
	/**
	 * Whether the form is drawn. Its ways stand above the email field, so it waits until they are
	 * known: drawn before, the field would move down under the pointer as they arrived. A code
	 * asked for needs none of them.
	 */
	const formReady = $derived(
		methods !== undefined ||
			accountSession.status === 'second-factor' ||
			flow?.step.kind === 'code',
	);

	onMount(() => {
		lastUsed = lastUsedMethod();
		methods = rememberedMethods();
		if (config) void enabledMethods(config).then((enabled) => (methods = enabled));
	});

	$effect(() => {
		if (accountSession.status === 'signed-in') void goto(afterSignIn(page.url), { replace: true });
	});
</script>

<svelte:head>
	<title>{tabTitle('Sign in')}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex justify-center py-20">
	<section aria-labelledby="sign-in" class="flex w-full max-w-sm flex-col gap-6">
		<div class="flex flex-col gap-2">
			<h1 id="sign-in" class="text-3xl font-semibold tracking-tight">Sign in to {SITE.name}</h1>
			<p class="text-fg-muted">Sign in to create an account if you don’t have one yet.</p>
		</div>

		{#if !flow}
			<p class="text-fg-muted">This copy of {SITE.name} has no accounts. Worlds stay in this browser.</p>
		{:else if formReady}
			<SignInForm
				{flow}
				{methods}
				{lastUsed}
				{passkeySupported}
				{returnedError}
				secondFactor={accountSession.status === 'second-factor'}
				onstartover={() => void endSession()}
			/>
		{/if}

		<!-- Under the form, so it comes with it. A block, not a flex row: the widget's box is empty unless Cloudflare asks something of the person, and takes no gap then. -->
		{#if !flow || formReady}
			<div>
				{#if flow && captcha && TURNSTILE_SITE_KEY}<Turnstile siteKey={TURNSTILE_SITE_KEY} tokens={captcha} />{/if}
				<p class="text-fg-muted text-sm">
					By continuing you agree to the <a class={LINK} href="/terms">Terms of Service</a> and the
					<a class={LINK} href="/privacy">Privacy policy</a>.
				</p>
			</div>
		{/if}
	</section>
</div>
