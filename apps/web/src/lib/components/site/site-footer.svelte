<!--
	The foot of every site page (PLAN D105, D131): the wordmark leading home with a line saying what
	MapKiln is and the way to the Discord, the site's pages in labelled columns keyed as a map's
	legend keys its colors, the copyright line in a bar of its own, and the mascot standing on the
	footer's top line over the wordmark's kiln, its flame warming the line.
-->
<script lang="ts">
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import { SITE } from '@map/shared';
	import { CHECK_CONNECTION } from '../../failures';
	import { notify } from '../../notify';
	import type { SupportKind } from '../../support/support';
	import Ember from '../brand/ember.svelte';
	import Wordmark, { WORDMARK } from '../brand/wordmark.svelte';
	import DiscordMark from '../brands/discord-mark.svelte';
	import { Button } from '../ui/button/index.js';
	import { DISCORD_PATH, HOME_PATH, PUBLIC_PAGE_WORDS, SITE_COLUMN, SITE_LINK_GROUPS, type SiteLinkGroup } from './site.js';

	let { groups = SITE_LINK_GROUPS }: { groups?: readonly SiteLinkGroup[] } = $props();

	const year = new Date().getFullYear();
	const shown = $derived(groups.filter((group) => group.links.length > 0));
	const FOCUS = 'rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-focus-ring/50';
	/** The wordmark's height; the mascot stands over its kiln, as far across. */
	const MARK_HEIGHT_REM = 1.5;
	const KILN_FROM_LEFT_REM = (MARK_HEIGHT_REM * WORDMARK.kilnCenterX) / WORDMARK.height;
	/** What MapKiln is: the landing page's first sentence. */
	const WHAT = `${PUBLIC_PAGE_WORDS[HOME_PATH].summary.split('. ')[0]}.`;
	const NEW_TAB = '(opens in a new tab)';
	const LINK = `text-fg-muted hover:text-fg inline-flex items-center gap-0.5 transition-colors ${FOCUS}`;

	/** The form is read as someone comes to an entry that opens it, so a page loads none of it. */
	const readForm = () => import('../../support/support-dialog.svelte');
	const readAhead = () => void readForm().catch(() => undefined);
	let SupportDialog = $state.raw<Awaited<ReturnType<typeof readForm>>['default']>();
	let formKind = $state<SupportKind>('contact');
	let formOpen = $state(false);

	async function openForm(kind: SupportKind) {
		try {
			SupportDialog = (await readForm()).default;
			formKind = kind;
			formOpen = true;
		} catch (error) {
			console.error('Reading the support form failed', error);
			notify.error('Could not open the form', { description: CHECK_CONNECTION });
		}
	}
</script>

<footer class="bg-surface relative mt-12 border-t">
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
	<div class="{SITE_COLUMN} grid gap-10 py-12 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
		<div class="flex flex-col items-start gap-4">
			<a href="/" class="group/brand w-fit {FOCUS}">
				<Wordmark class="block w-auto" style="height: {MARK_HEIGHT_REM}rem" />
			</a>
			<p class="text-fg-muted max-w-xs text-sm">{WHAT}</p>
			<Button href={DISCORD_PATH} target="_blank" rel="noopener noreferrer" variant="outline" size="sm" class="font-sans">
				<DiscordMark class="size-4" />Join the Discord<ArrowUpRightIcon class="size-3" /><span class="sr-only">{NEW_TAB}</span>
			</Button>
		</div>
		{#if shown.length > 0}
			<nav aria-label="Site" class="grid grid-cols-2 gap-8 sm:grid-cols-4">
				{#each shown as group (group.label)}
					<div class="flex flex-col gap-3">
						<h2 class="text-fg flex items-center gap-2 text-sm font-semibold">
							{#if group.swatch}<span class="size-2.5 rounded-[2px] {group.swatch}" aria-hidden="true" data-slot="swatch"></span>{/if}
							{group.label}
						</h2>
						<ul class="flex flex-col gap-2 text-sm">
							{#each group.links as link (link.label)}
								<li>
									{#if 'form' in link}
										<button
											type="button"
											aria-haspopup="dialog"
											class={LINK}
											onpointerenter={readAhead}
											onfocus={readAhead}
											onclick={() => void openForm(link.form)}>{link.label}</button
										>
									{:else}
										<a
											href={link.href}
											target={link.external ? '_blank' : undefined}
											rel={link.external ? 'noopener noreferrer' : undefined}
											class={LINK}
										>
											{link.label}
											{#if link.external}
												<ArrowUpRightIcon class="size-3" />
												<span class="sr-only">{NEW_TAB}</span>
											{/if}
										</a>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</nav>
		{/if}
	</div>
	<div class="border-t">
		<p class="{SITE_COLUMN} text-fg-muted py-4 text-xs">© {year} {SITE.name}</p>
	</div>
</footer>

{#if SupportDialog}<SupportDialog bind:open={formOpen} kind={formKind} />{/if}
