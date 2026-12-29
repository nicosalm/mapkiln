<!--
	What stands around every page but the editor, and around the page shown in place of one that
	could not be (PLAN D115): the page scrolls under the bar, which stays put, solid. It scrolls
	with the window, as any page of the web does, so a page opens at its top, Back returns to where
	a page was left, and the keys that scroll a page scroll this one. A page of the site is set in
	the site's face, Kiln Sans, and ends in the footer, which stands at the window's foot when the
	page is shorter. A page of the app (Your worlds, Account, Admin) is set in the interface's face
	at the editor's sizes, with a footer on Your worlds, Account and the admin area alone
	(`appPageHasFooter`); the footer is in the site's face wherever it stands.
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { accountSession } from '../../account/session.svelte';
	import { servedStatus } from '../../site-status';
	import { holdsWorlds, listWorlds } from '../../worlds/world-list';
	import { NO_START_PAGES, OWN_START_PAGES } from './site';
	import SiteFooter from './site-footer.svelte';
	import SiteHeader from './site-header.svelte';
	import SiteNotice from './site-notice.svelte';

	/** What the page's styles know the frame by (`layout.css`): the window keeps room for its scroll bar under one. */
	const SITE_FRAME_SLOT = 'site-frame';

	let {
		family = 'site',
		footer = family === 'site',
		children,
	}: { family?: 'site' | 'app'; footer?: boolean; children: Snippet } = $props();

	const current = $derived(page.url.pathname);
	/** The site's notice: from the page's head, or as the admin area's data has it while that is drawn on the server. */
	const notice = $derived(servedStatus().notice ?? page.data.notice);
	/** Whether this browser holds any world: as last noted here until its list is read. */
	let guestWorlds = $state(holdsWorlds());
	/**
	 * Whether the bar offers Start drawing: on the site's pages, to someone known to have no worlds
	 * to go to, neither in this browser nor in an account. A page of the app makes worlds itself.
	 */
	const start = $derived(
		family === 'site' &&
			!NO_START_PAGES.includes(current) &&
			!guestWorlds &&
			accountSession.status !== 'loading' &&
			accountSession.status !== 'signed-in',
	);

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

<div class={['bg-surface-sunken flex min-h-full flex-col', family === 'site' && 'font-site']} data-slot={SITE_FRAME_SLOT}>
	<SiteNotice {notice} />
	<SiteHeader {start} {current} ownStart={OWN_START_PAGES.includes(current)} />
	<main class="flex-1">
		{@render children()}
	</main>
	<!-- A page that ends in a band meets the footer's line with no ground between them. -->
	{#if footer}<div class="font-site [main:has(>[data-slot=site-band]:last-child)+&_footer]:mt-0"><SiteFooter /></div>{/if}
</div>
