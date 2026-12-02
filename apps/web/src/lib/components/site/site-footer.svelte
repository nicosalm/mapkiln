<!--
	The foot of every site page, after TigerBeetle's: the wordmark leading home, the site's pages
	in labelled columns below it (those not built yet as plain text, dimmed), the copyright line
	centered at the foot, and the mascot standing on the footer's top line over the wordmark's kiln,
	its flame warming the line.
-->
<script lang="ts">
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import { SITE } from '@map/shared';
	import Ember from '../brand/ember.svelte';
	import Wordmark, { WORDMARK } from '../brand/wordmark.svelte';
	import { SITE_COLUMN, SITE_LINK_GROUPS, type SiteLinkGroup } from './site.js';

	let { groups = SITE_LINK_GROUPS }: { groups?: readonly SiteLinkGroup[] } = $props();

	const year = new Date().getFullYear();
	const shown = $derived(groups.filter((group) => group.links.length > 0));
	const FOCUS = 'rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50';
	/** The wordmark's height; the mascot stands over its kiln, as far across. */
	const MARK_HEIGHT_REM = 1.5;
	const KILN_FROM_LEFT_REM = (MARK_HEIGHT_REM * WORDMARK.kilnCenterX) / WORDMARK.height;
</script>

<footer class="relative mt-12 border-t">
	<div class="pointer-events-none absolute inset-x-0 bottom-[calc(100%+1px)]">
		<div class={SITE_COLUMN}>
			<div class="relative h-0">
				<div
					class="absolute top-0 h-px w-32 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,var(--brand-flame),transparent)]"
					style="left: {KILN_FROM_LEFT_REM}rem"
				></div>
				<Ember class="absolute bottom-0 -translate-x-1/2" style="left: {KILN_FROM_LEFT_REM}rem" />
			</div>
		</div>
	</div>
	<div class="{SITE_COLUMN} flex flex-col gap-10 py-8">
		<a href="/" class="group/brand w-fit {FOCUS}">
			<Wordmark class="block w-auto" style="height: {MARK_HEIGHT_REM}rem" />
		</a>
		{#if shown.length > 0}
			<nav aria-label="Site" class="grid grid-cols-2 gap-8 sm:grid-cols-4">
				{#each shown as group (group.label)}
					<!-- A column with no page built yet is only shown: a screen reader is spared names that lead nowhere. -->
					<div class="flex flex-col gap-3" aria-hidden={group.links.some((link) => link.href) ? undefined : 'true'}>
						<h2 class="text-fg text-sm font-semibold">{group.label}</h2>
						<ul class="flex flex-col gap-2 text-sm">
							{#each group.links as link (link.label)}
								{#if link.href}
									<li>
										<a
											href={link.href}
											target={link.external ? '_blank' : undefined}
											rel={link.external ? 'noopener noreferrer' : undefined}
											class="text-fg-muted hover:text-fg inline-flex items-center gap-0.5 transition-colors {FOCUS}"
										>
											{link.label}
											{#if link.external}
												<ArrowUpRightIcon class="size-3" />
												<span class="sr-only">(opens in a new tab)</span>
											{/if}
										</a>
									</li>
								{:else}
									<li class="text-fg-muted/50 cursor-default" aria-hidden="true">{link.label}</li>
								{/if}
							{/each}
						</ul>
					</div>
				{/each}
			</nav>
		{/if}
		<p class="text-fg-muted text-center text-xs">Copyright © {year} {SITE.name}. All Rights Reserved.</p>
	</div>
</footer>
