<!--
	The sign-in form (PLAN D53): a button for each way this deployment has turned on (the providers,
	a passkey where the browser has them), then a code by email, which takes over the form once sent.
	The way this browser used last is marked. What fails is said under the form.
-->
<script lang="ts">
	import { SIGN_IN_CODE_LENGTH, type SignInFlow } from '../../account/sign-in-flow.svelte';
	import type { EnabledMethods, Provider, SignInMethod } from '../../account/sign-in-methods';
	import google from '../../assets/brands/google.svg';
	import passkeyBlack from '../../assets/brands/passkey-black.svg';
	import passkeyWhite from '../../assets/brands/passkey-white.svg';
	import GithubMark from '../brands/github-mark.svelte';
	import Busy from '../busy.svelte';
	import { Button } from '../ui/button/index.js';
	import { Input } from '../ui/input/index.js';

	let {
		flow,
		methods,
		lastUsed,
		passkeySupported,
		returnedError,
		secondFactor = false,
		onstartover,
	}: {
		flow: Pick<
			SignInFlow,
			'step' | 'busy' | 'sending' | 'error' | 'sendCode' | 'verifyCode' | 'withProvider' | 'withPasskey' | 'back' | 'verifySecondFactor'
		>;
		/** Signed in with one factor, the account asks for its authenticator app's code (PLAN D53). */
		secondFactor?: boolean;
		/** Leaves the half-made sign-in, to use another account. */
		onstartover?: () => void;
		/** Undefined while still being read: only the email form shows. */
		methods: EnabledMethods | undefined;
		lastUsed: SignInMethod | undefined;
		passkeySupported: boolean;
		/** Set when a provider sent the person back without signing them in. */
		returnedError?: string;
	} = $props();

	const PROVIDER_LABELS: Record<Provider, string> = { google: 'Google', github: 'GitHub' };
	const ERROR_ID = 'sign-in-error';
	/** Between controls that may carry Last used: twice what the tag rises above its button. */
	const TAGGED_GAP = 'gap-4';

	let email = $state('');
	let code = $state('');
	let codeField = $state<HTMLInputElement | null>(null);
	let appCode = $state('');
	let appCodeField = $state<HTMLInputElement | null>(null);

	// Once the code is sent, or the app's code is asked for, entering it is the one thing left to do.
	$effect(() => {
		if (secondFactor) appCodeField?.focus();
		else if (flow.step.kind === 'code') codeField?.focus();
	});

	const passkey = $derived(methods?.passkey === true && passkeySupported);
	const buttons = $derived((methods?.providers.length ?? 0) > 0 || passkey);
	const error = $derived(flow.error ?? returnedError);
	const describedBy = $derived(error ? ERROR_ID : undefined);
</script>

{#snippet lastUsedTag(method: SignInMethod)}
	{#if lastUsed === method}
		<span class="bg-surface text-fg-muted absolute -top-2 right-3 rounded-md border px-1.5 text-xs leading-4 font-normal">Last used</span>
	{/if}
{/snippet}

{#if secondFactor}
	<form
		class="flex flex-col gap-3"
		onsubmit={(event) => {
			event.preventDefault();
			void flow.verifySecondFactor(appCode);
		}}
	>
		<p>Your account has two-factor turned on. Enter the {SIGN_IN_CODE_LENGTH}-digit code from your authenticator app.</p>
		<label for="app-code" class="font-medium">Code from your app</label>
		<Input
			id="app-code"
			bind:ref={appCodeField}
			bind:value={appCode}
			inputmode="numeric"
			autocomplete="one-time-code"
			maxlength={SIGN_IN_CODE_LENGTH}
			pattern={`[0-9]{${SIGN_IN_CODE_LENGTH}}`}
			required
			aria-describedby={describedBy}
		/>
		<Button type="submit" size="lg" class="w-full" disabled={flow.busy}>
			{#if flow.busy && !flow.sending}<Busy>Signing in</Busy>{:else}Sign in{/if}
		</Button>
		{#if onstartover}
			<Button variant="link" class="self-start px-0 text-sm" onclick={onstartover}>Use another account</Button>
		{/if}
	</form>
{:else if flow.step.kind === 'code'}
	{@const sentTo = flow.step.email}
	<form
		class="flex flex-col gap-3"
		onsubmit={(event) => {
			event.preventDefault();
			void flow.verifyCode(code);
		}}
	>
		<p class="break-words">We sent a {SIGN_IN_CODE_LENGTH}-digit code to <strong class="font-semibold">{sentTo}</strong>.</p>
		<label for="code" class="font-medium">Code</label>
		<Input
			id="code"
			bind:ref={codeField}
			bind:value={code}
			inputmode="numeric"
			autocomplete="one-time-code"
			maxlength={SIGN_IN_CODE_LENGTH}
			pattern={`[0-9]{${SIGN_IN_CODE_LENGTH}}`}
			required
			aria-describedby={describedBy}
		/>
		<Button type="submit" size="lg" class="w-full" disabled={flow.busy}>
			{#if flow.busy && !flow.sending}<Busy>Signing in</Busy>{:else}Sign in{/if}
		</Button>
		<div class="flex justify-between text-sm">
			<Button variant="link" class="px-0" onclick={() => flow.back()}>Use another email</Button>
			<Button variant="link" class="px-0" disabled={flow.busy} onclick={() => void flow.sendCode(sentTo)}>
				{#if flow.sending}<Busy>Sending</Busy>{:else}Send a new code{/if}
			</Button>
		</div>
	</form>
{:else}
	{#if methods && buttons}
		<!-- Wide enough apart that a button's Last used, rising above it, stays clear of the one before. -->
		<div class="flex flex-col {TAGGED_GAP}">
			{#each methods.providers as provider (provider)}
				<Button variant="outline" size="lg" class="relative w-full" disabled={flow.busy} onclick={() => void flow.withProvider(provider)}>
					{#if provider === 'google'}<img src={google} alt="" class="size-4" />{:else}<GithubMark class="size-4" />{/if}
					Continue with {PROVIDER_LABELS[provider]}
					{@render lastUsedTag(provider)}
				</Button>
			{/each}
			{#if passkey}
				<Button variant="outline" size="lg" class="relative w-full" disabled={flow.busy} onclick={() => void flow.withPasskey()}>
					<img src={passkeyBlack} alt="" class="size-4 dark:hidden" />
					<img src={passkeyWhite} alt="" class="hidden size-4 dark:block" />
					Sign in with a passkey
					{@render lastUsedTag('passkey')}
				</Button>
			{/if}
		</div>
		<div class="text-fg-muted flex items-center gap-3 text-sm" aria-hidden="true">
			<span class="h-px flex-1 bg-current opacity-30"></span>
			or
			<span class="h-px flex-1 bg-current opacity-30"></span>
		</div>
	{/if}

	<form
		class="flex flex-col {TAGGED_GAP}"
		onsubmit={(event) => {
			event.preventDefault();
			void flow.sendCode(email);
		}}
	>
		<div class="flex flex-col gap-2">
			<label for="email" class="font-medium">Email</label>
			<Input id="email" type="email" bind:value={email} autocomplete="email" placeholder="you@example.com" required aria-describedby={describedBy} />
		</div>
		<Button type="submit" size="lg" class="relative w-full" disabled={flow.busy}>
			{#if flow.sending}<Busy>Sending</Busy>{:else}Email me a code{/if}
			{@render lastUsedTag('email')}
		</Button>
	</form>
{/if}

{#if error}
	<p id={ERROR_ID} role="alert" class="text-danger-text text-sm">{error}</p>
{/if}
