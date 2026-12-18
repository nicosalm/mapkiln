<!--
	The account menu (PLAN D54): the avatar in the bar opens it, with the person's name, their mark
	(D91) and karma (D86) at its head, then their worlds, account settings, the admin area for staff,
	the theme as System, Light or Dark, and sign out. A mark shows once given and karma once there
	is any; staff are the admins (D91).
-->
<script lang="ts">
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import MapIcon from '@lucide/svelte/icons/map';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import ShieldIcon from '@lucide/svelte/icons/shield';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import { MARK_LABELS, type Mark, shownMark } from '../../account/marks';
	import { WORLDS_PATH } from '../site/site';
	import * as DropdownMenu from '../ui/dropdown-menu/index.js';
	import Avatar from './avatar.svelte';

	let {
		account,
		onopen,
		onsignout,
	}: {
		account: { name: string; username?: string; photo?: string; marks?: readonly Mark[]; karma?: number };
		/** The menu opened: what it shows that others change (karma) is read again. */
		onopen?: () => void;
		onsignout: () => void;
	} = $props();

	const mark = $derived(shownMark(account.marks ?? []));
	const staff = $derived(account.marks?.includes('staff') ?? false);

	const THEMES = [
		{ value: 'system', label: 'System', icon: MonitorIcon },
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
	] as const;
	type Theme = (typeof THEMES)[number]['value'];
	const isTheme = (value: string): value is Theme => THEMES.some((theme) => theme.value === value);
</script>

<DropdownMenu.Root
	onOpenChange={(open) => {
		if (open) onopen?.();
	}}
>
	<DropdownMenu.Trigger aria-label="Account">
		{#snippet child({ props })}
			<button {...props} type="button" class="focus-visible:ring-focus-ring/50 flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-3">
				<Avatar photo={account.photo} name={account.name} {mark} tooltip={false} />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-60">
		<div class="flex items-center gap-3 px-2 py-2">
			<Avatar photo={account.photo} name={account.name} {mark} size="md" tooltip={false} />
			<div class="flex min-w-0 flex-col">
				<span class="truncate font-semibold">{account.name}</span>
				{#if account.username}<span class="text-fg-muted truncate text-sm">@{account.username}</span>{/if}
				{#if mark}
					<span class="text-fg-muted text-sm">{MARK_LABELS[mark]}</span>
				{/if}
				{#if account.karma}
					<span class="text-fg-muted text-sm tabular-nums">{account.karma.toLocaleString('en-US')} karma</span>
				{/if}
			</div>
		</div>
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href={WORLDS_PATH} {...props}><MapIcon />Your worlds</a>
			{/snippet}
		</DropdownMenu.Item>
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href="/account" {...props}><SettingsIcon />Account settings</a>
			{/snippet}
		</DropdownMenu.Item>
		{#if staff}
			<DropdownMenu.Item>
				{#snippet child({ props })}
					<a href="/admin" {...props}><ShieldIcon />Admin</a>
				{/snippet}
			</DropdownMenu.Item>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Label class="text-fg-muted text-xs font-medium">Theme</DropdownMenu.Label>
		<DropdownMenu.RadioGroup value={userPrefersMode.current} onValueChange={(value) => isTheme(value) && setMode(value)}>
			{#each THEMES as theme (theme.value)}
				<DropdownMenu.RadioItem value={theme.value} closeOnSelect={false}><theme.icon />{theme.label}</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
		<DropdownMenu.Separator />
		<DropdownMenu.Item onSelect={onsignout}><LogOutIcon />Sign out</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
