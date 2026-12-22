<script lang="ts">
	import './layout.css';
	import { ModeWatcher } from 'mode-watcher';
	import { onMount } from 'svelte';
	import { accountSession } from '#lib/account/session.svelte.js';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { notePageShown } from '#lib/read-ahead.js';
	import { dropServedHead } from '#lib/served-head.js';
	import { holdsSession, supabase } from '#lib/supabase/client.js';
	import { MODE_OPTIONS } from '#lib/theme/mode-options.js';
	import { resumeClearing } from '#lib/worlds/clear-copies.js';
	import { setCloudContext } from '#lib/worlds/cloud.js';
	import { REALTIME_URL } from '$app/env/public';
	import { onNavigate } from '$app/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const client = supabase();
	accountSession.start(client);
	onMount(() => accountSession.recall(holdsSession()));
	onMount(notePageShown);
	onMount(() => void resumeClearing());
	// What the server wrote of the page it served is true of that page alone (PLAN D94).
	onNavigate(dropServedHead);
	const cloud = client && REALTIME_URL ? { client, realtimeUrl: REALTIME_URL, accounts: accountSession } : undefined;
	setCloudContext(cloud);

	// Signing in moves this browser's guest worlds to the account (PLAN D99), on any page. What
	// moves them is read once someone is signed in: a visitor's page loads none of it.
	$effect(() => {
		if (!cloud || accountSession.status !== 'signed-in') return;
		void import('#lib/worlds/claim.svelte.js').then(({ claims }) => claims.claimAll(cloud));
	});

	// The pictures this browser draws of the account's own worlds go to R2 as their thumbnails.
	$effect(() => {
		if (!cloud || accountSession.status !== 'signed-in') return;
		let stop: (() => void) | undefined;
		let signedOut = false;
		void import('#lib/worlds/thumbnail-uploads.js').then(({ sendThumbnails }) => {
			if (!signedOut) stop = sendThumbnails(cloud);
		});
		return () => {
			signedOut = true;
			stop?.();
		};
	});
</script>

<!-- The page's description and what a link's preview shows are the server's to write (`hooks.server.ts`). -->
<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<!-- The server writes the script that sets the theme before the first paint into every page's head. -->
<ModeWatcher {...MODE_OPTIONS} disableHeadScriptInjection />
<!-- At the foot's middle, the one part of it the editor keeps clear: the scale bar and the zoom stand in its corners. -->
<Toaster position="bottom-center" />
<Tooltip.Provider>
	{@render children()}
</Tooltip.Provider>
