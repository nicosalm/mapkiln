<!--
	One account in the admin area (PLAN D46, D48): who it is, its marks, plan and karma, what it may
	do and what it holds, and the worlds it owns, a page at a time. Every change made here is
	recorded in the audit log before it is written.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { can } from '#lib/account/entitlements.js';
	import { MARK_LABELS } from '#lib/account/marks.js';
	import { currentPlan } from '#lib/account/plan.js';
	import { planLine } from '#lib/account/plan-line.js';
	import { formatQuota } from '#lib/admin/format.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import AccountStanding from '#lib/components/admin/account-standing.svelte';
	import GrantForm from '#lib/components/admin/grant-form.svelte';
	import HeldEntitlements from '#lib/components/admin/held-entitlements.svelte';
	import OwnedWorlds from '#lib/components/admin/owned-worlds.svelte';
	import Pager from '#lib/components/admin/pager.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { pageHref } from '#lib/paging.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const account = $derived(data.account);
	const allowed = $derived(data.account.effective);
	const plan = $derived(planLine(currentPlan(account.entitlements, data.nowMs)));
	const name = $derived(account.displayName ?? account.email ?? 'An account');

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const date = (iso: string) => DATE.format(new Date(iso));
	const count = (value: number, one: string, many: string) => `${value.toLocaleString('en-US')} ${value === 1 ? one : many}`;
	const H3 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
	const FACTS = 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2';
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
	const yesNo = (yes: boolean) => (yes ? 'Yes' : 'No');
</script>

<svelte:head>
	<title>{name} · Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-3 pt-10">
	<h2 class="text-4xl leading-tight font-semibold tracking-tight break-words">{name}</h2>
	<div class="flex flex-wrap items-center gap-2">
		{#if data.staff}<span class={TAG}>{MARK_LABELS.staff}</span>{/if}
		{#if account.founder}<span class={TAG}>{MARK_LABELS.founder}</span>{/if}
		{#if account.suspendedAt}<span class={TAG}>Suspended</span>{/if}
		<span class="text-fg-muted text-sm break-all">{account.id}</span>
	</div>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-10">
	<section aria-labelledby="account" class={SECTION}>
		<h3 id="account" class={H3}>Account</h3>
		<dl class={FACTS}>
			<dt class="text-fg-muted">Email</dt>
			<dd class="break-all">{account.email ?? 'None'}</dd>
			<dt class="text-fg-muted">Joined</dt>
			<dd>{date(account.createdAt)}</dd>
			<dt class="text-fg-muted">Last seen</dt>
			<dd>{account.lastSeenAt ? date(account.lastSeenAt) : 'Never'}</dd>
			<dt class="text-fg-muted">Last signed in</dt>
			<dd>{account.lastSignInAt ? date(account.lastSignInAt) : 'Never'}</dd>
			<dt class="text-fg-muted">Two-factor</dt>
			<dd>{account.secondFactor ? 'On' : 'Off'}</dd>
			<dt class="text-fg-muted">Worlds owned</dt>
			<dd>
				{account.worldCount.toLocaleString('en-US')}{account.trashCount > 0 ? `, ${account.trashCount.toLocaleString('en-US')} in the trash` : ''}
			</dd>
			<dt class="text-fg-muted">Member of</dt>
			<dd>{account.memberships === 0 ? 'No other worlds' : count(account.memberships, 'other world', 'other worlds')}</dd>
			<dt class="text-fg-muted">Karma</dt>
			<dd>{account.karma.toLocaleString('en-US')}</dd>
		</dl>
	</section>

	<section aria-labelledby="plan" class={SECTION}>
		<h3 id="plan" class={H3}>Plan</h3>
		<div class="flex flex-col gap-8">
			<div class="flex flex-col gap-4">
				<p class="text-lg font-medium">{plan}</p>
				<dl class={FACTS}>
					<dt class="text-fg-muted">Cloud worlds</dt>
					<dd>{formatQuota(allowed.maxWorlds)}</dd>
					<dt class="text-fg-muted">Editors per world</dt>
					<dd>{formatQuota(allowed.maxEditors)}</dd>
					<dt class="text-fg-muted">Version history</dt>
					<dd>{allowed.historyDays === null ? 'Unlimited' : `${allowed.historyDays} days`}</dd>
					<dt class="text-fg-muted">PNG export</dt>
					<dd>{allowed.exportPngPx === null ? 'Any size' : `Up to ${formatQuota(allowed.exportPngPx)} px wide`}</dd>
					<dt class="text-fg-muted">SVG export</dt>
					<dd>{yesNo(can(allowed, 'exportSvg'))}</dd>
					<dt class="text-fg-muted">Commercial use</dt>
					<dd>{yesNo(can(allowed, 'commercialUse'))}</dd>
				</dl>
			</div>
			<HeldEntitlements entitlements={account.entitlements} nowMs={data.nowMs} message={form?.end} />
			<GrantForm message={form?.grant} />
		</div>
	</section>

	<section aria-labelledby="worlds" class={SECTION}>
		<h3 id="worlds" class={H3}>Worlds</h3>
		<div class="flex flex-col gap-4">
			<OwnedWorlds worlds={data.worlds.items} message={form?.worlds} />
			{#if data.worlds.total > 0}
				<Pager
					total={data.worlds.total}
					pageIndex={data.pageIndex}
					href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
					noun={['world', 'worlds']}
					label="Pages of worlds"
				/>
			{/if}
		</div>
	</section>

	<section aria-labelledby="standing" class={SECTION}>
		<h3 id="standing" class={H3}>Suspend or delete</h3>
		<AccountStanding email={account.email} suspendedAt={account.suspendedAt} self={data.self} message={form?.standing} />
	</section>
</div>
