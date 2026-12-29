<!--
	The admin area's stats (PLAN D49): the headline figures in a row of tiles, then the accounts by
	last activity, the worlds, collaboration and supporters each as a list of figures, sign-ups a day
	over the last month with their trend, each day leading to who signed up, and the largest worlds
	beside the accounts with the most karma. A figure whose name does not say what it counts says so behind its (i).
-->
<script lang="ts">
	import InfoIcon from '@lucide/svelte/icons/info';
	import { WORLD_MAX_BYTES } from '@map/sync';
	import { formatBytes } from '#lib/admin/format.js';
	import { SIGNUP_RANGE_PARAM, SIGNUPS_DAYS_PARAM, SIGNUPS_FROM_PARAM, SIGNUPS_PATH, type SignupRange } from '#lib/admin/signup-range.js';
	import { SignupsSchema } from '#lib/admin/signups.js';
	import DailyBars from '#lib/components/admin/daily-bars.svelte';
	import RingChart from '#lib/components/admin/ring-chart.svelte';
	import SignupsDialog from '#lib/components/admin/signups-dialog.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import { PAGE_CARD, PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE, TAG } from '#lib/styles/surfaces.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const stats = $derived(data.stats);
	const count = (value: number) => value.toLocaleString('en-US');
	const PERCENT = 100;
	/** One count as a share of another, in whole percent. */
	const share = (part: number, whole: number) => (whole === 0 ? '0%' : `${Math.round((part / whole) * PERCENT)}%`);
	/** A small share, to one decimal place, as a conversion rate is read. */
	const fineShare = (part: number, whole: number) => (whole === 0 ? '0.0%' : `${((part / whole) * PERCENT).toFixed(1)}%`);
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

	const RETENTION_EXPLAINS = 'Accounts created 7 to 14 days ago that returned 7 or more days after signing up.';

	const tiles: Figure[] = $derived([
		{ label: 'Accounts', value: count(stats.accounts), note: `${count(stats.newThisWeek)} new this week` },
		{ label: 'Active this week', value: count(stats.seenThisWeek), note: `${share(stats.seenThisWeek, stats.accounts)} of accounts` },
		{ label: 'Supporters', value: count(stats.supporters), note: `${fineShare(stats.supporters, stats.accounts)} conversion rate` },
		{ label: 'Worlds', value: count(stats.worlds), note: `${count(stats.listed)} in the gallery` },
		{
			label: 'Week-one retention',
			value: stats.firstWeekCohort === 0 ? 'None yet' : share(stats.firstWeekReturned, stats.firstWeekCohort),
			note: stats.firstWeekCohort === 0 ? undefined : `${count(stats.firstWeekReturned)} of ${count(stats.firstWeekCohort)}`,
			explains: RETENTION_EXPLAINS,
		},
	]);

	const panels: { id: string; title: string; figures: Figure[] }[] = $derived([
		{
			id: 'worlds',
			title: 'Worlds',
			figures: [
				{ label: 'Shared by link', value: count(stats.sharedByLink) },
				{ label: 'In the trash', value: count(stats.worldsInTrash) },
				{ label: 'Stored', value: formatBytes(stats.worldBytes) },
				{ label: 'Versions stored', value: formatBytes(stats.versionBytes) },
			],
		},
		{
			id: 'collaboration',
			title: 'Collaboration',
			figures: [
				{ label: 'Shared worlds', value: `${count(stats.worldsShared)} (${share(stats.worldsShared, stats.worlds)})` },
				{ label: 'Median members', value: count(stats.sharedPeopleMedian) },
				{ label: 'Editors', value: count(stats.editors) },
				{ label: 'Viewers', value: count(stats.viewers) },
				{
					label: 'Co-edited worlds',
					value: count(stats.coEdited),
					explains: 'Worlds with versions saved by two or more people in the last 30 days.',
				},
			],
		},
		{
			id: 'supporters',
			title: 'Supporters',
			figures: [
				{ label: 'Paid', value: count(stats.supportersPaid) },
				{ label: 'Granted', value: count(stats.supporters - stats.supportersPaid) },
			],
		},
	]);

	const WEEK_DAYS = 7;
	/** The sign-ups as the chart draws them: a column a day over a month, a week over a year. */
	const signups = $derived.by(() => {
		const days = stats.signups.map(({ day, accounts }) => ({ day, count: accounts }));
		if (data.range === 'month') return days;
		return Array.from({ length: Math.floor(days.length / WEEK_DAYS) }, (_, week) => {
			const of = days.slice(week * WEEK_DAYS, (week + 1) * WEEK_DAYS);
			return { day: of[0]?.day ?? '', count: of.reduce((sum, day) => sum + day.count, 0) };
		});
	});
	const RANGES = { month: '30 days', year: '12 months' } as const satisfies Record<SignupRange, string>;
	const SIGNUP_WORDS = {
		month: { legend: 'Sign-ups per day', total: 'sign-ups in the last 30 days', title: 'Daily sign-ups, last 30 days (UTC)' },
		year: { legend: 'Sign-ups per week', total: 'sign-ups in the last 12 months', title: 'Weekly sign-ups, last 12 months (UTC)' },
	} as const satisfies Record<SignupRange, { legend: string; total: string; title: string }>;
	const signupWords = $derived(SIGNUP_WORDS[data.range]);

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
	/** The column whose accounts are shown. */
	let opened = $state(0);
	let signupsOpen = $state(false);
	let openedByKeys = $state(false);
	const openedTitle = $derived.by(() => {
		const date = DATE.format(new Date(`${signups[opened]?.day}T00:00:00Z`));
		return data.range === 'month' ? `Sign-ups on ${date}` : `Sign-ups in the week of ${date}`;
	});
	const loadOpened = $derived.by(() => {
		const params = new URLSearchParams({
			[SIGNUPS_FROM_PARAM]: signups[opened]?.day ?? '',
			[SIGNUPS_DAYS_PARAM]: String(data.range === 'month' ? 1 : WEEK_DAYS),
		});
		return async () => {
			const response = await fetch(`${SIGNUPS_PATH}?${params}`);
			if (!response.ok) throw new Error(`The sign-ups answered ${response.status}`);
			return SignupsSchema.parse(await response.json());
		};
	});

	function showRange(range: string) {
		if (range !== 'month' && range !== 'year') return;
		const url = new URL(page.url.href);
		if (range === 'year') url.searchParams.set(SIGNUP_RANGE_PARAM, range);
		else url.searchParams.delete(SIGNUP_RANGE_PARAM);
		void goto(url, { reset: false });
	}
	const activity = $derived([
		{ label: 'Active this week', count: stats.seenThisWeek },
		{ label: 'Active earlier this month', count: stats.seenThisMonth - stats.seenThisWeek },
		{ label: 'Inactive for a month or more', count: stats.seenEarlier },
		{ label: 'Never active', count: stats.neverSeen },
	]);
	const UNITS = ['account', 'accounts'] as const;

	const TABLE = 'w-full';
	const HEAD = 'text-fg-muted border-b text-left';
	/** A cell of names: these share the width the figures leave, so a table fits a phone, and long names are cut short. */
	const CELL = 'max-w-0 py-2 pr-6 align-baseline';
	const NUMBER = 'py-2 text-right align-baseline whitespace-nowrap tabular-nums';
	const LINK = 'underline underline-offset-2';
	/** A name cut to one line where long: the account's or world's own page shows it whole. */
	const CUT = 'block truncate';
