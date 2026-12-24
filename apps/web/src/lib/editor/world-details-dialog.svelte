<!--
	What the world itself says, in one place: its name; the subtitle under that on the map's sheet (PLAN
	D133), which is taken off where it is saved blank; and, for a world in an account, the description its
	card in the gallery and its page show (D86). Opened from the world's name in the bar, and at the
	subtitle from Style settings.
-->
<script lang="ts" module>
	export type WorldField = 'name' | 'subtitle';
</script>

<script lang="ts">
	import { MAX_SUBTITLE_LENGTH } from '@map/doc';
	import { WORLD_DESCRIPTION_MAX_LENGTH, WORLD_NAME_MAX_LENGTH } from '../account/limits';
	import Busy from '../components/busy.svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Input } from '../components/ui/input/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';
	import UnavailableButton from '../components/unavailable-button.svelte';
	import { TRY_AGAIN } from '../failures';
	import { notify } from '../notify';
	import { FIELD_HINT, FIELD_LABEL } from '../styles/type.js';

	/** Where the world's description is read and kept. */
	interface DescriptionStore {
		read(): Promise<string>;
		keep(description: string): Promise<void>;
	}

	let {
		at = $bindable(),
		name,
		subtitle,
		descriptions,
		onrename,
		onsubtitle,
	}: {
		/** The field it opens at, while it is open. */
		at: WorldField | undefined;
		name: string;
		subtitle: string;
		/** Absent for a world with no description to set, a guest's. */
		descriptions?: DescriptionStore;
		onrename: (name: string) => void;
		onsubtitle: (subtitle: string) => void;
	} = $props();

	const id = $props.id();
	const FIELD = 'flex flex-col gap-1.5';

	let typed = $state({ name: '', subtitle: '', description: '' });
	/** The description as it is kept, once it is read. */
	let kept = $state<string>();
	let saving = $state(false);
	let nameField = $state<HTMLInputElement | null>(null);
	let subtitleField = $state<HTMLInputElement | null>(null);

	function begin(): void {
		typed = { name, subtitle, description: '' };
		kept = undefined;
		descriptions?.read().then(
			(description) => {
				typed.description = description;
				kept = description;
			},
			() => notify.error('Could not load the description', { description: TRY_AGAIN }),
		);
	}

	async function save(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const given = { name: typed.name.trim(), subtitle: typed.subtitle.trim(), description: typed.description.trim() };
		if (!given.name || saving) return;
		if (descriptions && kept !== undefined && given.description !== kept) {
			saving = true;
			try {
				await descriptions.keep(given.description);
			} catch {
				notify.error('Could not save the description', { description: TRY_AGAIN });
				return;
			} finally {
				saving = false;
			}
		}
		if (given.name !== name) onrename(given.name);
		if (given.subtitle !== subtitle) onsubtitle(given.subtitle);
		at = undefined;
	}
</script>

<Dialog.Root
	bind:open={
		() => at !== undefined,
		(open) => {
			if (!open) at = undefined;
		}
	}
>
	<Dialog.Content
		class="sm:max-w-md"
		onOpenAutoFocus={(event) => {
			event.preventDefault();
			begin();
			const field = at === 'subtitle' ? subtitleField : nameField;
			// The words are put in the field first, so that they are there to select.
			if (field) field.value = at === 'subtitle' ? subtitle : name;
			field?.focus();
			field?.select();
		}}
	>
		<form onsubmit={save} class="flex flex-col gap-4">
			<Dialog.Title>World details</Dialog.Title>
			<div class={FIELD}>
				<label for="{id}-name" class={FIELD_LABEL}>Name</label>
				<Input id="{id}-name" bind:ref={nameField} bind:value={typed.name} maxlength={WORLD_NAME_MAX_LENGTH} autocomplete="off" />
			</div>
			<div class={FIELD}>
				<label for="{id}-subtitle" class={FIELD_LABEL}>Subtitle</label>
				<Input
					id="{id}-subtitle"
					bind:ref={subtitleField}
					bind:value={typed.subtitle}
					maxlength={MAX_SUBTITLE_LENGTH}
					autocomplete="off"
					aria-describedby="{id}-subtitle-hint"
				/>
				<p id="{id}-subtitle-hint" class={FIELD_HINT}>Appears under the world’s name on the map, if turned on in Style settings.</p>
			</div>
			{#if descriptions}
				<div class={FIELD}>
					<label for="{id}-description" class={FIELD_LABEL}>Description</label>
					<Textarea
						id="{id}-description"
						bind:value={typed.description}
						maxlength={WORLD_DESCRIPTION_MAX_LENGTH}
						disabled={kept === undefined}
						aria-describedby="{id}-description-hint"
					/>
					<p id="{id}-description-hint" class={FIELD_HINT}>Introduces your world in the gallery.</p>
				</div>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" disabled={saving} onclick={() => (at = undefined)}>Cancel</Button>
				<UnavailableButton type="submit" disabled={saving} unavailable={typed.name.trim() ? undefined : 'Enter a name.'}>
					{#if saving}<Busy>Saving</Busy>{:else}Save{/if}
				</UnavailableButton>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
