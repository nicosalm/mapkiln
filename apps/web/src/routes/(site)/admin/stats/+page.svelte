<!--
	The admin area's stats (PLAN D49, D87): accounts and worlds as of now, guests aside, whether people
	come back after their first week, the founder places sold, sign-ups a day over the last month,
	and the largest worlds and the accounts with the most karma.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { WORLD_MAX_BYTES } from '@map/sync';
	import { formatBytes } from '#lib/admin/format.js';
	import DailyBars from '#lib/components/admin/daily-bars.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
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

	const groups = $derived([
		{
			id: 'accounts',
			title: 'Accounts',
			figures: [
				{ label: 'Accounts', value: count(stats.accounts) },
				{ label: 'New this week', value: count(stats.newThisWeek) },
				{ label: 'Seen this week', value: count(stats.seenThisWeek) },
				{ label: 'Seen this month', value: count(stats.seenThisMonth) },
				{
					label: 'Back after their first week',
					value:
						stats.firstWeekCohort === 0
							? 'No accounts yet'
							: `${count(stats.firstWeekReturned)} of ${count(stats.firstWeekCohort)}`,
					note: 'Of the accounts made 7 to 14 days ago, those seen a week or more after joining.',
				},
			],
		},
		{
			id: 'worlds',
			title: 'Worlds',
			figures: [
				{ label: 'Worlds', value: count(stats.worlds), note: `And ${count(stats.worldsInTrash)} in the trash.` },
				{ label: 'Shared by link', value: count(stats.sharedByLink) },
				{ label: 'In the gallery', value: count(stats.listed) },
				{
					label: 'Stored',
					value: formatBytes(stats.worldBytes),
					note: `And ${formatBytes(stats.versionBytes)} of versions.`,
				},
			],
		},
		{
			id: 'founders',
			title: 'Founder lifetime',
			figures: [
				{
					label: 'Sold',
					value: `${count(stats.foundersSold)} of ${count(stats.founderPlaces)}`,
					note:
						stats.foundersSold >= stats.founderPlaces
							? 'No places are left.'
							: `${count(stats.founderPlaces - stats.foundersSold)} places left. A refund returns its place.`,
				},
				{
					label: 'Granted by staff',
					value: count(stats.foundersGranted),
					note: `Not counted against the ${count(stats.founderPlaces)}.`,
				},
			],
		},
	]);
	const signups = $derived(stats.signups.map(({ day, accounts }) => ({ day, count: accounts })));

	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
	const TABLE = 'w-full text-sm';
	const HEAD = 'text-fg-muted border-b text-left';
	const CELL = 'py-2 pr-6 align-baseline';
	const NUMBER = 'py-2 text-right align-baseline tabular-nums';
	const LINK = 'underline underline-offset-2';
	const TAG = 'text-fg-muted ml-2 rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
</script>

<svelte:head>
	<title>Stats · Admin · {SITE.name}</title>
</svelte:head>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-10">
	<p class="text-fg-muted">Counts are as of now, by days in UTC. Guest worlds, which live only in browsers, are not counted.</p>

	{#each groups as group (group.id)}
		<section aria-labelledby="stats-{group.id}" class={SECTION}>
			<h2 id="stats-{group.id}" class={H2}>{group.title}</h2>
			<dl class="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3">
				{#each group.figures as figure (figure.label)}
					<div class="flex flex-col gap-1">
						<dt class="text-fg-muted text-sm">{figure.label}</dt>
						<dd class="text-3xl font-semibold tracking-tight tabular-nums">{figure.value}</dd>
						{#if figure.note}<dd class="text-fg-muted text-sm">{figure.note}</dd>{/if}
					</div>
				{/each}
			</dl>
		</section>
	{/each}

	<section aria-labelledby="stats-signups" class={SECTION}>
		<h2 id="stats-signups" class={H2}>Sign-ups</h2>
		<DailyBars title="Sign-ups a day, the last 30 days" days={signups} units={['account', 'accounts']} />
	</section>

	<section aria-labelledby="stats-largest" class={SECTION}>
		<div class="flex flex-col gap-2">
			<h2 id="stats-largest" class={H2}>Largest worlds</h2>
			<p class="text-fg-muted">A world can hold up to {formatBytes(WORLD_MAX_BYTES)}. Worlds in the trash count until they are deleted.</p>
		</div>
		{#if stats.largestWorlds.length === 0}
			<p class="text-fg-muted">No world has stored anything yet.</p>
		{:else}
			<table class={TABLE}>
				<thead>
					<tr class={HEAD}>
						<th scope="col" class="{CELL} font-normal">World</th>
						<th scope="col" class="{CELL} font-normal">Owner</th>
						<th scope="col" class="{NUMBER} pr-6 font-normal">Size</th>
						<th scope="col" class="{NUMBER} font-normal">Of the limit</th>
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
	</section>

	<section aria-labelledby="stats-karma" class={SECTION}>
		<div class="flex flex-col gap-2">
			<h2 id="stats-karma" class={H2}>Most karma</h2>
			<p class="text-fg-muted">Karma is the votes on the worlds an account lists in the gallery.</p>
		</div>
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
	</section>
</div>