</script>

<svelte:head>
	<title>{tabTitle('Stats', 'Admin panel')}</title>
</svelte:head>

{#snippet explained(figure: Figure)}
	{#if figure.explains}
		<Tooltip.Root>
			<Tooltip.Trigger explains>
				{#snippet child({ props })}
					<button
						{...props}
						type="button"
						class="text-fg-muted hover:text-fg focus-visible:ring-focus-ring/50 rounded-full outline-none focus-visible:ring-3"
						aria-label="What {figure.label} counts"
					>
						<InfoIcon class="size-3.5" />
					</button>
				{/snippet}
			</Tooltip.Trigger>
			<Tooltip.Content class="max-w-64">{figure.explains}</Tooltip.Content>
		</Tooltip.Root>
	{/if}
{/snippet}

<div class={PAGE_COLUMN}>
	<dl class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
		{#each tiles as tile (tile.label)}
			<div class="{PAGE_CARD} flex flex-col gap-1 p-4">
				<dt class="text-fg-muted flex items-center gap-1 text-xs">{tile.label}{@render explained(tile)}</dt>
				<dd class="text-2xl font-semibold tracking-tight tabular-nums">{tile.value}</dd>
				{#if tile.note}<dd class="text-fg-muted text-xs tabular-nums">{tile.note}</dd>{/if}
			</div>
		{/each}
	</dl>

	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
		<section aria-labelledby="stats-activity" class={PAGE_PANEL}>
			<div class={PAGE_PANEL_HEADER}><h2 id="stats-activity" class={PANEL_TITLE}>Activity</h2></div>
			<div class="p-4"><RingChart title="Accounts by last activity" parts={activity} units={UNITS} /></div>
		</section>
		{#each panels as panel (panel.id)}
			<section aria-labelledby="stats-{panel.id}" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}><h2 id="stats-{panel.id}" class={PANEL_TITLE}>{panel.title}</h2></div>
				<dl class="flex flex-col divide-y px-4 text-sm">
					{#each panel.figures as figure (figure.label)}
						<div class="flex items-baseline justify-between gap-4 py-2.5">
							<dt class="text-fg-muted flex items-center gap-1">{figure.label}{@render explained(figure)}</dt>
							<dd class="font-medium tabular-nums">{figure.value}</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/each}
	</div>

	<section aria-labelledby="stats-signups" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}>
			<h2 id="stats-signups" class={PANEL_TITLE}>Sign-ups</h2>
			<ToggleGroup.Root type="single" variant="outline" size="sm" value={data.range} onValueChange={showRange} aria-label="Sign-ups over">
				{#each Object.entries(RANGES) as [range, label] (range)}
					<ToggleGroup.Item value={range}>{label}</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
		</div>
		<div class={PAGE_PANEL_BODY}>
			<DailyBars
				title={signupWords.title}
				legend={signupWords.legend}
				totalWords={signupWords.total}
				days={signups}
				per={data.range === 'month' ? 'day' : 'week'}
				units={['account', 'accounts']}
				onopen={(index, byKeys) => {
					opened = index;
					openedByKeys = byKeys;
					signupsOpen = true;
				}}
			/>
			<SignupsDialog bind:open={signupsOpen} title={openedTitle} load={loadOpened} byKeys={openedByKeys} />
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
								<th scope="col" class="{CELL} w-1/2 font-normal">World</th>
								<th scope="col" class="{CELL} w-1/2 font-normal">Owner</th>
								<th scope="col" class="{NUMBER} pr-6 font-normal">Size</th>
								<th scope="col" class="{NUMBER} font-normal">Of {formatBytes(WORLD_MAX_BYTES)}</th>
							</tr>
						</thead>
						<tbody class="divide-y">
							{#each stats.largestWorlds as world (world.id)}
								<tr>
									<td class={CELL}>
										<span class="flex items-center">
											<span class={CUT}>{world.name}</span>
											{#if world.deletedAt}<span class="{TAG} ml-2">In the trash</span>{/if}
										</span>
									</td>
									<td class={CELL}>
										<a href="/admin/accounts/{world.ownerId}" class="{LINK} {CUT}">{world.ownerName ?? world.ownerEmail ?? UNNAMED}</a>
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
								<th scope="col" class="{CELL} w-full font-normal">Account</th>
								<th scope="col" class="{NUMBER} font-normal">Karma</th>
							</tr>
						</thead>
						<tbody class="divide-y">
							{#each stats.mostKarma as account (account.id)}
								<tr>
									<td class={CELL}>
										<a href="/admin/accounts/{account.id}" class="{LINK} {CUT}">{account.name ?? account.email ?? UNNAMED}</a>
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
