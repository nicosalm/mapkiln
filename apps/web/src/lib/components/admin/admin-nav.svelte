<!--
	The admin area's tabs (PLAN D43), at the end of its head, drawn as the editor's stages are:
	accounts, the gallery's flags with how many worlds wait for review, grant codes and stats, the
	page open marked.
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
	/** As the editor's stage switch draws a stage: joined outlined segments, the one open filled. */
	const TAB =
		'border-input hover:bg-muted aria-[current=page]:bg-muted focus-visible:ring-ring/50 relative -ml-px inline-flex h-8 items-center gap-1.5 border px-3 text-sm font-medium whitespace-nowrap outline-none first:ml-0 first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 focus-visible:ring-3';
	const BADGE = 'bg-fg text-surface text-2xs rounded-full px-1.5 py-0.5 font-semibold tabular-nums';

	/** An account's own page is one of the accounts. */
	const isCurrent = (href: string) =>
		href === ACCOUNTS ? path === ACCOUNTS || path.startsWith(`${ACCOUNTS}/accounts`) : path.startsWith(href);
</script>

<nav aria-label="Admin" class="flex">
	{#each TABS as tab (tab.href)}
		<a href={tab.href} class={TAB} aria-current={isCurrent(tab.href) ? 'page' : undefined}>
			{tab.label}
			{#if tab.href === FLAGS && waiting > 0}
				<span class={BADGE}>{waiting.toLocaleString('en-US')}<span class="sr-only"> waiting</span></span>
			{/if}
		</a>
	{/each}
</nav>
