<!--
	One account in the admin area (PLAN D46, D48): who it is, what it may do and what it holds,
	and the worlds it owns. A tier is granted or a grant ended here, each kept in the audit log
	before it is written.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { can } from '#lib/account/entitlements.js';
	import { formatQuota } from '#lib/admin/format.js';
	import AccountStanding from '#lib/components/admin/account-standing.svelte';
	import GrantForm from '#lib/components/admin/grant-form.svelte';
	import HeldEntitlements from '#lib/components/admin/held-entitlements.svelte';
	import OwnedWorlds from '#lib/components/admin/owned-worlds.svelte';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const account = $derived(data.account);
	const allowed = $derived(data.account.effective);
	const inTrash = $derived(account.worlds.filter((world) => world.deletedAt !== null).length);

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const date = (iso: string) => DATE.format(new Date(iso));
	const H2 = 'text-2xl font-semibold tracking-tight';
	const SECTION = 'grid gap-6 rounded-md p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16';
	const FACTS = 'grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 gap-y-2';
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
	const yesNo = (yes: boolean) => (yes ? 'Yes' : 'No');
</script>

<svelte:head>
	<title>{account.displayName ?? account.email ?? 'Account'} · Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-3 pt-16 sm:pt-20">
	<a href="/admin" class="text-fg-muted self-start text-sm underline underline-offset-2">All accounts</a>
	<h1 class="text-5xl leading-none font-semibold tracking-tight">
		{account.displayName ?? account.email ?? 'An account'}
	</h1>
	{#if account.suspendedAt}<span class="{TAG} self-start">Suspended</span>{/if}
	<p class="text-fg-muted text-sm">{account.id}</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-12 py-12">
	<section aria-labelledby="account" class={SECTION}>
		<h2 id="account" class={H2}>Account</h2>
		<dl class={FACTS}>
			<dt class="text-fg-muted">Email</dt>
			<dd>{account.email ?? 'None'}</dd>
			<dt class="text-fg-muted">Joined</dt>
			<dd>{date(account.createdAt)}</dd>
			<dt class="text-fg-muted">Last signed in</dt>
			<dd>{account.lastSignInAt ? date(account.lastSignInAt) : 'Never'}</dd>
			<dt class="text-fg-muted">Two-factor</dt>
			<dd>{account.secondFactor ? 'On' : 'Off'}</dd>
			<dt class="text-fg-muted">Worlds it owns</dt>
			<dd>{account.worlds.length}{inTrash > 0 ? `, ${inTrash} in the trash` : ''}</dd>
			<dt class="text-fg-muted">Worlds it joined</dt>
			<dd>{account.memberships}</dd>
		</dl>
	</section>

	<section aria-labelledby="plan" class={SECTION}>
		<div class="flex flex-col gap-2">
			<h2 id="plan" class={H2}>Plan</h2>
			<p class="text-fg-muted">The free tier’s limits, raised by what the account holds.</p>
		</div>
		<div class="flex flex-col gap-8">
			<dl class={FACTS}>
				<dt class="text-fg-muted">Cloud worlds</dt>
				<dd>{formatQuota(allowed.maxWorlds)}</dd>
				<dt class="text-fg-muted">Editors a world</dt>
				<dd>{formatQuota(allowed.maxEditors)}</dd>
				<dt class="text-fg-muted">History</dt>
				<dd>{allowed.historyDays === null ? 'All of it' : `${allowed.historyDays} days`}</dd>
				<dt class="text-fg-muted">PNG export</dt>
				<dd>{allowed.exportPngPx === null ? 'Any size' : `Up to ${formatQuota(allowed.exportPngPx)} px wide`}</dd>
				<dt class="text-fg-muted">SVG export</dt>
				<dd>{yesNo(can(allowed, 'exportSvg'))}</dd>
				<dt class="text-fg-muted">Commercial use</dt>
				<dd>{yesNo(can(allowed, 'commercialUse'))}</dd>
			</dl>
			<HeldEntitlements entitlements={account.entitlements} nowMs={data.nowMs} message={form?.end} />
			<GrantForm message={form?.grant} />
		</div>
	</section>

	<section aria-labelledby="worlds" class={SECTION}>
		<h2 id="worlds" class={H2}>Worlds</h2>
		<OwnedWorlds worlds={account.worlds} message={form?.worlds} />
	</section>

	<section aria-labelledby="standing" class={SECTION}>
		<div class="flex flex-col gap-2">
			<h2 id="standing" class={H2}>Suspend or delete</h2>
			<p class="text-fg-muted">Each asks for the reason, which the audit log keeps.</p>
		</div>
		<AccountStanding email={account.email} suspendedAt={account.suspendedAt} self={data.self} message={form?.standing} />
	</section>
</div>
