<!--
	The admin area's front (PLAN D46): an account found by its email, its name or its id, the
	newest listed first. Every search is kept in the audit log, as every account opened is.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { QUERY_MAX_LENGTH, SEARCH_PARAM } from '#lib/admin/forms.js';
	import { SITE_COLUMN } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const ROW =
		'hover:bg-surface-hover focus-visible:ring-focus-ring/50 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3 outline-none focus-visible:ring-3';
</script>

<svelte:head>
	<title>Admin · {SITE.name}</title>
</svelte:head>

<section class="{SITE_COLUMN} flex flex-col gap-4 pt-16 sm:pt-20">
	<h1 class="text-5xl leading-none font-semibold tracking-tight">Admin</h1>
	<nav aria-label="Admin" class="flex gap-4">
		<a href="/admin/codes" class="underline underline-offset-2">Codes</a>
		<a href="/admin/flags" class="underline underline-offset-2">Flags</a>
		<a href="/admin/stats" class="underline underline-offset-2">Stats</a>
	</nav>
	<p class="text-fg-muted">Every search, and every account opened here, is kept in the audit log.</p>
</section>

<div class="{SITE_COLUMN} flex flex-col gap-8 py-12">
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

	{#if data.accounts.length === 0}
		<p class="text-fg-muted">{data.query ? `No account holds “${data.query}”.` : 'No accounts yet.'}</p>
	{:else}
		<ul class="flex flex-col divide-y rounded-md border" aria-label="Accounts">
			{#each data.accounts as account (account.id)}
				<li>
					<a href="/admin/accounts/{account.id}" class={ROW}>
						<span class="font-medium">{account.name ?? account.email ?? account.id}</span>
						<span class="text-fg-muted flex flex-wrap gap-x-4 text-sm">
							{#if account.name && account.email}<span>{account.email}</span>{/if}
							<span>Joined {DATE.format(new Date(account.createdAt))}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
