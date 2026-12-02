<script lang="ts">
	import './layout.css';
	import { SITE } from '@map/shared';
	import { ModeWatcher } from 'mode-watcher';
	import { accountSession } from '#lib/account/session.svelte.js';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { supabase } from '#lib/supabase/client.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	accountSession.start(supabase());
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
