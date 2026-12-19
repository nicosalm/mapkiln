<!--
	The admin area's stats (PLAN D49): accounts and worlds as of now, guests aside, whether people
	come back after their first week, sign-ups a day over the last month,
	and the largest worlds and the accounts with the most karma.
-->
<script lang="ts">
	import InfoIcon from '@lucide/svelte/icons/info';
	import { SITE } from '@map/shared';
	import { WORLD_MAX_BYTES } from '@map/sync';
	import { formatBytes } from '#lib/admin/format.js';
	import DailyBars from '#lib/components/admin/daily-bars.svelte';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const stats = $derived(data.stats);
	const count = (value: number) => value.toLocaleString('en-US');
	const PERCENT = 100;
	/** A world's share of the size limit, in whole percent; under one shows as such. */
	const shareOfLimit = (bytes: number) => {
		const percent = (bytes / WORLD_MAX_BYTES) * PERCENT;
		return percent < 1 ? 'Under 1%' : `${Math.round(percent)}%`;
	};
	const UNNAMED = 'No name';

	interface Figure {
		label: string;
		value: string;
		/** A further figure beside it, said plainly. */
		note?: string;
		/** What the figure counts, where its name does not say: behind its (i). */
		explains?: string;
	}
	const groups: { id: string; title: string; figures: Figure[] }[] = $derived([
		{
			id: 'accounts',
			title: 'Accounts',
			figures: [
				{ label: 'Accounts', value: count(stats.accounts) },
				{ label: 'New this week', value: count(stats.newThisWeek) },
				{ label: 'Seen this week', value: count(stats.seenThisWeek) },
				{ label: 'Seen this month', value: count(stats.seenThisMonth) },
				{
					label: 'Week-one retention',
					value:
						stats.firstWeekCohort === 0
							? 'No accounts yet'
							: `${count(stats.firstWeekReturned)} of ${count(stats.firstWeekCohort)}`,
					explains: 'Of the accounts made 7 to 14 days ago, those seen a week or more after joining.',
				},
			],
		},
		{
			id: 'worlds',
			title: 'Worlds',
			figures: [
				{ label: 'Worlds', value: count(stats.worlds), note: `${count(stats.worldsInTrash)} in the trash` },
				{ label: 'Shared by link', value: count(stats.sharedByLink) },
				{ label: 'In the gallery', value: count(stats.listed) },
				{
					label: 'Stored',
					value: formatBytes(stats.worldBytes),
					note: `${formatBytes(stats.versionBytes)} more in versions`,
				},
			],
		},
	]);
	const signups = $derived(stats.signups.map(({ day, accounts }) => ({ day, count: accounts })));
	const WEEK_DAYS = 7;
	/** What the month of sign-ups comes to, beside the chart of it. */
	const signupFigures = $derived.by(() => {
		const total = signups.reduce((sum, day) => sum + day.count, 0);
		const lastWeek = signups.slice(-WEEK_DAYS).reduce((sum, day) => sum + day.count, 0);
		const busiest = signups.reduce((best, day) => (day.count > best.count ? day : best), { day: '', count: 0 });
		return [
			{ label: 'Last 30 days', value: count(total) },
			{ label: 'Last 7 days', value: count(lastWeek) },
			{
				label: 'Busiest day',
				value: busiest.count === 0 ? 'None yet' : count(busiest.count),
				note: busiest.count === 0 ? undefined : DAY.format(new Date(`${busiest.day}T00:00:00Z`)),
			},
		];
	});
	const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

	const TABLE = 'w-full';
	const HEAD = 'text-fg-muted border-b text-left';
	const CELL = 'py-2 pr-6 align-baseline';
	const NUMBER = 'py-2 text-right align-baseline tabular-nums';
	const LINK = 'underline underline-offset-2';
	const TAG = 'text-fg-muted ml-2 rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
</script>

<svelte:head>
	<title>Stats · Admin · {SITE.name}</title>
</svelte:head>

