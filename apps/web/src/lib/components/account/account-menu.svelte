<!--
	The account menu (PLAN D54): the avatar in the bar opens it, with the person's name and karma
	(D86) at its head, then account settings, the theme as System, Light or Dark, and sign out. A
	mock until accounts exist (M5), outlined in red; nothing in it signs anyone in or out.
-->
<script lang="ts">
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import { MARK_LABELS, type MockAccount, shownMark } from '../../account/mock-account';
	import { TODO_FRAME } from '../site/todo.js';
	import * as DropdownMenu from '../ui/dropdown-menu/index.js';
	import Avatar from './avatar.svelte';

	let { account }: { account: MockAccount } = $props();

	const THEMES = [
		{ value: 'system', label: 'System', icon: MonitorIcon },
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
	] as const;
	type Theme = (typeof THEMES)[number]['value'];
	const isTheme = (value: string): value is Theme => THEMES.some((theme) => theme.value === value);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger aria-label="Account">
		{#snippet child({ props })}
			<button {...props} type="button" class="focus-visible:ring-focus-ring/50 ml-2 flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-3">
				<span class="block rounded-full {TODO_FRAME}">
					<Avatar photo={account.photo} name={account.name} mark={shownMark(account.marks)} tooltip={false} />
				</span>
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-60">
		<div class="flex items-center gap-3 px-2 py-2">
			<Avatar photo={account.photo} name={account.name} mark={shownMark(account.marks)} size="md" tooltip={false} />
			<div class="flex min-w-0 flex-col">
				<span class="truncate font-semibold">{account.name}</span>
				{#if shownMark(account.marks)}
					<span class="text-fg-muted text-sm">{MARK_LABELS[shownMark(account.marks) ?? 'staff']}</span>
				{/if}
				<span class="text-fg-muted text-sm">{account.karma} karma</span>
			</div>
		</div>
		<p class="text-danger-text px-2 pb-2 text-xs">Mock: accounts arrive in M5.</p>
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href="/account" {...props}><SettingsIcon />Account settings</a>
			{/snippet}
		</DropdownMenu.Item>
		<DropdownMenu.Separator />
		<DropdownMenu.Label class="text-fg-muted text-xs font-medium">Theme</DropdownMenu.Label>
		<DropdownMenu.RadioGroup value={userPrefersMode.current} onValueChange={(value) => isTheme(value) && setMode(value)}>
			{#each THEMES as theme (theme.value)}
				<DropdownMenu.RadioItem value={theme.value} closeOnSelect={false}><theme.icon />{theme.label}</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
		<DropdownMenu.Separator />
		<DropdownMenu.Item class="text-danger-text"><LogOutIcon />Sign out (mock)</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
