<!--
	A named thing's Details (PLAN D139): a page of it over the middle of the canvas, as far from
	the canvas's left as the outline stands from its right. It reads first: the description as the
	page's column, with every thing it mentions a link to that thing's Details, and beside it what
	the pack asks of its kind (a settlement's population, a realm's capital), the world's own
	fields, and what points to it through a field (a settlement's constituents). Edit turns them
	into fields to type in; Save writes them all as one undo step, Cancel leaves them as they were.
	It is not modal: the map and the outline stay in reach, and another row's arrow shows that
	thing's Details here. Someone who only views the world reads, with nothing to change.
-->
<script lang="ts">
	import LocateIcon from '@lucide/svelte/icons/locate';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import XIcon from '@lucide/svelte/icons/x';
	import { type DescriptionPart, type FieldValue, MAX_CUSTOM_FIELDS, MAX_FIELD_TEXT_LENGTH, type NamedEntity } from '@map/doc';
	import type { NamedType } from '@map/engine';
	import type { DetailField } from '@map/packs';
	import type { FaceStyle } from '@map/text';
	import { tick } from 'svelte';
	import * as AlertDialog from '../components/ui/alert-dialog/index.js';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Input } from '../components/ui/input/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { couldNot } from '../failures';
	import { notify } from '../notify';
	import { DETAILS_DOCK, INLINE_LINK, PANEL, PANEL_HEADER, UNAVAILABLE } from '../styles/surfaces.js';
	import { EYEBROW } from '../styles/type.js';
	import { shownScheme } from '../theme/scheme';
	import AddFieldDialog from './add-field-dialog.svelte';
	import { METERS_PER_MM } from './config';
	import DescriptionText from './description-text.svelte';
	import {
		choicesFor,
		customFieldOf,
		DESCRIPTION_TOO_LONG,
		descriptionFits,
		detailFieldsOf,
		groundColorAt,
		latitudeText,
		readableGround,
		referencesTo,
		titleLook,
		valueText,
	} from './details';
	import type { Editor } from './editor.svelte';
	import { givePage, PAGE_FAMILY } from './faces';
	import MentionEditor from './mention-editor.svelte';
	import { capitalized, NAME_GROUPS } from './names';
	import ThingSummary from './thing-summary.svelte';

	let { editor }: { editor: Editor } = $props();

	const NO_CHOICE = 'None';
	/** A map face's style as type on the page. */
	const FACE_TYPE: Record<FaceStyle, string> = {
		regular: 'font-normal',
		medium: 'font-medium',
		semibold: 'font-semibold',
		italic: 'font-normal italic',
	};
	const NOT_A_NUMBER = 'Enter a number.';

	const entity = $derived(editor.outlineOpen ? editor.entity(editor.detailsId) : undefined);
	const kind = $derived(entity && editor.kindOf(entity));
	const noun = $derived(entity ? editor.nounOfEntity(entity) : '');
	const fields = $derived(entity && kind ? detailFieldsOf(editor.content, editor.customFields, entity, kind) : []);
	const filled = $derived(fields.filter((field) => entity?.fields?.[field.id]));
	const references = $derived(entity ? referencesTo(editor.content, editor.entities, entity.id) : []);
	/** The title is set as the name is on the map in the world's style, in the scheme on screen. */
	const look = $derived(kind && titleLook(editor.sceneStyle, kind, shownScheme()));
	const ink = $derived(look?.color ?? editor.sceneStyle.palette[shownScheme()].symbol);
	/**
	 * What the title stands on: the ground where the name stands, as the map draws it there (snow
	 * in the north, a forest's green, a coast's sand), or the style's paper until the map is drawn.
	 * Washed toward the map's halo where the title would not read on it.
	 */
	const ground = $derived.by(() => {
		const colors = editor.sceneStyle.palette[shownScheme()];
		const { scene, sceneStyle } = editor;
		const under =
			entity && scene
				? groundColorAt(scene, sceneStyle, shownScheme(), editor.standing(entity), METERS_PER_MM)
				: colors.paper;
		return readableGround(under, ink, colors['symbol-halo']);
	});
	const latitude = $derived(entity ? latitudeText(editor.latitudeOf(entity)) : '');

	$effect(() => {
		givePage(editor.typeface);
	});

	interface Editing {
		id: string;
		/** Each field's words as typed, by field id, for those typed in. */
		typed: Record<string, string>;
		/** Each field that names another thing as chosen, by field id, for those chosen. */
		chosen: Record<string, FieldValue | undefined>;
		description?: DescriptionPart[];
	}

	let editing = $state<Editing>();
	let adding = $state(false);
	let removing = $state<DetailField | undefined>(undefined);
	let shownId: string | undefined;

	const savedValue = (field: DetailField): FieldValue | undefined => entity?.fields?.[field.id];
	const inputId = (field: DetailField) => `details-${field.id}`;
	const wordsOf = (value: FieldValue | undefined) =>
		!value ? '' : 'number' in value ? value.number.toLocaleString('en-US') : 'text' in value ? value.text : '';

	let panel = $state<HTMLElement>();
	let editButton = $state<HTMLElement | null>(null);

	/** Turns the page into fields, the keyboard on the description, where it starts. */
	async function startEditing(): Promise<void> {
		if (!entity || !editor.canEdit) return;
		editing = { id: entity.id, typed: {}, chosen: {} };
		await tick();
		panel?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
	}

	/** Back to reading, the keyboard on Edit, where the editing began. */
	async function stopEditing(): Promise<void> {
		editing = undefined;
		await tick();
		editButton?.focus();
	}

	/** What a field would be saved as: its words read for its type, or wrong for a number that is none. */
	function typedValue(field: DetailField, words: string): FieldValue | undefined | 'wrong' {
		const trimmed = words.trim();
		if (trimmed === '') return undefined;
		if (field.type !== 'number') return { text: trimmed };
		const number = Number(trimmed.replaceAll(',', ''));
		return Number.isFinite(number) ? { number } : 'wrong';
	}

	const wrong = $derived(
		fields.filter((field) => {
			const typed = editing?.typed[field.id];
			return typed !== undefined && typedValue(field, typed) === 'wrong';
		}),
	);
	const changed = $derived(
		editing !== undefined &&
			(editing.description !== undefined ||
				Object.keys(editing.chosen).length > 0 ||
				Object.entries(editing.typed).some(([id, words]) => words.trim() !== wordsOf(entity?.fields?.[id]))),
	);

	function save(): void {
		if (!entity || !editing || wrong.length > 0) return;
		const values: Record<string, FieldValue | undefined> = { ...editing.chosen };
		for (const field of fields) {
			const typed = editing.typed[field.id];
			if (typed === undefined || typed.trim() === wordsOf(savedValue(field))) continue;
			const value = typedValue(field, typed);
			if (value !== 'wrong') values[field.id] = value;
		}
		if (editing.description && !descriptionFits(editing.description)) {
			notify.warning(DESCRIPTION_TOO_LONG);
			return;
		}
		if (!editor.saveDetails(entity.id, { fields: values, description: editing.description })) {
			notify.error(couldNot('save the Details'));
			return;
		}
		void stopEditing();
	}

	/** Whether the world holds as many fields of its own as it may. */
	const fieldsFull = $derived(editor.customFields.length >= MAX_CUSTOM_FIELDS);
	/** Why Save cannot be pressed yet: a number field holds words. */
	const saveBlocked = $derived(wrong[0] && `Enter a number in ${wrong[0].label}.`);

	// Where the world can no longer be edited (the stage changed, or the room says so) the page reads again.
	$effect(() => {
		if (!editor.canEdit && editing) editing = undefined;
	});

	/** Goes elsewhere from the Details; the editor asks first where unsaved edits stand. */
	function leaveTo(to: string | undefined): void {
		if (to === undefined) editor.closeDetails();
		else editor.openDetails(to);
	}

	/** Brings the thing into view on the map, out from under its Details, which close. */
	function showOnMap(id: string): void {
		editor.closeDetails();
		if (editor.detailsId === undefined) editor.revealNamed(id);
	}

	$effect(() => {
		editor.detailsUnsaved = changed;
	});

	// Another thing's Details, opened from the outline or the map, start in reading, unless they
	// were opened to be written in.
	$effect(() => {
		const id = editor.detailsId;
		if (editor.detailsEditAsked !== undefined && editor.detailsEditAsked === entity?.id) {
			editor.detailsEditAsked = undefined;
			shownId = id;
			if (editing?.id !== id) void startEditing();
			return;
		}
		if (id === shownId) return;
		shownId = id;
		if (editing && editing.id !== id) editing = undefined;
	});

	function removeAsked(field: DetailField): void {
		const custom = customFieldOf(editor.customFields, field.id);
		if (!custom) return;
		// A field of this thing's alone goes at once; one asked of many asks first.
		if ('entity' in custom.scope) removeField(custom.id);
		else removing = field;
	}

	/** Takes a field of the world's own away, and whatever was typed in it with it. */
	function removeField(id: string): void {
		editor.removeCustomField(id);
		if (!editing) return;
		delete editing.typed[id];
		delete editing.chosen[id];
	}

	/** Who a field of the world's own is asked of, as its removal says it. */
	const reachOf = (field: DetailField) => {
		const custom = customFieldOf(editor.customFields, field.id);
		if (!custom || 'entity' in custom.scope) return '';
		const typeNoun = NAME_GROUPS[custom.scope.type as NamedType]?.noun ?? custom.scope.type;
		return custom.scope.classId === undefined ? `every ${typeNoun}` : `every ${noun}`;
	};

	function onkeydown(event: KeyboardEvent): void {
		const target = event.target as HTMLElement;
		if (event.key !== 'Escape' || target.isContentEditable || target instanceof HTMLInputElement) return;
		event.stopPropagation();
		if (editing && !changed) void stopEditing();
		else leaveTo(undefined);
	}