{#snippet figures(list: Figure[])}
	<dl class="grid grid-cols-2 gap-x-6 gap-y-3 p-4 sm:grid-cols-3">
		{#each list as figure (figure.label)}
			<div class="flex flex-col">
				<dt class="text-fg-muted flex items-center gap-1 text-xs">
					{figure.label}
					{#if figure.explains}
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<button {...props} type="button" class="text-fg-muted hover:text-fg focus-visible:ring-focus-ring/50 rounded-full outline-none focus-visible:ring-3" aria-label="What {figure.label} counts">
										<InfoIcon class="size-3.5" />
									</button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content class="max-w-64">{figure.explains}</Tooltip.Content>
						</Tooltip.Root>
					{/if}
				</dt>
				<dd class="text-lg font-semibold tabular-nums">{figure.value}</dd>
				{#if figure.note}<dd class="text-fg-muted text-xs">{figure.note}</dd>{/if}
			</div>
		{/each}
	</dl>
{/snippet}

<div class={PAGE_COLUMN}>
	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
		{#each groups as group (group.id)}
			<section aria-labelledby="stats-{group.id}" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}><h2 id="stats-{group.id}" class={PANEL_TITLE}>{group.title}</h2></div>
				{@render figures(group.figures)}
			</section>
		{/each}
	</div>

	<section aria-labelledby="stats-signups" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="stats-signups" class={PANEL_TITLE}>Sign-ups</h2></div>
		{@render figures(signupFigures)}
		<div class="{PAGE_PANEL_BODY} pt-0">
			<DailyBars title="Daily sign-ups, last 30 days (UTC)" days={signups} units={['account', 'accounts']} />
		</div>
	</section>

	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">

	<section aria-labelledby="stats-largest" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="stats-largest" class={PANEL_TITLE}>Largest worlds</h2></div>
		<div class={PAGE_PANEL_BODY}>
		{#if stats.largestWorlds.length === 0}
			<p class="text-fg-muted">No world has stored anything yet.</p>
		{:else}
			<table class={TABLE}>
				<thead>
					<tr class={HEAD}>
						<th scope="col" class="{CELL} font-normal">World</th>
						<th scope="col" class="{CELL} font-normal">Owner</th>
						<th scope="col" class="{NUMBER} pr-6 font-normal">Size</th>
						<th scope="col" class="{NUMBER} font-normal">Of {formatBytes(WORLD_MAX_BYTES)}</th>
					</tr>
				</thead>
				<tbody class="divide-y">
					{#each stats.largestWorlds as world (world.id)}
						<tr>
							<td class={CELL}>{world.name}{#if world.deletedAt}<span class={TAG}>In the trash</span>{/if}</td>
							<td class="{CELL} break-all">
								<a href="/admin/accounts/{world.ownerId}" class={LINK}>{world.ownerName ?? world.ownerEmail ?? UNNAMED}</a>
							</td>
							<td class="{NUMBER} pr-6">{formatBytes(world.docBytes)}</td>
							<td class={NUMBER}>{shareOfLimit(world.docBytes)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
		</div>
	</section>

	<section aria-labelledby="stats-karma" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="stats-karma" class={PANEL_TITLE}>Most karma</h2></div>
		<div class={PAGE_PANEL_BODY}>
		{#if stats.mostKarma.length === 0}
			<p class="text-fg-muted">No listed world has a vote yet.</p>
		{:else}
			<table class={TABLE}>
				<thead>
					<tr class={HEAD}>
						<th scope="col" class="{CELL} font-normal">Account</th>
						<th scope="col" class="{NUMBER} font-normal">Karma</th>
					</tr>
				</thead>
				<tbody class="divide-y">
					{#each stats.mostKarma as account (account.id)}
						<tr>
							<td class="{CELL} break-all">
								<a href="/admin/accounts/{account.id}" class={LINK}>{account.name ?? account.email ?? UNNAMED}</a>
							</td>
							<td class={NUMBER}>{count(account.karma)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
		</div>
	</section>
	</div>
</div>
