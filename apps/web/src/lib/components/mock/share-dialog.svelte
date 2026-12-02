<!--
	Sharing a world (PLAN D41, D86, M5): invite people to edit or view it, see who is in it, and
	choose who else can see it, by link or listed in the gallery, with how the owner's name will
	read there. In the editor's panel frame (`PANEL`), as World settings is. A mock until M5,
	outlined in red: nothing is sent or saved.
-->
<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import XIcon from '@lucide/svelte/icons/x';
	import { shownMark } from '../../account/mock-account';
	import { MOCK_PEOPLE, ROLE_LABELS, VISIBILITY_LABELS, type Visibility } from '../../account/mock-collab';
	import { PANEL, PANEL_BODY, PANEL_HEADER, PANEL_TITLE } from '../../styles/surfaces.js';
	import { EYEBROW } from '../../styles/type.js';
	import Avatar from '../account/avatar.svelte';
	import { TODO_FRAME } from '../site/todo.js';
	import TodoNote from '../site/todo-note.svelte';
	import { Button } from '../ui/button/index.js';
	import * as Dialog from '../ui/dialog/index.js';
	import { Input } from '../ui/input/index.js';
	import * as ToggleGroup from '../ui/toggle-group/index.js';

	let { open = $bindable(false), worldName }: { open?: boolean; worldName: string } = $props();

	let visibility = $state<Visibility>('private');
	const VISIBILITIES: Visibility[] = ['private', 'link', 'listed'];
	const SHORT: Record<Visibility, string> = { private: 'Private', link: 'Link', listed: 'Gallery' };
	const GROUP = `text-fg-muted ${EYEBROW}`;
</script>

<Dialog.Root bind:open>
	<Dialog.Content showCloseButton={false} class="{PANEL} gap-0 p-0 ring-0 sm:max-w-md {TODO_FRAME}">
		<div class={PANEL_HEADER}>
			<Dialog.Title class={PANEL_TITLE}>Share “{worldName}”</Dialog.Title>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon" aria-label="Close"><XIcon /></Button>
				{/snippet}
			</Dialog.Close>
		</div>
		<Dialog.Description class="sr-only">Invite people to edit or view this world.</Dialog.Description>
		<div class={PANEL_BODY}>
			<section aria-labelledby="share-people" class="flex flex-col gap-3">
				<h3 id="share-people" class={GROUP}>People</h3>
				<div class="flex gap-2">
					<Input aria-label="Email addresses to invite" placeholder="Email addresses" readonly />
					<Button variant="outline">Can edit</Button>
					<Button>Invite</Button>
				</div>
				<ul class="flex flex-col gap-3" aria-label="People in this world">
					{#each MOCK_PEOPLE as person (person.name)}
						<li class="flex items-center gap-3">
							<Avatar name={person.name} photo={person.photo} mark={shownMark(person.marks)} tooltip={false} />
							<span class="min-w-0 flex-1 truncate text-sm">{person.name}</span>
							<span class="text-fg-muted text-sm">{ROLE_LABELS[person.role]}</span>
						</li>
					{/each}
				</ul>
			</section>

			<section aria-labelledby="who-can-see" class="flex flex-col gap-3">
				<h3 id="who-can-see" class={GROUP}>Who else can see it</h3>
				<ToggleGroup.Root
					type="single"
					variant="outline"
					value={visibility}
					onValueChange={(value) => {
						if (value) visibility = value as Visibility;
					}}
					aria-labelledby="who-can-see"
				>
					{#each VISIBILITIES as option (option)}
						<ToggleGroup.Item value={option}>{SHORT[option]}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
				<p class="text-fg-muted text-sm">{VISIBILITY_LABELS[visibility]}.</p>
				{#if visibility !== 'private'}
					<div class="flex gap-2">
						<Input aria-label="Link to view this world" value="mapkiln.com/v/8f3k2q9x1m" readonly />
						<Button variant="outline" size="icon" aria-label="Copy the link"><CopyIcon /></Button>
						<Button variant="outline" size="icon" aria-label="Make a new link, so the old one stops working">
							<RefreshCwIcon />
						</Button>
					</div>
				{/if}
				{#if visibility === 'listed'}
					<p class="text-sm">
						Listing shows the whole world to everyone who opens it, beside your name as
						<span class="font-medium">{MOCK_PEOPLE[0]?.name}</span>. You can take it out of the gallery at any time.
					</p>
				{/if}
			</section>

			<TodoNote>Mock: invites, roles, links and listing arrive in M5 and M6b (D41, D86). Nothing here is sent or saved.</TodoNote>
		</div>
	</Dialog.Content>
</Dialog.Root>
