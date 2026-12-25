<!--
	The bar over every page but the editor (PLAN D115): the wordmark leading home, the site's pages
	with the one open marked, then Start drawing where the page offers it, and the account. Its
	band runs the window's width and its content keeps to the page's column, so the wordmark and
	the account stand over the edges of what lies below. Everything in it is set at one size, in
	the interface's face, whatever face the page under it is set in. It stays at the top as the
	page scrolls under it, solid. On the landing page its Start drawing appears, at once and in a
	place kept for it, only once the hero's own has scrolled away (PLAN D131). A phone has the pages in a menu and no Start drawing, since the
	editor cannot be used there.
-->
<script lang="ts">
	import MenuIcon from '@lucide/svelte/icons/menu';
	import { untrack } from 'svelte';
	import MenuButton from '../../editor/menu-button.svelte';
	import { BAR_BAND, BAR_HEIGHT, HELD } from '../../styles/surfaces.js';
	import { START_AHEAD, startDrawing, starting } from '../../worlds/start-drawing.svelte.js';
	import AccountControl from '../account/account-control.svelte';
	import Wordmark from '../brand/wordmark.svelte';
	import Busy from '../busy.svelte';
	import { Button } from '../ui/button/index.js';
	import * as DropdownMenu from '../ui/dropdown-menu/index.js';
	import { HERO_START_ID, SITE_COLUMN, SITE_NAV } from './site.js';

	let {
		start = false,
		heroStart = false,
		current,
	}: {
		/** Whether the bar offers Start drawing: to someone with no worlds yet, on a page with no way of its own to make one. */
		start?: boolean;
		/** The page has its own Start drawing in its hero, on screen when the page opens. */
		heroStart?: boolean;
		current?: string;
	} = $props();

	/** Whether the page's own Start drawing is on screen, so the header's would repeat it. */
	let heroStartShown = $state(untrack(() => heroStart));

	/**
	 * The header stays as pages change under it, so on each page it starts from what the page
	 * says of its hero, then watches the page's own Start drawing scroll in and out of view.
	 */
	$effect(() => {
		void current;
		heroStartShown = heroStart;
		let watcher: IntersectionObserver | undefined;
		const heroButton = document.getElementById(HERO_START_ID);
		if (heroButton) {
			watcher = new IntersectionObserver(([entry]) => {
				heroStartShown = entry?.isIntersecting ?? false;
			});
			watcher.observe(heroButton);
		}
		return () => watcher?.disconnect();
	});

	const MENU_LABEL = 'Menu';
	/** Between the bar's buttons; Start drawing keeps the same space after it, kept while it is hidden. */
	const BUTTONS_GAP = 'gap-2';
	const BUTTON_TRAIL = 'pr-2';
	const HOME = 'group/brand focus-visible:ring-focus-ring/50 shrink-0 rounded-sm outline-none focus-visible:ring-3';
	const PAGE_LINK = `text-fg-muted hover:text-fg held:text-fg ${HELD}`;
	const isCurrent = (href: string) => (current === href ? 'page' : undefined);
</script>

<header class="{BAR_BAND} sticky top-0 z-10 font-sans">
	<div class="{SITE_COLUMN} {BAR_HEIGHT} flex items-center gap-5">
		<a href="/" class={HOME}>
			<Wordmark class="h-5 w-auto" />
		</a>
		<nav aria-label="Main" class="flex items-center gap-1 max-sm:hidden">
			{#each SITE_NAV as link (link.href)}
				<Button href={link.href} variant="ghost" class={PAGE_LINK} aria-current={isCurrent(link.href)}>{link.label}</Button>
			{/each}
		</nav>
		<div class="ml-auto flex items-center">
			{#if start}
				<!-- Its place is kept while the page's own is on screen, so it appears with nothing in the bar moving. -->
				<div class={['max-sm:hidden', BUTTON_TRAIL, heroStartShown && 'invisible']} inert={heroStartShown}>
					<Button {...START_AHEAD} onclick={() => startDrawing()}>
						{#if starting.now === 'blank'}<Busy>Starting</Busy>{:else}Start drawing{/if}
					</Button>
				</div>
			{/if}
			<div class="flex items-center {BUTTONS_GAP}">
				<div class="sm:hidden">
					<MenuButton label={MENU_LABEL} icon={MenuIcon}>
						{#each SITE_NAV as link (link.href)}
							<DropdownMenu.Item>
								{#snippet child({ props })}
									<a href={link.href} {...props} aria-current={isCurrent(link.href)}>{link.label}</a>
								{/snippet}
							</DropdownMenu.Item>
						{/each}
					</MenuButton>
				</div>
				<AccountControl />
			</div>
		</div>
	</div>
</header>
