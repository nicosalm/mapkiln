<!--
	The admin area's tabs (PLAN D43): accounts, the gallery's flags with how many worlds wait for
	review, grant codes and stats, with the page open marked.
-->
<script lang="ts">
	let { path, waiting }: { path: string; waiting: number } = $props();

	const ACCOUNTS = '/admin';
	const FLAGS = '/admin/flags';
	const TABS = [
		{ href: ACCOUNTS, label: 'Accounts' },
		{ href: FLAGS, label: 'Flags' },
		{ href: '/admin/codes', label: 'Codes' },
		{ href: '/admin/stats', label: 'Stats' },
	] as const;
	const TAB =
		'text-fg-muted hover:text-fg aria-[current=page]:text-fg aria-[current=page]:border-fg focus-visible:ring-focus-ring/50 -mb-px flex items-center gap-2 rounded-t-sm border-b-2 border-transparent py-3 font-medium outline-none focus-visible:ring-3';
	const BADGE = 'bg-primary text-primary-foreground rounded-full px-1.5 text-xs leading-5 font-semibold tabular-nums';

	/** An account's own page is one of the accounts. */
	const isCurrent = (href: string) => (href === ACCOUNTS ? path === ACCOUNTS || path.startsWith(`${ACCOUNTS}/accounts`) : path.startsWith(href));
</script>

<nav aria-label="Admin" class="flex gap-6 border-b">
	{#each TABS as tab (tab.href)}
		<a href={tab.href} class={TAB} aria-current={isCurrent(tab.href) ? 'page' : undefined}>
			{tab.label}
			{#if tab.href === FLAGS && waiting > 0}
				<span class={BADGE}>{waiting.toLocaleString('en-US')}<span class="sr-only"> waiting</span></span>
			{/if}
		</a>
	{/each}
</nav>
