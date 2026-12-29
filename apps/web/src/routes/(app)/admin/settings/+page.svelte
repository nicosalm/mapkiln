<!--
	The site's settings in the admin area, each what may have to change at once and without a
	deploy: whether new accounts are taken, a notice over every page, where staff are told of
	reports, and the invite /discord leads to. Each saves on its own and answers in its own panel.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import type { Snippet } from 'svelte';
	import { DISCORD_FORM, NOTICE_FORM, REPORT_EMAIL_FORM, SIGNUPS_FORM } from '#lib/admin/forms.js';
	import { DISCORD_PATH, tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { NOTICE_MAX_LENGTH } from '#lib/site-status.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE } from '#lib/styles/surfaces.js';
	import { TEXT_LINK } from '#lib/styles/type.js';
	import type { Section } from './+page.server';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const answer = (section: Section) => (form?.section === section ? form : undefined);
	const NOTE = 'text-fg-muted text-xs';
</script>

<svelte:head>
	<title>{tabTitle('Settings', 'Admin panel')}</title>
</svelte:head>

{#snippet panel(section: Section, title: string, fields: Snippet)}
	{@const said = answer(section)}
	<section aria-labelledby="settings-{section}" class={PAGE_PANEL}>
		<div class={PAGE_PANEL_HEADER}><h2 id="settings-{section}" class={PANEL_TITLE}>{title}</h2></div>
		<div class={PAGE_PANEL_BODY}>
			<form method="POST" action="?/{section}" class="flex flex-col gap-4" aria-labelledby="settings-{section}">
				{@render fields()}
				{#if said?.message}<p id="{section}-error" role="alert" class="text-danger-text text-sm">{said.message}</p>{/if}
				{#if said?.done}<p role="status" class="text-sm">{said.done}</p>{/if}
			</form>
		</div>
	</section>
{/snippet}

{#snippet field(section: Section, label: string, input: { name: string; value: string; type?: string; maxlength?: number; required?: boolean }, note: Snippet)}
	{@const said = answer(section)}
	<div class="flex flex-col gap-1">
		<label for="{section}-field" class="font-medium">{label}</label>
		<Input
			id="{section}-field"
			{...input}
			value={said?.given ?? input.value}
			autocomplete="off"
			aria-invalid={said?.message ? 'true' : undefined}
			aria-describedby={said?.message ? `${section}-note ${section}-error` : `${section}-note`}
		/>
		<span id="{section}-note" class={NOTE}>{@render note()}</span>
	</div>
	<Button type="submit" class="self-start">Save</Button>
{/snippet}

<div class={PAGE_COLUMN}>
	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
		{#snippet signups()}
			<input type="hidden" name={SIGNUPS_FORM.paused} value={String(!data.signupsPaused)} />
			<div class="flex flex-col gap-1">
				<p class="font-medium">{data.signupsPaused ? 'Paused' : 'Open'}</p>
				<p class={NOTE}>
					{data.signupsPaused
						? 'No one can create an account. People who have one can still sign in.'
						: 'Anyone can create an account.'}
				</p>
			</div>
			<Button type="submit" variant={data.signupsPaused ? 'default' : 'outline'} class="self-start">
				{data.signupsPaused ? 'Allow new accounts' : 'Pause new accounts'}
			</Button>
		{/snippet}
		{@render panel('signups', 'New accounts', signups)}

		{#snippet noticeNote()}Shown at the top of every page within a minute. Leave it empty to remove it.{/snippet}
		{#snippet notice()}
			{@render field('notice', 'Message', { name: NOTICE_FORM.notice, value: data.notice ?? '', maxlength: NOTICE_MAX_LENGTH }, noticeNote)}
		{/snippet}
		{@render panel('notice', 'Site notice', notice)}

		{#snippet reportsNote()}Emailed when a world or an account gets its first report.{/snippet}
		{#snippet reports()}
			{@render field('reports', 'Email address', { name: REPORT_EMAIL_FORM.email, value: data.reports ?? '', type: 'email', required: true }, reportsNote)}
		{/snippet}
		{@render panel('reports', 'Reports', reports)}

		{#snippet discordNote()}
			People who open <a href={DISCORD_PATH} target="_blank" rel="noopener noreferrer" class={TEXT_LINK}>{SITE.domain}{DISCORD_PATH}<span class="sr-only"> (opens in a new tab)</span></a> are sent to this link.
		{/snippet}
		{#snippet discord()}
			{@render field('discord', 'Invite link', { name: DISCORD_FORM.invite, value: data.discord, required: true }, discordNote)}
		{/snippet}
		{@render panel('discord', 'Discord', discord)}
	</div>
</div>
