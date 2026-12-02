<!--
	Cloudflare Turnstile, the check against bots at sign-up (PLAN D95). It shows itself only when
	Cloudflare judges a person needs to act, and hands each token it earns to `tokens`.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { CaptchaTokens } from '../../account/captcha';

	let { siteKey, tokens }: { siteKey: string; tokens: CaptchaTokens } = $props();

	const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
	const ACTION = 'sign-in';

	interface Turnstile {
		render(element: HTMLElement, options: Record<string, unknown>): string;
		reset(widget: string): void;
		remove(widget: string): void;
	}
	type WithTurnstile = typeof globalThis & { turnstile?: Turnstile };

	let host: HTMLDivElement;

	function loadScript(): Promise<Turnstile> {
		const loaded = (globalThis as WithTurnstile).turnstile;
		if (loaded) return Promise.resolve(loaded);
		return new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = SCRIPT;
			script.async = true;
			script.onload = () => {
				const turnstile = (globalThis as WithTurnstile).turnstile;
				if (turnstile) resolve(turnstile);
				else reject(new Error('Turnstile did not load'));
			};
			script.onerror = () => reject(new Error('Turnstile did not load'));
			document.head.appendChild(script);
		});
	}

	onMount(() => {
		let widget: string | undefined;
		let turnstile: Turnstile | undefined;
		void loadScript().then((loaded) => {
			turnstile = loaded;
			widget = loaded.render(host, {
				sitekey: siteKey,
				action: ACTION,
				appearance: 'interaction-only',
				theme: 'auto',
				callback: (token: string) => tokens.give(token),
				'expired-callback': () => tokens.expire(),
			});
		});
		tokens.resetWidget = () => {
			if (turnstile && widget) turnstile.reset(widget);
		};
		return () => {
			if (turnstile && widget) turnstile.remove(widget);
		};
	});
</script>

<div bind:this={host}></div>
