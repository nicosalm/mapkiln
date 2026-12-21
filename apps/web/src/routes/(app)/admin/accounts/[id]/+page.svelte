<!--
	One account in the admin area (PLAN D46, D48): its public profile and what staff may clear or
	reset there (D135), its account facts, its plan and grants, and the worlds it owns, a page at a
	time. Every change made here is recorded in the audit log before it is written.
-->
<script lang="ts">
	import { can } from '#lib/account/entitlements.js';
	import { DEFAULT_DISPLAY_NAME } from '#lib/account/limits.js';
	import { MARK_LABELS } from '#lib/account/marks.js';
	import { photoUrl } from '#lib/account/photo.js';
	import { currentPlan } from '#lib/account/plan.js';
	import { planLine } from '#lib/account/plan-line.js';
	import { formatQuota } from '#lib/admin/format.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import Avatar from '#lib/components/account/avatar.svelte';
	import AccountStanding from '#lib/components/admin/account-standing.svelte';
	import GrantForm from '#lib/components/admin/grant-form.svelte';
	import HeldEntitlements from '#lib/components/admin/held-entitlements.svelte';
	import OwnedWorlds from '#lib/components/admin/owned-worlds.svelte';
	import Paged from '#lib/components/admin/paged.svelte';
	import ReasonAction from '#lib/components/admin/reason-action.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import { profileHref } from '#lib/gallery/profile.js';
	import { pageHref } from '#lib/paging.js';
	import { FACT_ROWS, PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE, TAG } from '#lib/styles/surfaces.js';
	import { TEXT_LINK } from '#lib/styles/type.js';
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
	const yesNo = (yes: boolean) => (yes ? 'Yes' : 'No');
	/** What a profile says that staff may clear (PLAN D135). */
	const PROFILE_TEXTS = [
		{ field: 'bio', label: 'Bio' },
		{ field: 'website', label: 'Website' },
	] as const;
	/** Long text with no spaces, such as an address, wraps where it must and nowhere else. */
	const WRAP = 'text-right [overflow-wrap:anywhere]';
</script>

