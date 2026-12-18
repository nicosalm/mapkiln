<!--
	The admin area's accounts (PLAN D46): found by email, name or id, or all of them, the newest
	first, a page at a time, each with its marks and when it joined and was last seen.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { MARK_LABELS } from '#lib/account/marks.js';
	import { QUERY_MAX_LENGTH, SEARCH_PARAM } from '#lib/admin/forms.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import Pager from '#lib/components/admin/pager.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { pageHref } from '#lib/paging.js';
	import { PAGE_COLUMN } from '#lib/styles/surfaces.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const date = (iso: string) => DATE.format(new Date(iso));
	const ROW =
		'hover:bg-surface-hover focus-visible:ring-focus-ring/50 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3 outline-none focus-visible:ring-3';
	const TAG = 'text-fg-muted rounded-full border px-2 text-xs leading-5 whitespace-nowrap';
</script>

<svelte:head>
	<title>Accounts · Admin · {SITE.name}</title>
</svelte:head>

<div class={PAGE_COLUMN}>
	<search>
		<form method="GET" class="flex max-w-xl gap-2">
			<label for="find-account" class="sr-only">Find an account</label>
			<Input
				id="find-account"
				name={SEARCH_PARAM}
				value={data.query}
				maxlength={QUERY_MAX_LENGTH}
				placeholder="Email, name or account id"
			/>
			<Button type="submit">Find</Button>
		</form>
	</search>

	{#if data.accounts.items.length > 0}
		<ul class="bg-surface-raised flex flex-col divide-y overflow-hidden rounded-lg border text-sm shadow-sm" aria-label="Accounts">
			{#each data.accounts.items as account (account.id)}
				<li>
					<a href="/admin/accounts/{account.id}" class={ROW}>
						<span class="flex min-w-0 flex-wrap items-center gap-2">
							<span class="font-medium break-all">{account.displayName ?? account.email ?? account.id}</span>
							{#if account.staff}<span class={TAG}>{MARK_LABELS.staff}</span>{/if}
							{#if account.founder}<span class={TAG}>{MARK_LABELS.founder}</span>{/if}
							{#if account.suspendedAt}<span class={TAG}>Suspended</span>{/if}
						</span>
						<span class="text-fg-muted flex flex-wrap gap-x-4 text-xs">
							<span class="break-all">@{account.username}</span>
							{#if account.displayName && account.email}<span class="break-all">{account.email}</span>{/if}
							<span>Joined {date(account.createdAt)}</span>
							<span>{account.lastSeenAt ? `Last seen ${date(account.lastSeenAt)}` : 'Never seen'}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else if data.accounts.total === 0}
		<p class="text-fg-muted text-sm">{data.query ? `No account matches “${data.query}”.` : 'There are no accounts yet.'}</p>
	{/if}
	{#if data.accounts.total > 0}
		<Pager
			total={data.accounts.total}
			pageIndex={data.pageIndex}
			href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
			noun={['account', 'accounts']}
			label="Pages of accounts"
		/>
	{/if}
</div>
