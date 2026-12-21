<!--
	What the editor says of a world it could not open (PLAN D21, D41): a public link that no longer
	opens one, a world this account may not open, or a world that is not in this browser, which
	signing in may find.
-->
<script lang="ts">
	import type { SessionStatus } from '../account/session.svelte';
	import InkSprite from '../components/brand/ink-sprite.svelte';
	import { KEEP } from '../components/brand/scenes/keep.js';
	import { WORLDS_PATH } from '../components/site/site.js';
	import { Button } from '../components/ui/button/index.js';

	let {
		byLink,
		session,
		signInHref,
	}: {
		/** It was opened by a public link. */
		byLink: boolean;
		session: SessionStatus;
		/** The sign-in page, returning to this world. */
		signInHref: string;
	} = $props();

	interface Missing {
		title: string;
		why: string;
		/** Signing in may find it. */
		signIn?: true;
	}

	const NOT_HERE = 'This world isn’t in this browser.';

	const missing = $derived.by((): Missing => {
		if (byLink) {
			return {
				title: 'This link no longer opens a world.',
				why: 'Its owner may have closed the link or made a new one. Ask them for the new link.',
			};
		}
		if (session === 'signed-in') {
			return {
				title: 'You can’t open this world.',
				why: 'It may have been deleted, or it is not shared with the account you are signed in to.',
			};
		}
		if (session === 'unavailable') {
			return {
				title: NOT_HERE,
				why: 'Worlds are saved in the browser where they were made. Import a .world backup from the worlds page to open it here.',
			};
		}
		return {
			title: NOT_HERE,
			why: 'A guest’s worlds are kept in the browser where they were made. If this one is in an account, or was shared with you, sign in to open it.',
			signIn: true,
		};
	});
</script>

<div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
	<!-- A window too short for the picture and the words shows the words. -->
	<div class="mb-4 [@media(max-height:32rem)]:hidden"><InkSprite rows={KEEP} /></div>
	<p class="font-medium">{missing.title}</p>
	<p class="text-fg-muted max-w-sm text-sm">{missing.why}</p>
	<div class="flex flex-wrap justify-center gap-2">
		{#if missing.signIn}<Button href={signInHref}>Sign in</Button>{/if}
		<Button href={WORLDS_PATH} variant={missing.signIn ? 'outline' : 'default'}>Go to your worlds</Button>
	</div>
</div>
