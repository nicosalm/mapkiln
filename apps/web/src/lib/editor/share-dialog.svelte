<!--
	Sharing a world (PLAN D15, D41), in the editor's panel frame. Everyone sees who is in it. An
	owner changes roles, removes people, copies an invite link for editing, and invites by email to
	edit or to view. They can open the world to a public link for viewing, or list it in the gallery
	(D86) under their display name and with a description. An owner who still has the starting name
	is asked for one. Anyone else may leave. Resetting a link stops the old one. Each person's
	avatar carries their mark (D91).
-->
<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import XIcon from '@lucide/svelte/icons/x';
	import { SITE } from '@map/shared';
	import type { Role } from '@map/sync';
	import { tick } from 'svelte';
	import { UNNAMED_USER } from '../account/initials';
	import { DISPLAY_NAME_MAX_LENGTH, WORLD_DESCRIPTION_MAX_LENGTH } from '../account/limits';
	import NameForm from '../account/name-form.svelte';
	import { accountSession } from '../account/session.svelte';
	import { needsName } from '../account/shown-name';
	import Avatar from '../components/account/avatar.svelte';
	import Busy from '../components/busy.svelte';
	import LengthCount from '../components/length-count.svelte';
	import { SUPPORT_HREF } from '../components/site/site';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Input } from '../components/ui/input/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import UnavailableButton from '../components/unavailable-button.svelte';
	import { GALLERY_REFUSALS, listingOpensAt, listingTime } from '../gallery/refusals';
	import { notify } from '../notify';
	import { DIALOG_FROM_TOP, MENU_WIDTH, PANEL, PANEL_BODY, PANEL_HEADER, PANEL_TITLE } from '../styles/surfaces.js';
	import { FIELD_HINT, FIELD_LABEL, GROUP_HEADING, TEXT_LINK } from '../styles/type.js';
	import type { InviteRole, Visibility } from '../worlds/cloud';
	import { joinLink, viewLink, worldLink } from '../worlds/links';
	import { ROLE_LABELS } from '../worlds/roles';
	import type { WorldSharing } from '../worlds/sharing.svelte';
	import { VISIBILITIES, VISIBILITY_LABELS } from '../worlds/visibility';
	import type { WorldMarks } from '../worlds/world-marks.svelte';

	let {
		open = $bindable(false),
		worldName,
		sharing,
		marks,
		selfId,
		worldWords = '',
		onleft,
	}: {
		open?: boolean;
		worldName: string;
		sharing: WorldSharing;
		/** The world's own description in plain words (PLAN D164): what the gallery's starts from. */
		worldWords?: string;
		marks?: WorldMarks;
		selfId: string;
		/** The person left the world from here. */
		onleft: () => void;
	} = $props();

	const INVITE_LINK = 'Invite link';
	const INVITE_ROLES: InviteRole[] = ['editor', 'viewer'];
	/** What each visibility lets other people see. */
	const SAYS: Partial<Record<Visibility, string>> = {
		link: 'Anyone with the link can view this world and its descriptions, even without an account.',
		listed: 'Anyone can view this world and its descriptions, even without an account.',
	};

	$effect(() => {
		if (open) void sharing.load();
	});
	$effect(() => {
		void marks?.meet(sharing.people.map((person) => person.userId));
	});

	const visibility = $derived(sharing.sharing?.visibility ?? 'private');
	/** When this account can first list a world, if it is too new to list one now. */
	const listingOpens = $derived.by(() => {
		const now = Date.now();
		const opensAt = open ? listingOpensAt(accountSession.account?.createdAt, now) : undefined;
		return opensAt === undefined ? undefined : listingTime(opensAt, now);
	});
	/** Why staff took the world down, while it is: its sharing stays shut until they lift it. */
	const takedown = $derived(sharing.sharing?.takedownReason);
	/** Gallery chosen and not yet confirmed: what listing shows of the owner and the world comes first. */
	let listing = $state(false);
	/** The listing asks for a display name: there is none yet, or it is being changed. */
	let naming = $state(false);
	let nameField = $state<HTMLInputElement | null>(null);
	let listedName = $state('');
	let listedDescription = $state('');
	/** The description as edited once the world is listed. */
	let description = $state('');
	let savingDescription = $state(false);

	$effect(() => {
		description = sharing.description;
	});
	// A listing not gone through with ends with the dialog: opened again, it shows what the world is.
	$effect(() => {
		if (open) return;
		listing = false;
		describing = false;
		description = sharing.description;
	});

	/** A visibility chosen and on its way: shown at once, and the world's own again once it answers. */
	/** Why Save does nothing: the description is the one saved. */
	const NO_CHANGES = 'No changes';
	let asked = $state<Visibility>();

	function chooseVisibility(value: Visibility) {
		if (value === 'listed' && visibility !== 'listed') {
			listedName = accountSession.account?.displayName ?? '';
			listedDescription = sharing.description || worldWords.slice(0, WORLD_DESCRIPTION_MAX_LENGTH);
			naming = needsName(accountSession.account);
			listing = true;
			return;
		}
		listing = false;
		asked = value;
		void sharing.setVisibility(value).finally(() => {
			asked = undefined;
		});
	}

	async function editName(): Promise<void> {
		naming = true;
		await tick();
		nameField?.focus();
	}

	/** Whether the description is being written. Its Save closes its form alone: everything else here applies as it is changed. */
	let describing = $state(false);
	let describeButton = $state<HTMLElement | null>(null);

	async function stopDescribing(): Promise<void> {
		describing = false;
		description = sharing.description;
		await tick();
		describeButton?.focus();
	}

	async function saveDescription(): Promise<void> {
		savingDescription = true;
		await sharing.describe(description);
		savingDescription = false;
		if (!sharing.error) await stopDescribing();
	}

	let publishing = $state(false);

	async function list() {
		const account = accountSession.account;
		if (!account) return;
		const name = listedName.trim();
		const renamed = name !== (account.displayName ?? '');
		publishing = true;
		await sharing.list({ id: account.id, name: renamed ? name : undefined }, listedDescription);
		if (renamed) await accountSession.refresh();
		publishing = false;
		if (!sharing.error) listing = false;
	}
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

	/** Ends a link and makes a new one, saying so: the only other sign is a token changing in its field. */
	async function resetLink(renew: () => Promise<boolean>) {
		if (await renew()) notify.success('Link reset');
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

	let inviting = $state(false);

	async function inviteByEmail() {
		const address = inviteAddress.trim();
		if (!address) return;
		inviting = true;
		const sent = await sharing.invite(address, inviteRole);
		inviting = false;
		if (sent) {
			notify.success(`Invited ${address}`);
			inviteAddress = '';
		}
	}

	/** Whose menu is open. Held here, so a choice closes it: a role chosen would leave it open by itself. */
	let menuFor = $state<string | undefined>(undefined);

	function choose(change: () => Promise<unknown>) {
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

{#snippet linkRow(label: string, link: string, renew?: () => void)}
	<div class="flex gap-2">
		<Input aria-label={label} value={link} readonly onfocus={(event) => event.currentTarget.select()} />
		{@render iconButton('Copy link', CopyIcon, () => void copy(link))}
		{#if renew}{@render iconButton('Reset link', RefreshCwIcon, renew)}{/if}
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content showCloseButton={false} class="{PANEL} {DIALOG_FROM_TOP} shadow-dialog gap-0 p-0 ring-0 sm:max-w-md">
		<div class="{PANEL_HEADER} shrink-0 pl-4">
			<Dialog.Title bar={false} class={PANEL_TITLE}>{sharing.isOwner ? 'Share' : 'Members of'} “{worldName}”</Dialog.Title>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon" aria-label="Close"><XIcon /></Button>
				{/snippet}
			</Dialog.Close>
		</div>
		<Dialog.Description class="sr-only">This world’s members and visibility.</Dialog.Description>
		<div class="{PANEL_BODY} p-4">
			<section aria-labelledby="share-people" class="flex flex-col gap-3">
				<h3 id="share-people" class={GROUP_HEADING}>Members</h3>
				<ul class="flex flex-col gap-3" aria-labelledby="share-people">
					{#each sharing.people as person (person.userId)}
						{@const self = person.userId === selfId}
						<li class="flex items-center gap-3">
							<Avatar id={person.userId} photo={person.photo} mark={marks?.of(person.userId)} />
							<span class="flex min-w-0 flex-1 flex-col text-sm">
								<span class="truncate">{person.name ?? UNNAMED_USER}{#if self}{' '}<span class="text-fg-muted">(you)</span>{/if}</span>
								<span class="text-fg-muted truncate">@{person.username}</span>
							</span>
							{#if sharing.isOwner && person.role !== 'owner'}
								<DropdownMenu.Root
									open={menuFor === person.userId}
									onOpenChange={(opened) => (menuFor = opened ? person.userId : undefined)}
								>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<Button {...props} variant="ghost" size="sm" aria-label="{roleOf(person.role)}, change for {person.name ?? UNNAMED_USER} (@{person.username})">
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
				{#if sharing.isOwner && needsName(accountSession.account) && !listing}
					<NameForm action="Save" busyLabel="Saving" onsaved={() => void sharing.load()} />
				{/if}
			</section>

			{#if sharing.isOwner && sharing.inviteToken}
				{@const inviteLink = joinLink(location.origin, sharing.inviteToken)}
				<section aria-labelledby="share-invite" class="flex flex-col gap-3">
					<h3 id="share-invite" class={GROUP_HEADING}>Invite</h3>
					<div class="flex flex-col gap-1.5">
						<span class={FIELD_LABEL}>{INVITE_LINK}</span>
						{@render linkRow(INVITE_LINK, inviteLink, () => void resetLink(() => sharing.renewInvite()))}
						<span class={FIELD_HINT}>Anyone with the link can join and edit this world.</span>
					</div>
					<form
						class="flex flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void inviteByEmail();
						}}
					>
						<span class={FIELD_LABEL}>By email</span>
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
							<Button type="submit" disabled={sharing.busy}>
								{#if inviting}<Busy>Inviting</Busy>{:else}Invite{/if}
							</Button>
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
					<h3 id="share-who" class={GROUP_HEADING}>Visibility</h3>
					{#if takedown}
						<p class="text-sm">
							MapKiln staff took this world down: {takedown}. It stays private until they lift the takedown. If you think
							this was a mistake, write to <a class={TEXT_LINK} href={SUPPORT_HREF}>{SITE.support}</a>.
						</p>
					{/if}
					<ToggleGroup.Root
						type="single"
						variant="outline"
						bind:value={
							() => (listing ? 'listed' : (asked ?? visibility)),
							(value) => {
								if (value) chooseVisibility(value as Visibility);
							}
						}
						aria-labelledby="share-who"
						disabled={sharing.busy || takedown !== undefined}
					>
						{#each VISIBILITIES as option (option)}
							<ToggleGroup.Item value={option}>{VISIBILITY_LABELS[option]}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
					{#if listing && listingOpens}
						<p class="text-sm" role="status">{GALLERY_REFUSALS.listingAge} You will be able to list this world {listingOpens}.</p>
					{:else if listing}
						<p class={FIELD_HINT}>{SAYS.listed}</p>
						<form
							class="flex flex-col gap-3"
							aria-label="List in the gallery"
							onsubmit={(event) => {
								event.preventDefault();
								void list();
							}}
						>
							{#if naming}
								<div class="flex flex-col gap-1.5">
									<label for="listed-name" class={FIELD_LABEL}>Your display name</label>
									<Input
										id="listed-name"
										bind:ref={nameField}
										bind:value={listedName}
										required
										maxlength={DISPLAY_NAME_MAX_LENGTH}
										autocomplete="name"
										aria-describedby="listed-name-count"
									/>
									<LengthCount id="listed-name-count" value={listedName} max={DISPLAY_NAME_MAX_LENGTH} />
									<span class={FIELD_HINT}>The name people see in the gallery.</span>
								</div>
							{:else}
								<div class="flex flex-col gap-1.5">
									<div class="flex h-6 items-center justify-between gap-2">
										<span class={FIELD_LABEL}>Your display name</span>
										<Button variant="ghost" size="xs" aria-label="Edit your display name" onclick={() => void editName()}>Edit</Button>
									</div>
									<p class="text-sm break-words">{listedName}</p>
								</div>
							{/if}
							<div class="flex flex-col gap-1.5">
								<label for="listed-description" class={FIELD_LABEL}>Description</label>
								<Textarea id="listed-description" bind:value={listedDescription} maxlength={WORLD_DESCRIPTION_MAX_LENGTH} placeholder="Optional" />
							</div>
							<div class="flex justify-end gap-2">
								<Button variant="outline" onclick={() => (listing = false)}>Cancel</Button>
								<Button type="submit" disabled={sharing.busy}>
									{#if publishing}<Busy>Listing</Busy>{:else}List in gallery{/if}
								</Button>
							</div>
						</form>
					{:else}
						{#if SAYS[visibility]}<p class={FIELD_HINT}>{SAYS[visibility]}</p>{/if}
						{#if visibility === 'link' && publicLink}
							{@render linkRow('Public link', publicLink, () => void resetLink(() => sharing.renewPublicLink()))}
						{:else if visibility === 'listed'}
							{@render linkRow('World link', worldLink(location.origin, sharing.worldId))}
							{#if describing}
								<form
									class="flex flex-col gap-1.5"
									onsubmit={(event) => {
										event.preventDefault();
										void saveDescription();
									}}
								>
									<label for="world-description" class={FIELD_LABEL}>Description</label>
									<Textarea id="world-description" bind:value={description} maxlength={WORLD_DESCRIPTION_MAX_LENGTH} placeholder="Optional" />
									<div class="flex justify-end gap-2 pt-1.5">
										<Button variant="outline" disabled={savingDescription} onclick={() => void stopDescribing()}>Cancel</Button>
										<UnavailableButton
											type="submit"
											disabled={sharing.busy}
											unavailable={description.trim() === sharing.description ? NO_CHANGES : undefined}
										>
											{#if savingDescription}<Busy>Saving</Busy>{:else}Save{/if}
										</UnavailableButton>
									</div>
								</form>
							{:else}
								<div class="flex flex-col gap-1.5">
									<div class="flex h-6 items-center justify-between gap-2">
										<span class={FIELD_LABEL}>Description</span>
										<Button bind:ref={describeButton} variant="ghost" size="xs" aria-label="Edit description" onclick={() => (describing = true)}>Edit</Button>
									</div>
									<p class={['text-sm break-words whitespace-pre-line', !sharing.description && 'text-fg-muted']}>{sharing.description || 'No description yet.'}</p>
								</div>
							{/if}
						{/if}
					{/if}
				</section>
			{/if}

			<!-- The dialog can scroll, so a new error scrolls into view. -->
			{#if sharing.error}
				<p role="alert" class="text-danger-text text-sm" {@attach (alert) => alert.scrollIntoView({ block: 'nearest' })}>{sharing.error}</p>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
