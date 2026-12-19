<!--
	Choosing the avatar (PLAN D54): the one in use large, with the person's mark as others see it
	(D91), and beside it the other to choose from, small: the identicon drawn from the account's id,
	or the photo they uploaded. Upload photo opens the crop step, and the photo saved is shown at
	once; Remove photo deletes it, the identicon standing in its place.
-->
<script lang="ts">
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import { MARK_LABELS, type Mark } from '../../account/marks';
	import { PHOTO_MESSAGES } from '../../account/photo';
	import { readPicture } from '../../account/photo-image';
	import { Button } from '../ui/button/index.js';
	import Avatar from './avatar.svelte';
	import PhotoCropDialog from './photo-crop-dialog.svelte';

	let {
		id,
		photo,
		photoShown,
		mark,
		busy = false,
		error,
		onshow,
		onupload,
		onremove,
	}: {
		id: string;
		/** The address of the photo the person uploaded, shown or not. */
		photo?: string;
		photoShown: boolean;
		mark?: Mark;
		busy?: boolean;
		/** Why the last change of avatar did not go through. */
		error?: string;
		onshow: (shown: boolean) => void;
		/** Sends the photo prepared; whether it was kept. */
		onupload: (photo: Blob) => Promise<boolean>;
		onremove: () => void;
	} = $props();

	const ACCEPTED = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

	let fileInput = $state<HTMLInputElement>();
	let picture = $state<ImageBitmap>();
	let cropping = $state(false);
	let unreadable = $state(false);

	const shown = $derived(photo && photoShown ? 'photo' : 'identicon');

	async function onFileChosen() {
		const file = fileInput?.files?.[0];
		if (fileInput) fileInput.value = '';
		if (!file) return;
		const read = await readPicture(file);
		unreadable = !read;
		if (!read) return;
		picture?.close();
		picture = read;
		cropping = true;
	}

	async function save(prepared: Blob) {
		if (await onupload(prepared)) cropping = false;
	}
</script>

<div class="flex flex-col gap-2">
	<div class="flex flex-wrap items-center gap-4">
		<span class="relative flex size-12" role="img" aria-label="Your avatar, your {shown}{mark ? `, ${MARK_LABELS[mark]}` : ''}">
			<Avatar {id} photo={shown === 'photo' ? photo : undefined} {mark} size="md" pointerOnly />
		</span>
		{#if photo}
			<button
				type="button"
				class="focus-visible:ring-focus-ring/50 flex rounded-full outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50"
				aria-label="Use your {shown === 'photo' ? 'identicon' : 'photo'}"
				title="Use your {shown === 'photo' ? 'identicon' : 'photo'}"
				disabled={busy}
				onclick={() => onshow(shown !== 'photo')}
			>
				<span class="flex" aria-hidden="true">
					<Avatar {id} photo={shown === 'photo' ? undefined : photo} tooltip={false} />
				</span>
			</button>
		{/if}
		<div class="flex items-center gap-2">
			<input
				bind:this={fileInput}
				type="file"
				accept={ACCEPTED}
				class="hidden"
				aria-label="Choose a photo"
				onchange={() => void onFileChosen()}
			/>
			<Button variant="outline" size="sm" disabled={busy} onclick={() => fileInput?.click()}>
				<UploadIcon />Upload photo
			</Button>
			{#if photo}
				<Button variant="ghost" size="sm" disabled={busy} onclick={onremove}><TrashIcon />Remove photo</Button>
			{/if}
		</div>
	</div>
	{#if unreadable}<p role="alert" class="text-danger-text text-sm">{PHOTO_MESSAGES.invalid}</p>{/if}
</div>

<PhotoCropDialog bind:open={cropping} {picture} {busy} {error} onsave={(prepared) => void save(prepared)} />
