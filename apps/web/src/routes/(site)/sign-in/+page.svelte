<!--
	Signing in and signing up (PLAN D53, D95, M5): one page for both, with Google, GitHub, a code by
	email and a passkey, the way used last in this browser marked, and the check against bots at
	sign-up. Worlds made before signing in come along (D100). A mock until M5: nothing signs in.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import google from '#lib/assets/brands/google.svg';
	import passkeyBlack from '#lib/assets/brands/passkey-black.svg';
	import passkeyWhite from '#lib/assets/brands/passkey-white.svg';
	import GithubMark from '#lib/components/mock/github-mark.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { TODO_FRAME } from '#lib/components/site/todo.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';

	/** The way this browser last signed in, marked so returning people find it (D53). */
	const LAST_USED = 'google';
</script>

<svelte:head>
	<title>Sign in · {SITE.name}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex justify-center py-20">
	<section aria-labelledby="sign-in" class="flex w-full max-w-sm flex-col gap-6 rounded-md p-6 {TODO_FRAME}">
		<div class="flex flex-col gap-2">
			<h1 id="sign-in" class="text-3xl font-semibold tracking-tight">Sign in to MapKiln</h1>
			<p class="text-fg-muted">New here? This makes your account. Worlds you made before signing in come with you.</p>
		</div>

		<div class="flex flex-col gap-3">
			<Button variant="outline" size="lg" class="relative w-full">
				<img src={google} alt="" class="size-4" />
				Continue with Google
				{#if LAST_USED === 'google'}<span class="bg-surface text-fg-muted absolute -top-2.5 right-3 rounded-full border px-2 text-xs leading-5 font-normal">Last used</span>{/if}
			</Button>
			<Button variant="outline" size="lg" class="w-full">
				<GithubMark class="size-4" />
				Continue with GitHub
			</Button>
			<Button variant="outline" size="lg" class="w-full">
				<img src={passkeyBlack} alt="" class="size-5 dark:hidden" />
				<img src={passkeyWhite} alt="" class="hidden size-5 dark:block" />
				Sign in with a passkey
			</Button>
		</div>

		<div class="text-fg-muted flex items-center gap-3 text-sm">
			<span class="h-px flex-1 bg-current opacity-30"></span>
			or
			<span class="h-px flex-1 bg-current opacity-30"></span>
		</div>

		<div class="flex flex-col gap-2">
			<label for="email" class="font-medium">Email</label>
			<Input id="email" type="email" placeholder="you@example.com" readonly />
			<Button size="lg" class="w-full">Email me a code</Button>
		</div>

		<TodoNote>The check against bots at sign-up (Turnstile, D95) stands here.</TodoNote>

		<p class="text-fg-muted text-sm">
			By continuing you agree to the <TodoNote inline>Terms</TodoNote> and the <TodoNote inline>Privacy policy</TodoNote> (D92).
		</p>
		<TodoNote>Mock: sign-in arrives in M5 (D53). Nothing here signs in.</TodoNote>
	</section>
</div>