<svelte:head>
	<title>{tabTitle(name, 'Admin')}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	<!-- An action posts the page and it is drawn again from the top, where what was done is said. -->
	{#if form?.done}<p role="status" class="text-sm">{form.done}</p>{/if}
	<div class="flex flex-wrap items-center gap-4">
		<Avatar id={account.id} photo={account.photo ? photoUrl(account.photo) : undefined} size="md" tooltip={false} />
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="text-lg font-semibold tracking-tight break-words">{name}</h2>
				{#if data.staff}<span class={TAG}>{MARK_LABELS.staff}</span>{/if}
				{#if account.suspendedAt}<span class={TAG}>Suspended</span>{/if}
			</div>
			<span class="text-fg-muted text-sm">@{account.username}</span>
		</div>
		{#if account.username && !account.suspendedAt}
			<a href={profileHref(account.username)} class="{TEXT_LINK} text-sm">View profile</a>
		{/if}
	</div>
	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
	<div class="flex flex-col gap-4">
	<section aria-labelledby="profile" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h3 id="profile" class={PANEL_TITLE}>Profile</h3></div>
		<div class={PAGE_PANEL_BODY}>
			<dl class={FACT_ROWS}>
			<dt class="text-fg-muted">Display name</dt>
			<dd class="flex flex-col items-end gap-2">
				<span class={WRAP}>{account.displayName ?? 'None'}</span>
				{#if account.displayName && account.displayName !== DEFAULT_DISPLAY_NAME}
					<ReasonAction
						label="Reset display name"
						title="Reset this account’s display name"
						says="Changes it to {DEFAULT_DISPLAY_NAME}. The account may choose another."
						action="?/displayName"
						fields={{}}
						destructive
					/>
				{/if}
				{#if form?.display_name}<span role="alert" class="text-danger-text text-sm">{form.display_name}</span>{/if}
			</dd>
			<dt class="text-fg-muted">Username</dt>
			<dd class="flex flex-col items-end gap-2">
				<span class={WRAP}>@{account.username}</span>
				<ReasonAction
					label="Reset username"
					title="Reset this account’s username"
					says="Changes it to a generated one. The profile moves to a new address, and links to the old one stop working. The account may choose another."
					action="?/username"
					fields={{}}
					destructive
				/>
				{#if form?.username}<span role="alert" class="text-danger-text text-sm">{form.username}</span>{/if}
			</dd>
			<dt class="text-fg-muted">Photo</dt>
			<dd class="flex flex-col items-end gap-2">
				{#if account.photo}
					<ReasonAction
						label="Remove photo"
						title="Remove this account’s photo"
						says="Deletes the photo. The account shows its identicon instead, and may upload another."
						action="?/photo"
						fields={{}}
						destructive
					/>
				{:else}
					None
				{/if}
				{#if form?.photo}<span role="alert" class="text-danger-text text-sm">{form.photo}</span>{/if}
			</dd>
			{#each PROFILE_TEXTS as text (text.field)}
				<dt class="text-fg-muted">{text.label}</dt>
				<dd class="flex flex-col items-end gap-2">
					{#if account[text.field]}
						<span class={WRAP}>{account[text.field]}</span>
						<ReasonAction
							label="Clear {text.label.toLowerCase()}"
							title="Clear this account’s {text.label.toLowerCase()}"
							says="Removes it from the profile. The account may write another."
							action="?/{text.field}"
							fields={{}}
							destructive
						/>
					{:else}
						None
					{/if}
					{#if form?.[text.field]}<span role="alert" class="text-danger-text text-sm">{form[text.field]}</span>{/if}
				</dd>
			{/each}
			<dt class="text-fg-muted">Karma</dt>
			<dd>{account.karma.toLocaleString('en-US')}</dd>
			</dl>
		</div>
	</section>

	<section aria-labelledby="account" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h3 id="account" class={PANEL_TITLE}>Account</h3></div>
		<div class={PAGE_PANEL_BODY}>
			<dl class={FACT_ROWS}>
			<dt class="text-fg-muted">Email</dt>
			<dd class={WRAP}>{account.email ?? 'None'}</dd>
			<dt class="text-fg-muted">Account id</dt>
			<dd class="{WRAP} font-mono text-xs">{account.id}</dd>
			<dt class="text-fg-muted">Joined</dt>
			<dd>{date(account.createdAt)}</dd>
			<dt class="text-fg-muted">Last seen</dt>
			<dd>{account.lastSeenAt ? date(account.lastSeenAt) : 'Never'}</dd>
			<dt class="text-fg-muted">Last signed in</dt>
			<dd>{account.lastSignInAt ? date(account.lastSignInAt) : 'Never'}</dd>
			<dt class="text-fg-muted">Two-factor authentication</dt>
			<dd>{account.secondFactor ? 'On' : 'Off'}</dd>
			<dt class="text-fg-muted">Worlds owned</dt>
			<dd>
				{account.worldCount.toLocaleString('en-US')}{account.trashCount > 0 ? ` (${account.trashCount.toLocaleString('en-US')} in the trash)` : ''}
			</dd>
			<dt class="text-fg-muted">Member of</dt>
			<dd>{account.memberships === 0 ? 'No other worlds' : count(account.memberships, 'other world', 'other worlds')}</dd>
			</dl>
		</div>
	</section>
	</div>

	<section aria-labelledby="plan" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h3 id="plan" class={PANEL_TITLE}>Plan</h3></div>
		<div class={PAGE_PANEL_BODY}>
			<div class="flex flex-col gap-4">
				<p class="text-base font-semibold">{plan}</p>
				<dl class={FACT_ROWS}>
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
	</div>

	<section aria-labelledby="worlds" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h3 id="worlds" class={PANEL_TITLE}>Worlds ({data.worlds.total.toLocaleString('en-US')})</h3></div>
		<div class={PAGE_PANEL_BODY}>
			<Paged
				total={data.worlds.total}
				pageIndex={data.pageIndex}
				href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
				noun={['world', 'worlds']}
				label="Pages of worlds"
				counted={false}
			>
				<OwnedWorlds worlds={data.worlds.items} message={form?.worlds} />
			</Paged>
		</div>
	</section>

	<section aria-labelledby="standing" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h3 id="standing" class={PANEL_TITLE}>Suspend or delete</h3></div>
		<div class={PAGE_PANEL_BODY}>
			<AccountStanding email={account.email} suspendedAt={account.suspendedAt} self={data.self} message={form?.standing} />
		</div>
	</section>
</div>