</script>

<!-- A mention's preview of its thing: what the cue on the map tells of it, its name heading it. -->
{#snippet mentionPreview(thing: NamedEntity)}
	<div class="whitespace-nowrap">{thing.name}<span class="text-fg-muted">, {editor.nounOfEntity(thing)}</span></div>
	<ThingSummary {editor} entity={thing} />
{/snippet}

{#snippet removeButton(field: DetailField)}
	<Tooltip.Root>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-xs" aria-label={`Remove the ${field.label} field`} onclick={() => removeAsked(field)}>
					<XIcon />
				</Button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content>Remove field</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

{#snippet control(field: DetailField)}
	{#if field.type === 'entity'}
		{@const choices = entity ? choicesFor(field, editor.entities, entity.id) : []}
		{@const value = editing && field.id in editing.chosen ? editing.chosen[field.id] : savedValue(field)}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} id={inputId(field)} variant="field" class="w-full justify-between">
						<span class={value ? 'text-fg truncate' : 'truncate'}>{value ? valueText(value, editor.entities) : NO_CHOICE}</span>
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="max-h-72 w-(--bits-dropdown-menu-anchor-width) overflow-y-auto">
				<DropdownMenu.RadioGroup
					value={value && 'entity' in value ? value.entity : ''}
					onValueChange={(id) => {
						const chosen: NamedEntity | undefined = editor.entity(id);
						if (editing) editing.chosen[field.id] = chosen ? { entity: chosen.id, name: chosen.name } : undefined;
					}}
				>
					<DropdownMenu.RadioItem value="" closeOnSelect>{NO_CHOICE}</DropdownMenu.RadioItem>
					{#each choices as choice (choice.id)}
						<DropdownMenu.RadioItem value={choice.id} closeOnSelect>{choice.name}</DropdownMenu.RadioItem>
					{/each}
				</DropdownMenu.RadioGroup>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		{@const isWrong = wrong.includes(field)}
		<Input
			id={inputId(field)}
			value={editing?.typed[field.id] ?? wordsOf(savedValue(field))}
			maxlength={MAX_FIELD_TEXT_LENGTH}
			inputmode={field.type === 'number' ? 'decimal' : undefined}
			aria-invalid={isWrong ? true : undefined}
			aria-describedby={isWrong ? `${inputId(field)}-error` : undefined}
			oninput={(event) => {
				if (editing) editing.typed[field.id] = event.currentTarget.value;
			}}
			onkeydown={(event) => {
				if (event.key === 'Enter') save();
			}}
		/>
		{#if isWrong}
			<p id="{inputId(field)}-error" role="alert" class="text-danger-text text-xs">{NOT_A_NUMBER}</p>
		{/if}
	{/if}
{/snippet}

{#if entity && kind}
	<div class={DETAILS_DOCK}>
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<section bind:this={panel} aria-label={`Details of ${entity.name}`} class="{PANEL} w-full" {onkeydown}>
			<!-- The title on its own ground, set as the name is on the map: its face, its color, its capitals. -->
			<div class="{PANEL_HEADER} gap-4 py-4 pl-6" style:background-color={ground}>
				<div class="flex min-w-0 flex-col gap-0.5" style:color={ink}>
					<span class="text-xs">{capitalized(noun)}</span>
					<h2
						class={[look ? FACE_TYPE[look.face] : 'font-medium', look?.capitals && 'uppercase', 'truncate text-3xl leading-tight']}
						style:font-family={`'${PAGE_FAMILY[editor.typeface]}', var(--font-family-site)`}
						style:letter-spacing={look ? `${look.trackingEm}em` : undefined}
					>
						{entity.name}
					</h2>
				</div>
				<div class="flex shrink-0 items-center gap-2">
					<Button variant="ghost" size="sm" onclick={() => showOnMap(entity.id)}><LocateIcon />Show on map</Button>
					{#if editing}
						<Button variant="ghost" size="sm" onclick={stopEditing}>Cancel</Button>
						<Tooltip.Root disabled={!saveBlocked}>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button {...props} size="sm" class={UNAVAILABLE} aria-disabled={saveBlocked ? true : undefined} onclick={save}>Save</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>{saveBlocked}</Tooltip.Content>
						</Tooltip.Root>
					{:else if editor.canEdit}
						<Button bind:ref={editButton} variant="outline" size="sm" onclick={startEditing}><PencilIcon />Edit</Button>
					{/if}
					<Button variant="ghost" size="icon" aria-label="Close Details" onclick={() => leaveTo(undefined)}>
						<XIcon />
					</Button>
				</div>
			</div>
			<!--
				Two columns where the panel has room for both, by its own width, not the window's: the
				description at most as wide as it reads well (about 75 characters a line), the facts taking
				the rest, so the margins either side match.
			-->
			<div class="@container min-h-0 flex-1 overflow-y-auto">
			<div class="grid content-start gap-10 p-6 @2xl:grid-cols-[minmax(0,42rem)_minmax(19rem,1fr)]">
				<section aria-labelledby="details-description" class="flex min-w-0 flex-col gap-3">
					<h3 id="details-description" class="text-fg-muted {EYEBROW}">Description</h3>
					{#if editing}
						<!-- Set as it reads, so that nothing moves between reading and editing. -->
						<div class="text-base leading-7">
						<MentionEditor
							{editor}
							entityId={entity.id}
							value={editing.description ?? entity.description ?? []}
							label={`Description of ${entity.name}`}
							onsave={save}
							oncancel={() => {}}
							onchange={(written) => {
								if (editing) editing.description = written;
							}}
						/>
						</div>
						<p class="text-fg-muted text-xs">Type @ to mention another name on the map. Write **bold**, *italic*, - for a list and ## for a heading.</p>
					{:else if entity.description}
						<div class="text-base leading-7 text-pretty" data-slot="details-description">
							<DescriptionText {editor} parts={entity.description} onmention={(id) => leaveTo(id)} preview={mentionPreview} />
						</div>
					{:else}
						<p class="text-fg-muted text-sm">No description yet.</p>
					{/if}
				</section>

				<!-- The facts on the card's sunken ground, as a sidebar beside the page's column. -->
				<aside aria-label="Facts" class="bg-surface-sunken flex flex-col gap-8 self-start rounded-lg p-4">
					<section aria-labelledby="details-fields" class="flex flex-col gap-3">
						<h3 id="details-fields" class="text-fg-muted {EYEBROW}">Details</h3>
						<!-- Where it lies, worked out from the map: never typed, so read alone. -->
						<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 text-sm">
							<dt class="text-fg-muted">Latitude</dt>
							<dd class="tabular-nums" data-field="latitude">{latitude}</dd>
						</dl>
						{#if editing}
							<div class="flex flex-col gap-4">
								{#each fields as field (field.id)}
									<div class="flex flex-col gap-1" data-field={field.id}>
										<div class="flex min-h-6 items-center justify-between gap-2">
											<label for={inputId(field)} class="text-sm">{field.label}</label>
											{#if customFieldOf(editor.customFields, field.id)}{@render removeButton(field)}{/if}
										</div>
										{@render control(field)}
									</div>
								{/each}
								<Tooltip.Root disabled={!fieldsFull}>
									<Tooltip.Trigger>
										{#snippet child({ props })}
											<Button
												{...props}
												variant="ghost"
												size="sm"
												class="self-start {UNAVAILABLE}"
												aria-disabled={fieldsFull ? true : undefined}
												onclick={() => {
													if (!fieldsFull) adding = true;
												}}><PlusIcon />Add field</Button
											>
										{/snippet}
									</Tooltip.Trigger>
									<Tooltip.Content>A world holds {MAX_CUSTOM_FIELDS} fields of its own at most.</Tooltip.Content>
								</Tooltip.Root>
							</div>
						{:else if filled.length > 0}
							<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
								{#each filled as field (field.id)}
									{@const value = savedValue(field)}
									<dt class="text-fg-muted">{field.label}</dt>
									<dd class="min-w-0 [overflow-wrap:anywhere]" data-field={field.id}>
										{#if value && 'entity' in value && editor.entity(value.entity)}
											<button type="button" class={INLINE_LINK} onclick={() => leaveTo(value.entity)}
												>{valueText(value, editor.entities)}</button
											>
										{:else if value && 'entity' in value}
											<span class="text-fg-muted">{value.name}<span class="sr-only">, no longer on the map</span></span>
										{:else if value}
											{valueText(value, editor.entities)}
										{/if}
									</dd>
								{/each}
							</dl>
						{/if}
					</section>

					{#each references as reference (reference.heading)}
						<section aria-label={reference.heading} class="flex flex-col gap-2">
							<h3 class="text-fg-muted {EYEBROW}">{reference.heading}</h3>
							<ul class="flex flex-col">
								{#each reference.entities as named (named.id)}
									<li>
										<button
											type="button"
											class="hover:bg-surface-hover focus-visible:ring-ring/50 -mx-2 w-full rounded-md px-2 py-1 text-left text-sm outline-none focus-visible:ring-3"
											onclick={() => leaveTo(named.id)}
										>
											{named.name}
										</button>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</aside>
			</div>
			</div>
		</section>
	</div>

	<AddFieldDialog
		bind:open={adding}
		{entity}
		{kind}
		{noun}
		taken={fields.map((field) => field.label)}
		onadd={(field) => {
			if (editor.addField(field) !== undefined) return true;
			notify.error(couldNot('add the field'));
			return false;
		}}
	/>

	<AlertDialog.Root
		open={removing !== undefined}
		onOpenChange={(open) => {
			if (!open) removing = undefined;
		}}
	>
		<AlertDialog.Content>
			<AlertDialog.Header>
				<AlertDialog.Title>Remove the {removing?.label} field?</AlertDialog.Title>
				<AlertDialog.Description>
					It is removed from {removing ? reachOf(removing) : ''}, with everything written in it.
				</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
				<Button
					variant="destructive"
					onclick={() => {
						if (removing) removeField(removing.id);
						removing = undefined;
					}}>Remove field</Button
				>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	</AlertDialog.Root>

	<AlertDialog.Root
		open={editor.detailsAsked !== undefined}
		onOpenChange={(open) => {
			if (!open) editor.keepDetails();
		}}
	>
		<AlertDialog.Content>
			<AlertDialog.Header>
				<AlertDialog.Title>Discard unsaved changes?</AlertDialog.Title>
				<AlertDialog.Description>The Details of {entity.name} have changes that are not saved.</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel>Keep editing</AlertDialog.Cancel>
				<Button
					variant="destructive"
					onclick={() => {
						editing = undefined;
						editor.discardDetails();
					}}>Discard</Button
				>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	</AlertDialog.Root>
{/if}
