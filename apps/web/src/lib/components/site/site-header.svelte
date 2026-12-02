<!--
	The top of every site page, in the page's column: the wordmark leading home, the site's pages,
	the way to your worlds once this browser holds any, Start drawing (left out where New world
	stands on the page already, and on a phone, where the editor cannot be used) and the theme. It
	stays at the top as the page scrolls under it, solid. On the landing page its Start drawing
	opens out only once the hero's own has scrolled away.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { startWorld } from '../../worlds/start.js';
	import AccountControl from '../account/account-control.svelte';
	import Wordmark from '../brand/wordmark.svelte';
	import { Button } from '../ui/button/index.js';
	import { HERO_START_ID, SITE_COLUMN, SITE_NAV, WORLDS_PATH } from './site.js';

	let {
		worlds = false,
		start = true,
		heroStart = false,
		current,
	}: {
		worlds?: boolean;
		start?: boolean;
		/** The page has its own Start drawing in its hero, on screen when the page opens. */
		heroStart?: boolean;
		current?: string;
	} = $props();

	/** Whether the page's own Start drawing is on screen, so the header's would repeat it. */
	let heroStartShown = $state(untrack(() => heroStart));
	/** A page change sets the button at once; only scrolling opens or closes it with motion. */
	let instant = $state(true);

	/**
	 * The header stays as pages change under it, so on each page it starts from what the page
	 * says of its hero, then watches the page's own Start drawing scroll in and out of view.
	 */
	$effect(() => {
		void current;
		instant = true;
		heroStartShown = heroStart;
		let watcher: IntersectionObserver | undefined;
		const settle = requestAnimationFrame(() => {
			instant = false;
		});
		const heroButton = document.getElementById(HERO_START_ID);
		if (heroButton) {
			watcher = new IntersectionObserver(([entry]) => {
				heroStartShown = entry?.isIntersecting ?? false;
			});
			watcher.observe(heroButton);
		}
		return () => {
			cancelAnimationFrame(settle);
			watcher?.disconnect();
		};
	});

	/** Between the bar's controls; Start drawing keeps the same space after it, inside its fold. */
	const CONTROLS_GAP = 'gap-2';
	const START_TRAIL = 'pr-2';
	const LINK = 'text-fg hover:text-fg-muted focus-visible:ring-focus-ring/50 rounded-sm font-medium outline-none focus-visible:ring-3 max-sm:hidden';
	const links = $derived([...SITE_NAV, ...(worlds ? [{ label: 'Your worlds', href: WORLDS_PATH }] : [])]);
</script>

<header class="bg-surface-sunken sticky top-0 z-10 shrink-0 border-b">
	<div class="{SITE_COLUMN} flex h-16 items-center justify-between gap-6">
		<a href="/" class="group/brand focus-visible:ring-focus-ring/50 shrink-0 rounded-sm outline-none focus-visible:ring-3">
			<Wordmark class="h-6.5 w-auto" />
		</a>
		<nav aria-label="Main" class="flex items-center gap-7">
			{#each links as link (link.href)}
				<a href={link.href} class={LINK} aria-current={current === link.href ? 'page' : undefined}>{link.label}</a>
			{/each}
			<div class="flex items-center">
				<!-- Start drawing carries the space after it inside the part that folds away, so the links stand as far from whatever comes first. -->
				{#if start}
					<div
						class={[
							'grid max-sm:hidden',
							!instant && 'transition-[grid-template-columns,opacity] duration-(--duration-warm) ease-out motion-reduce:transition-none',
							heroStartShown ? 'grid-cols-[0fr] opacity-0' : 'grid-cols-[1fr]',
						]}
						inert={heroStartShown}
					>
						<div class="overflow-hidden">
							<div class={START_TRAIL}>
								<Button onclick={startWorld}>Start drawing</Button>
							</div>
						</div>
					</div>
				{/if}
				<div class="flex items-center {CONTROLS_GAP}">
					<AccountControl />
				</div>
			</div>
		</nav>
	</div>
</header>
