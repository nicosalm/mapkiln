<!--
	The admin area's tabs (PLAN D43), at the end of its head: accounts, the gallery's flags with how
	many worlds wait for review, grant codes, stats, the rules and the site's settings, the page open marked.
-->
<script lang="ts">
	import PageTabs from '../site/page-tabs.svelte';

	let { path, waiting }: { path: string; waiting: number } = $props();

	const ACCOUNTS = '/admin';
	const FLAGS = '/admin/flags';
	const TABS = [
		{ href: ACCOUNTS, label: 'Accounts' },
		{ href: FLAGS, label: 'Flags' },
		{ href: '/admin/codes', label: 'Codes' },
		{ href: '/admin/stats', label: 'Stats' },
		{ href: '/admin/rules', label: 'Rules' },
		{ href: '/admin/settings', label: 'Settings' },
	] as const;

	/** An account's own page is one of the accounts. */
	const isCurrent = (href: string) =>
		href === ACCOUNTS ? path === ACCOUNTS || path.startsWith(`${ACCOUNTS}/accounts`) : path.startsWith(href);

	const tabs = $derived(
		TABS.map((tab) => ({
			...tab,
			current: isCurrent(tab.href),
			count: tab.href === FLAGS && waiting > 0 ? { value: waiting, unit: 'waiting', pressing: true } : undefined,
		})),
	);
</script>

<PageTabs label="Admin panel" {tabs} />
