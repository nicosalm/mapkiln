<!--
	Sharing a world (PLAN D15, D41), in the editor's panel frame. Everyone sees who is in it; an
	owner changes roles and removes people, invites by email or copies a link for each role that
	lets whoever signs in with it join, and opens the world to a public link that anyone may view
	it by. Anyone else may leave. Making a link new stops the old one. The gallery stands in red.
-->
<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import XIcon from '@lucide/svelte/icons/x';
	import type { Role } from '@map/sync';
	import Avatar from '../components/account/avatar.svelte';
	import TodoNote from '../components/site/todo-note.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Input } from '../components/ui/input/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { notify } from '../notify';
	import { MENU_WIDTH, PANEL, PANEL_BODY, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import type { InviteRole, Visibility } from '../worlds/cloud';
	import { joinLink, viewLink } from '../worlds/links';
	import { ROLE_LABELS } from '../worlds/roles';
	import type { WorldSharing } from '../worlds/sharing.svelte';

	let {
		open = $bindable(false),
		worldName,
		sharing,
		selfId,
		onleft,
	}: {
		open?: boolean;
		worldName: string;
		sharing: WorldSharing;
		selfId: string;
		/** The person left the world from here. */
		onleft: () => void;
	} = $props();

	const GROUP = `text-fg-muted ${EYEBROW}`;
	const INVITE_ROLES: InviteRole[] = ['editor', 'viewer'];
	const VISIBILITIES: { value: Visibility; label: string; says: string }[] = [
		{ value: 'private', label: 'Private', says: 'Only the people in it can open it.' },
		{ value: 'link', label: 'Link', says: 'Anyone with the link can view it, without an account.' },
	];
	const UNNAMED = 'Someone without a name yet';

	$effect(() => {
		if (open) void sharing.load();
	});

	const visibility = $derived(sharing.sharing?.visibility ?? 'private');
	const publicLink = $derived(
		sharing.sharing?.publicToken ? viewLink(location.origin, sharing.worldId, sharing.sharing.publicToken) : undefined,
	);

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			notify.success('Link copied');
		} catch {
			notify.error('Could not copy the link', { description: 'Select it and copy it by hand.' });
		}
	}

	async function leave() {
		if (await sharing.leave(selfId)) {
			open = false;
			onleft();
		}
	}

	const roleOf = (role: Role) => ROLE_LABELS[role];

	let inviteAddress = $state('');
	let inviteRole = $state<InviteRole>('editor');

	async function inviteByEmail() {
		const address = inviteAddress.trim();
		if (!address) return;
		if (await sharing.invite(address, inviteRole)) {
			notify.success(`Invited ${address}`);
			inviteAddress = '';
		}
	}

	/** Whose menu is open. Held here, so a choice closes it: a role chosen would leave it open by itself. */
	let menuFor = $state<string | undefined>(undefined);

	function choose(change: () => Promise<void>) {
		menuFor = undefined;
		void change();
	}
</script>

