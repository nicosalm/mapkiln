<script lang="ts">
	import './layout.css';
	import { SITE } from '@map/shared';
	import { ModeWatcher } from 'mode-watcher';
	import { accountSession } from '#lib/account/session.svelte.js';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { supabase } from '#lib/supabase/client.js';
	import { claims } from '#lib/worlds/claim.svelte.js';
	import { setCloudContext } from '#lib/worlds/cloud.js';
	import { sendThumbnails } from '#lib/worlds/thumbnail-uploads.js';
	import { REALTIME_URL } from '$app/env/public';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const client = supabase();
	accountSession.start(client);
	const cloud = client && REALTIME_URL ? { client, realtimeUrl: REALTIME_URL, accounts: accountSession } : undefined;
	setCloudContext(cloud);

	// Signing in moves this browser's guest worlds to the account (PLAN D99), on any page.
	$effect(() => {
		if (cloud && accountSession.status === 'signed-in') void claims.claimAll(cloud);
	});

	// The pictures this browser draws of the account's own worlds go to R2 as their thumbnails.
	$effect(() => {
		if (cloud && accountSession.status === 'signed-in') return sendThumbnails(cloud);
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="description" content={SITE.tagline} />
</svelte:head>

<ModeWatcher />
<Toaster position="bottom-right" />
<Tooltip.Provider>
	{@render children()}
</Tooltip.Provider>
