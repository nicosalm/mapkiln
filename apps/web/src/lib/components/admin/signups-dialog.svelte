<!--
	Who signed up on a day, or in a week, behind a column of the admin area's sign-ups: how many
	came back, made a world and signed up which way, then each account, leading to its page.
-->
<script lang="ts">
	import { photoUrl } from '../../account/photo';
	import { PROVIDER_NAMES } from '../../account/sign-in-methods';
	import type { Signups } from '../../admin/signups';
	import { TRY_AGAIN } from '../../failures';
	import Avatar from '../account/avatar.svelte';
	import Busy from '../busy.svelte';
	import { Button } from '../ui/button/index.js';
	import * as Dialog from '../ui/dialog/index.js';

	let {
		open = $bindable(false),
		title,
		load,
		byKeys = false,
	}: {
		open?: boolean;
		/** What the days are called: "Sign-ups on Dec 24". */
		title: string;
		load: () => Promise<Signups>;
		/** Whether the keyboard opened it, and so goes back to what opened it as it closes. */
		byKeys?: boolean;
	} = $props();

	const PERCENT = 100;
	const METHODS: Record<string, string> = { ...PROVIDER_NAMES, email: 'Email' };
	const methodName = (method: string) => METHODS[method] ?? method;
	const TIME = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
	const count = (value: number) => value.toLocaleString('en-US');

	let signups = $state.raw<Signups>();
	let failed = $state(false);

	async function read(): Promise<void> {
		signups = undefined;
		failed = false;
		const asked = load;
		try {
			const found = await asked();
			if (asked === load) signups = found;
		} catch {
			if (asked === load) failed = true;
		}
	}
	$effect(() => {
		if (open) void read();
	});

	const share = (part: number, whole: number) => `${count(part)} (${Math.round((part / whole) * PERCENT)}%)`;
	const figures = $derived(
		signups && [
			{ label: 'Accounts', value: count(signups.total) },
			{ label: 'Came back after a day', value: share(signups.returned, signups.total) },
			{ label: 'Made a world', value: share(signups.withWorlds, signups.total) },
			{ label: 'Signed up with', value: signups.methods.map(({ method, count: of }) => `${methodName(method)} ${count(of)}`).join(', ') },
		],
	);
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex max-h-[80dvh] flex-col gap-4 sm:max-w-xl"
		onCloseAutoFocus={(event) => {
			// Given back after a click, the focus left a ring and its count on the column.
			if (!byKeys) event.preventDefault();
		}}
	>
		<Dialog.Header><Dialog.Title>{title}</Dialog.Title></Dialog.Header>
		{#if failed}
			<div class="flex flex-col items-start gap-2 text-sm">
				<p role="alert">Could not load the sign-ups. {TRY_AGAIN}</p>
				<Button variant="outline" size="sm" onclick={read}>Try again</Button>
			</div>
		{:else if !signups || !figures}
			<p class="text-fg-muted text-sm"><Busy>Loading</Busy></p>
		{:else}
			<dl class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
				{#each figures as figure (figure.label)}
					<div class="flex flex-col gap-0.5">
						<dt class="text-fg-muted text-xs">{figure.label}</dt>
						<dd class="font-medium tabular-nums">{figure.value}</dd>
					</div>
				{/each}
			</dl>
			<ul class="-mx-2 flex min-h-0 flex-col divide-y overflow-y-auto border-t text-sm" aria-label="Accounts">
				{#each signups.items as account (account.id)}
					<li>
						<a href="/admin/accounts/{account.id}" class="hover:bg-surface-hover focus-visible:ring-focus-ring/50 flex items-center gap-3 px-2 py-2 outline-none focus-visible:ring-3 focus-visible:ring-inset">
							<Avatar id={account.id} photo={account.photo ? photoUrl(account.photo) : undefined} tooltip={false} />
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate font-medium">{account.displayName ?? account.email ?? account.id}</span>
								<span class="text-fg-muted truncate text-xs">{account.email ?? `@${account.username}`}</span>
							</span>
							<span class="text-fg-muted flex shrink-0 flex-col items-end text-xs tabular-nums">
								<span>{TIME.format(new Date(account.createdAt))} UTC</span>
								<span>{methodName(account.method)}, {count(account.worlds)} {account.worlds === 1 ? 'world' : 'worlds'}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
			{#if signups.items.length < signups.total}
				<p class="text-fg-muted text-xs">The first {count(signups.items.length)} of {count(signups.total)} are listed.</p>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