{#snippet iconButton(label: string, Icon: typeof CopyIcon, run: () => void)}
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" size="icon" aria-label={label} disabled={sharing.busy} onclick={run}><Icon /></Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content>{label}</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

{#snippet linkRow(label: string, link: string, renew: () => void)}
	<div class="flex gap-2">
		<Input aria-label={label} value={link} readonly onfocus={(event) => event.currentTarget.select()} />
		{@render iconButton('Copy link', CopyIcon, () => void copy(link))}
		{@render iconButton('New link, so this one stops working', RefreshCwIcon, renew)}
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content showCloseButton={false} class="{PANEL} gap-0 p-0 ring-0 sm:max-w-md">
		<div class={PANEL_HEADER}>
			<Dialog.Title class={PANEL_TITLE}>Share “{worldName}”</Dialog.Title>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon" aria-label="Close"><XIcon /></Button>
				{/snippet}
			</Dialog.Close>
		</div>
		<Dialog.Description class="sr-only">Who is in this world, and who else can open it.</Dialog.Description>
		<div class={PANEL_BODY}>
			<section aria-labelledby="share-people" class="flex flex-col gap-3">
				<h3 id="share-people" class={GROUP}>People</h3>
				<ul class="flex flex-col gap-3" aria-label="People in this world">
					{#each sharing.people as person (person.userId)}
						{@const self = person.userId === selfId}
						<li class="flex items-center gap-3">
							<Avatar name={person.name ?? '?'} photo={person.photo} tooltip={false} />
							<span class="min-w-0 flex-1 truncate text-sm">
								{person.name ?? UNNAMED}{#if self}<span class="text-fg-muted"> (you)</span>{/if}
							</span>
							{#if sharing.isOwner && person.role !== 'owner'}
								<DropdownMenu.Root
									open={menuFor === person.userId}
									onOpenChange={(opened) => (menuFor = opened ? person.userId : undefined)}
								>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<Button {...props} variant="ghost" size="sm" aria-label="{roleOf(person.role)}, change for {person.name ?? UNNAMED}">
												{roleOf(person.role)}<EllipsisIcon />
											</Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="end" class={MENU_WIDTH}>
										<DropdownMenu.RadioGroup value={person.role} onValueChange={(role) => choose(() => sharing.setRole(person.userId, role as Role))}>
											{#each INVITE_ROLES as role (role)}
												<DropdownMenu.RadioItem value={role}>{roleOf(role)}</DropdownMenu.RadioItem>
											{/each}
										</DropdownMenu.RadioGroup>
										<DropdownMenu.Separator />
										<DropdownMenu.Item variant="destructive" onSelect={() => choose(() => sharing.remove(person.userId))}>
											Remove from this world
										</DropdownMenu.Item>
									</DropdownMenu.Content>
								</DropdownMenu.Root>
							{:else if self && person.role !== 'owner'}
								<span class="text-fg-muted text-sm">{roleOf(person.role)}</span>
								<Button variant="outline" size="sm" disabled={sharing.busy} onclick={() => void leave()}>Leave</Button>
							{:else}
								<span class="text-fg-muted text-sm">{roleOf(person.role)}</span>
							{/if}
						</li>
					{/each}
				</ul>
			</section>

			{#if sharing.isOwner && sharing.links}
				{@const links = sharing.links}
				<section aria-labelledby="share-invite" class="flex flex-col gap-3">
					<h3 id="share-invite" class={GROUP}>Invite</h3>
					<p class="text-fg-muted text-sm">Whoever signs in with a link joins this world.</p>
					{#each INVITE_ROLES as role (role)}
						<div class="flex flex-col gap-1.5">
							<span class="text-sm font-medium">{roleOf(role)}</span>
							{@render linkRow(`Invite link to ${roleOf(role).toLowerCase()}`, joinLink(location.origin, links[role]), () => void sharing.renewInvite(role))}
						</div>
					{/each}
					<form
						class="flex flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void inviteByEmail();
						}}
					>
						<span class="text-sm font-medium">By email</span>
						<div class="flex gap-2">
							<Input type="email" bind:value={inviteAddress} aria-label="Email address to invite" placeholder="name@example.com" autocomplete="off" required />
							<ToggleGroup.Root
								type="single"
								variant="outline"
								value={inviteRole}
								onValueChange={(value) => {
									if (value) inviteRole = value as InviteRole;
								}}
								aria-label="Role to invite to"
							>
								{#each INVITE_ROLES as role (role)}
									<ToggleGroup.Item value={role} class="whitespace-nowrap">{roleOf(role)}</ToggleGroup.Item>
								{/each}
							</ToggleGroup.Root>
							<Button type="submit" disabled={sharing.busy}>Invite</Button>
						</div>
					</form>
					{#if sharing.invited.length > 0}
						<ul class="flex flex-col gap-2" aria-label="Invited by email">
							{#each sharing.invited as invite (invite.email)}
								<li class="flex items-center gap-3 text-sm">
									<span class="min-w-0 flex-1 truncate">{invite.email}</span>
									<span class="text-fg-muted">{roleOf(invite.role)}, invited</span>
									<Button variant="ghost" size="sm" disabled={sharing.busy} onclick={() => void sharing.cancelInvite(invite.email)}>Cancel</Button>
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				<section aria-labelledby="share-who" class="flex flex-col gap-3">
					<h3 id="share-who" class={GROUP}>Who else can see it</h3>
					<ToggleGroup.Root
						type="single"
						variant="outline"
						value={visibility}
						onValueChange={(value) => {
							if (value) void sharing.setVisibility(value as Visibility);
						}}
						aria-labelledby="share-who"
						disabled={sharing.busy}
					>
						{#each VISIBILITIES as option (option.value)}
							<ToggleGroup.Item value={option.value}>{option.label}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
					<p class="text-fg-muted text-sm">{VISIBILITIES.find((option) => option.value === visibility)?.says}</p>
					{#if visibility === 'link' && publicLink}
						{@render linkRow('Link to view this world', publicLink, () => void sharing.renewPublicLink())}
					{/if}
					<TodoNote>Listed in the gallery (D86; M6b).</TodoNote>
				</section>
			{/if}

			{#if sharing.error}<p role="alert" class="text-danger-text text-sm">{sharing.error}</p>{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
