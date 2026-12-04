<!--
	The admin area's stats (PLAN D49): accounts and worlds as of now, guests aside, whether people
	come back after their first week, and sign-ups a day over the last month. Opening the page is
	kept in the audit log.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { formatBytes } from '#lib/admin/format.js';
	import DailyBars from '#lib/components/admin/daily-bars.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const stats = $derived(data.stats);
	const count = (value: number) => value.toLocaleString('en-US');
	const figures = $derived([
		{ label: 'Accounts', value: count(stats.accounts) },
		{ label: 'New this week', value: count(stats.newThisWeek) },
		{ label: 'Seen this week', value: count(stats.seenThisWeek) },
		{ label: 'Seen this month', value: count(stats.seenThisMonth) },
		{
			label: 'Back after their first week',
			value:
				stats.firstWeekCohort === 0
					? 'No one yet'
					: `${count(stats.firstWeekReturned)} of ${count(stats.firstWeekCohort)}`,
		},
		{ label: 'Worlds', value: count(stats.worlds), note: `${count(stats.worldsInTrash)} in the trash` },
		{ label: 'Shared by link', value: count(stats.sharedByLink) },
		{ label: 'In the gallery', value: count(stats.listed) },
		{
			label: 'Stored',
			value: formatBytes(stats.worldBytes),
			note: `and ${formatBytes(stats.versionBytes)} of versions`,
		},
	]);
	const signups = $derived(stats.signups.map(({ day, accounts }) => ({ day, count: accounts })));
</script>

<svelte:head>
	<title>Stats · Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-3 pt-16 sm:pt-20">
	<a href="/admin" class="text-fg-muted self-start text-sm underline underline-offset-2">All accounts</a>
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Stats</h1>
	<p class="text-fg-muted">Accounts and the worlds in the cloud, as of now, by days in UTC. Guests are not counted.</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
	<dl class="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
		{#each figures as figure (figure.label)}
			<div class="flex flex-col gap-1">
				<dt class="text-fg-muted text-sm">{figure.label}</dt>
				<dd class="text-3xl font-semibold tracking-tight tabular-nums">{figure.value}</dd>
				{#if figure.note}<dd class="text-fg-muted text-sm">{figure.note}</dd>{/if}
			</div>
		{/each}
	</dl>
	<div class="max-w-4xl">
		<DailyBars title="Sign-ups a day, the last 30 days" days={signups} units={['account', 'accounts']} />
	</div>
</div>
