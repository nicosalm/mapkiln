<!--
	A person's avatar that opens what can be done about them (PLAN D130): their name above, and
	Report, which opens the report of them. Where nothing can be done (one's own avatar, or nobody
	signed in to report) it is the avatar alone, with nothing that looks pressable.
-->
<script lang="ts">
	import FlagIcon from '@lucide/svelte/icons/flag';
	import { UNNAMED_USER } from '../account/initials';
	import { MARK_LABELS, type Mark } from '../account/marks';
	import Avatar from '../components/account/avatar.svelte';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { MENU_WIDTH } from '../styles/surfaces.js';
	import ReportDialog from './report-dialog.svelte';

	let {
		person,
		mark,
		reportable = false,
	}: {
		person: { id: string; name?: string; username?: string; photo?: string };
		mark?: Mark;
		/** Someone signed in, not the person, may report them. */
		reportable?: boolean;
	} = $props();

	let reporting = $state(false);
	const name = $derived(person.name ?? UNNAMED_USER);
</script>

{#if reportable}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<button
					{...props}
					type="button"
					class="focus-visible:ring-focus-ring/50 relative flex rounded-full outline-none focus-visible:ring-3"
					aria-label="{name}{mark ? `, ${MARK_LABELS[mark]}` : ''}"
				>
					<Avatar id={person.id} photo={person.photo} {mark} tooltip={false} />
				</button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class={MENU_WIDTH}>
			<div class="flex flex-col px-2 py-1.5 text-sm">
				<span class="font-semibold break-words">{name}</span>
				{#if person.username}<span class="text-fg-muted">@{person.username}</span>{/if}
			</div>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => (reporting = true)}><FlagIcon />Report...</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<ReportDialog bind:open={reporting} target={{ kind: 'account', id: person.id, name }} />
{:else}
	<Avatar id={person.id} photo={person.photo} {mark} />
{/if}
