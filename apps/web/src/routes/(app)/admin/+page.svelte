<!--
	The admin area's accounts (PLAN D46): found by email, name or id, or all of them, the newest
	first, a page at a time, each with its marks and when it joined and was last seen.
-->
<script lang="ts">
	import { MARK_LABELS } from '#lib/account/marks.js';
	import { photoUrl } from '#lib/account/photo.js';
	import { QUERY_MAX_LENGTH, SEARCH_PARAM } from '#lib/admin/forms.js';
	import { PAGE_PARAMS } from '#lib/admin/paging.js';
	import Avatar from '#lib/components/account/avatar.svelte';
	import Paged from '#lib/components/admin/paged.svelte';
	import ClippedText from '#lib/components/clipped-text.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { pageHref } from '#lib/paging.js';
	import { PAGE_CARD, PAGE_COLUMN, TAG } from '#lib/styles/surfaces.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const date = (iso: string) => DATE.format(new Date(iso));
	const ROW =
		'hover:bg-surface-hover focus-visible:ring-focus-ring/50 flex items-center gap-3 px-4 py-3 outline-none focus-visible:ring-3';
</script>

<svelte:head>
	<title>{tabTitle('Accounts', 'Admin panel')}</title>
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

	<Paged
		total={data.accounts.total}
		pageIndex={data.pageIndex}
		href={(index) => pageHref(page.url, PAGE_PARAMS.page, index)}
		noun={['account', 'accounts']}
		label="Pages of accounts"
	>
	{#if data.accounts.items.length > 0}
		<ul class="{PAGE_CARD} flex flex-col divide-y overflow-hidden text-sm" aria-label="Accounts">
			{#each data.accounts.items as account (account.id)}
				<li>
					<a href="/admin/accounts/{account.id}" class={ROW}>
						<Avatar id={account.id} photo={account.photo ? photoUrl(account.photo) : undefined} tooltip={false} />
						<!-- One line each, cut where long: the account's own page shows them whole. -->
						<span class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="flex min-w-0 items-center gap-2">
								<ClippedText text={account.displayName ?? account.email ?? account.id}>
									{#snippet element({ reveal })}
										<span {@attach reveal} class="truncate font-medium">{account.displayName ?? account.email ?? account.id}</span>
									{/snippet}
								</ClippedText>
								{#if account.staff}<span class={TAG}>{MARK_LABELS.staff}</span>{/if}
								{#if account.suspendedAt}<span class={TAG}>Suspended</span>{/if}
							</span>
							<span class="text-fg-muted flex min-w-0 gap-x-4 text-xs">
								<span class="shrink-0">@{account.username}</span>
								{#if account.displayName && account.email}
									<ClippedText text={account.email}>
										{#snippet element({ reveal })}
											<span {@attach reveal} class="truncate">{account.email}</span>
										{/snippet}
									</ClippedText>
								{/if}
							</span>
						</span>
						<span class="text-fg-muted flex shrink-0 flex-col items-end gap-0.5 text-xs max-sm:hidden">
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
	</Paged>
</div>
