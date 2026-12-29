<!--
	The account menu (PLAN D54): the avatar in the bar opens it, with the person's name, their mark
	(D91) and karma (D86) at its head, which leads to their profile (D135),
	then their worlds, account settings, the admin area for staff,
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
	import KarmaFigure from '../../gallery/karma-figure.svelte';
	import { profileHref } from '../../gallery/profile';
	import { ACCOUNT_PATH, WORLDS_PATH } from '../site/site';
	import * as DropdownMenu from '../ui/dropdown-menu/index.js';
	import Avatar from './avatar.svelte';

	let {
		account,
		onopen,
		onsignout,
	}: {
		account: { id: string; name: string; username?: string; photo?: string; marks?: readonly Mark[]; karma?: number };
		/** The menu opened: what it shows that others change (karma) is read again. */
		onopen?: () => void;
		onsignout: () => void;
	} = $props();

	const mark = $derived(shownMark(account.marks ?? []));
	const staff = $derived(account.marks?.includes('staff') ?? false);
	/** The menu's head: who is signed in, which leads to their profile once their username is known. */
	const HEAD = 'flex items-start gap-3 px-2 py-2';
	const profile = $derived(account.username ? profileHref(account.username) : undefined);

	const THEMES = [
		{ value: 'system', label: 'System', icon: MonitorIcon },
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
	] as const;
	type Theme = (typeof THEMES)[number]['value'];
	const isTheme = (value: string): value is Theme => THEMES.some((theme) => theme.value === value);
</script>

{#snippet who()}
	<Avatar id={account.id} photo={account.photo} {mark} size="md" pointerOnly />
	<div class="flex min-w-0 flex-col">
		<!-- A name is shown whole, wrapping as it needs, its top level with the avatar's. -->
		<span class="text-sm leading-5 font-semibold break-words">{account.name}</span>
		{#if mark}<span class="sr-only">{MARK_LABELS[mark]}</span>{/if}
		{#if account.username}<span class="text-fg-muted truncate text-xs leading-4">@{account.username}</span>{/if}
		{#if account.karma}
			<span class="text-xs leading-4"><KarmaFigure value={account.karma} unit /></span>
		{/if}
	</div>
{/snippet}

<DropdownMenu.Root
	onOpenChange={(open) => {
		if (open) onopen?.();
	}}
>
	<DropdownMenu.Trigger aria-label="Account">
		{#snippet child({ props })}
			<button {...props} type="button" class="focus-visible:ring-focus-ring/50 flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-3">
				<Avatar id={account.id} photo={account.photo} {mark} tooltip={false} />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-64">
		{#if profile}
			<DropdownMenu.Item class={HEAD}>
				{#snippet child({ props })}
					<a href={profile} {...props}>{@render who()}</a>
				{/snippet}
			</DropdownMenu.Item>
		{:else}
			<div class={HEAD}>{@render who()}</div>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href={WORLDS_PATH} {...props}><MapIcon />Your worlds</a>
			{/snippet}
		</DropdownMenu.Item>
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href={ACCOUNT_PATH} {...props}><SettingsIcon />Account settings</a>
			{/snippet}
		</DropdownMenu.Item>
		{#if staff}
			<DropdownMenu.Item>
				{#snippet child({ props })}
					<a href="/admin" {...props}><ShieldIcon />Admin panel</a>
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
