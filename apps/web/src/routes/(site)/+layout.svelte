<!--
	Every page of the site but the editor: the page scrolls under its header, which stays put,
	solid, and the footer ends the page, standing at the window's foot when the page is shorter.
	Its pages are set in the site's face, Kiln Sans.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { WORLDS_PATH } from '#lib/components/site/site.js';
	import SiteFooter from '#lib/components/site/site-footer.svelte';
	import SiteHeader from '#lib/components/site/site-header.svelte';
	import { listWorlds } from '#lib/worlds/world-list.js';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/** Whether this browser holds any world, so the header can lead to them; someone signed in has their account's. */
	let guestWorlds = $state(false);
	const worlds = $derived(guestWorlds || accountSession.status === 'signed-in');
	const current = $derived(page.url.pathname);

	onMount(() => {
		void listWorlds().then((found) => {
			guestWorlds = found.length > 0;
		});
	});
</script>

<div class="bg-surface-sunken font-site h-full overflow-y-auto">
	<div class="flex min-h-full flex-col">
		<SiteHeader {worlds} {current} start={current !== WORLDS_PATH} heroStart={current === '/'} />
		<main class="flex-1">
			{@render children()}
		</main>
		<SiteFooter />
	</div>
</div>
