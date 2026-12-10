<!--
	What stands around every page but the editor, and around the page shown in place of one that
	could not be (PLAN D115): the page scrolls under the bar, which stays put, solid. A page of the
	site is set in the site's face, Kiln Sans, and ends in the footer, which stands at the window's
	foot when the page is shorter. A page of the app (Your worlds, Account, Admin) is set in the
	interface's face at the editor's sizes, with no footer.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { accountSession } from '../../account/session.svelte';
	import { listWorlds } from '../../worlds/world-list';
	import SiteFooter from './site-footer.svelte';
	import SiteHeader from './site-header.svelte';

	let { family = 'site', children }: { family?: 'site' | 'app'; children: Snippet } = $props();

	/** Whether this browser holds any world, once its list is read. */
	let guestWorlds = $state<boolean>();
	/**
	 * Whether the bar offers Start drawing: on the site's pages, to someone known to have no worlds
	 * to go to, neither in this browser nor in an account. A page of the app makes worlds itself.
	 */
	const start = $derived(
		family === 'site' &&
			guestWorlds === false &&
			accountSession.status !== 'loading' &&
			accountSession.status !== 'signed-in',
	);
	const current = $derived(page.url.pathname);

	onMount(() => {
		// A browser that cannot say holds none, as far as the bar goes.
		void listWorlds().then(
			(found) => {
				guestWorlds = found.length > 0;
			},
			() => {
				guestWorlds = false;
			},
		);
	});
</script>

<div class={['bg-surface-sunken h-full overflow-y-auto', family === 'site' && 'font-site']}>
	<div class="flex min-h-full flex-col">
		<SiteHeader {start} {current} heroStart={current === '/'} />
		<main class="flex-1">
			{@render children()}
		</main>
		{#if family === 'site'}<SiteFooter />{/if}
	</div>
</div>
