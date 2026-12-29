<!--
	The notice an admin sets for the whole site, one line over the bar of every page, the editor's
	too. It is in the page's first frame, since the server writes it with the page. Dismissed, it
	stays away in this browser until its words change.
-->
<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { z } from 'zod';
	import { kept } from '../../kept';
	import { NOTICE_DISMISSED_KEY, servedStatus } from '../../site-status';
	import { Button } from '../ui/button/index.js';
	import { SITE_COLUMN } from './site.js';

	let {
		notice = servedStatus().notice,
		wide = false,
	}: {
		notice?: string;
		/** Runs to the window's edges, as the editor's bar under it does, and not to the site's column. */
		wide?: boolean;
	} = $props();

	const dismissed = kept(NOTICE_DISMISSED_KEY, z.string());
	let last = $state(dismissed.read());

	function dismiss() {
		if (notice) dismissed.keep(notice);
		last = notice;
	}
</script>

{#if notice && notice !== last}
	<section aria-label="Notice" class="bg-foreground text-background shrink-0 font-sans text-sm [html[data-notice-dismissed]_&]:hidden" data-slot="site-notice">
		<div class={[wide ? 'px-3' : SITE_COLUMN, 'flex items-center gap-3 py-1.5']}>
			<p class="min-w-0 flex-1 font-medium">{notice}</p>
			<Button variant="ghost" size="icon-sm" class="text-background hover:bg-background/15 hover:text-background shrink-0" aria-label="Dismiss" onclick={dismiss}>
				<XIcon />
			</Button>
		</div>
	</section>
{/if}
