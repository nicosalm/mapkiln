<!--
	A named thing's Details (PLAN D139): a page of it over the middle of the canvas, as far from
	the canvas's left as the outline stands from its right. It reads first: the description as the
	page's column, with every thing it mentions a link to that thing's Details, and beside it what
	the pack asks of its kind (a settlement's population, a realm's capital), the world's own
	fields, and what points to it through a field (a settlement's constituents). Edit turns them
	into fields to type in, with the name and, for a place or a road, its type first. The title
	shows both as they are typed and chosen. Save writes everything as one undo step, and Cancel
	leaves it as it was.
	It is not modal: the map and the outline stay in reach, and another row's arrow shows that
	thing's Details here. Someone who only views the world reads, with nothing to change.
-->
<script lang="ts">
	import LocateIcon from '@lucide/svelte/icons/locate';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		type CustomField,
		type DescriptionPart,
		type FieldValue,
		MAX_CUSTOM_FIELDS,
		MAX_FIELD_TEXT_LENGTH,
		MAX_NAME_LENGTH,
		type NamedEntity,
	} from '@map/doc';
	import { type NamedType, type PieceTone, pieceDrawnAs } from '@map/engine';
	import type { DetailField } from '@map/packs';
	import type { FaceStyle } from '@map/text';
	import { tick } from 'svelte';
	import * as AlertDialog from '../components/ui/alert-dialog/index.js';
	import { Button } from '../components/ui/button/index.js';
	import * as DropdownMenu from '../components/ui/dropdown-menu/index.js';
	import { Input } from '../components/ui/input/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import UnavailableButton from '../components/unavailable-button.svelte';
	import { couldNot } from '../failures';
	import { notify } from '../notify';
	import { DETAILS_DOCK, INLINE_LINK, PANEL, PANEL_HEADER } from '../styles/surfaces.js';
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
		kindAs,
		latitudeText,
		numberText,
		readableGround,
		readNumber,
		referencesTo,
		titleLook,
		typeChoices,
		valueText,
	} from './details';
	import type { Editor } from './editor.svelte';
	import { givePage, PAGE_FAMILY } from './faces';
	import MentionEditor from './mention-editor.svelte';
	import { capitalized, type MapThing, NAME_GROUPS, nounOf } from './names';
	import { USUAL_LIGHT } from './piece-art';
	import PiecePicture from './piece-picture.svelte';
	import ThingLink from './thing-link.svelte';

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
	const NO_NAME = 'Enter a name.';
	const NAME_ID = 'details-name';
	const TYPE_ID = 'details-type';

	interface Editing {
		id: string;
		/** The name as typed, once it is typed in. */
		name?: string;
		/** The class chosen, once another is. */
		classId?: string;
		/** What a piece that belongs to no realm is made in, once another is chosen. */
		tone?: PieceTone;
		/** Each field's words as typed, by field id, for those typed in. */
		typed: Record<string, string>;
		/** Each field that names another thing as chosen, by field id, for those chosen. */
		chosen: Record<string, FieldValue | undefined>;
		description?: DescriptionPart[];
	}

	let editing = $state<Editing>();

	const entity = $derived(editor.outlineOpen ? editor.entity(editor.detailsId) : undefined);
	const savedKind = $derived(entity && editor.kindOf(entity));
	/** What it is, or what it has been chosen to become, so its title and its fields show that before it is saved. */
	const kind = $derived(
		savedKind && editing?.classId !== undefined ? kindAs(editor.content, savedKind, editing.classId) : savedKind,
	);
	const noun = $derived.by(() => {
		if (!entity || !kind) return '';
		return kind === savedKind ? editor.nounOfEntity(entity) : nounOf(editor.content, kind as MapThing);
	});
	const types = $derived(savedKind ? typeChoices(editor.content, savedKind) : []);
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

	const PIECE_PX = 176;
	const TONE_NAMES: Record<PieceTone, string> = { light: 'White', dark: 'Black' };
	const TONE_ID = 'details-tone';

	/** The piece as it is, or as its fields say it will be, for its picture. */
	const pieceShown = $derived.by(() => {
		const piece = editor.pieceRecords.find(({ id }) => id === entity?.id);
		if (!entity || !piece || kind?.classId === undefined) return undefined;
		const { belongsBy, classes } = editor.content.pieces;
		const chosen = editing && belongsBy in editing.chosen ? editing.chosen[belongsBy] : entity.fields?.[belongsBy];
		const realm = chosen && 'entity' in chosen ? editor.polities.find(({ id }) => id === chosen.entity) : undefined;
		const tone = editing?.tone ?? piece.tone ?? classes.find(({ id }) => id === kind.classId)?.tone ?? 'light';
		const drawn = pieceDrawnAs(
			{ classId: kind.classId, tone, ...(realm ? { color: realm.color } : {}) },
			{ classes, style: editor.sceneStyle, look: editor.pieceLook, metersPerMm: METERS_PER_MM },
		);
		return drawn && { drawn, realm, tone };
	});

	let adding = $state(false);
	let removing = $state<CustomField>();
	let shownId: string | undefined;

	const savedValue = (field: DetailField): FieldValue | undefined => entity?.fields?.[field.id];
	const inputId = (field: DetailField) => `details-${field.id}`;
	const wordsOf = (value: FieldValue | undefined) =>
		!value ? '' : 'number' in value ? numberText(value.number) : 'text' in value ? value.text : '';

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
		const number = readNumber(trimmed);
		return number === undefined ? 'wrong' : { number };
	}

	const wrong = $derived(
		fields.filter((field) => {
			const typed = editing?.typed[field.id];
			return typed !== undefined && typedValue(field, typed) === 'wrong';
		}),
	);
	/** The name as it would be saved, while it is being typed. */
	const typedName = $derived(editing?.name?.trim());
	const nameless = $derived(typedName === '');
	const changed = $derived(
		editing !== undefined &&
			((typedName !== undefined && typedName !== entity?.name) ||
				(editing.classId !== undefined && editing.classId !== savedKind?.classId) ||
				editing.tone !== undefined ||
				editing.description !== undefined ||
				Object.keys(editing.chosen).length > 0 ||
				Object.entries(editing.typed).some(([id, words]) => words.trim() !== wordsOf(entity?.fields?.[id]))),
	);

	function save(): void {
		if (!entity || !editing || wrong.length > 0 || nameless) return;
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
		const { classId, tone, description } = editing;
		if (!editor.saveDetails(entity.id, { name: typedName, classId, tone, fields: values, description })) {
			notify.error(couldNot('save the Details'));
			return;
		}
		void stopEditing();
	}

	/** Why Add field cannot be pressed: the world holds as many fields of its own as it may. */
	const addBlocked = $derived(
		editor.customFields.length >= MAX_CUSTOM_FIELDS ? `A world holds ${MAX_CUSTOM_FIELDS} fields of its own at most.` : undefined,
	);
	/** Why Save cannot be pressed yet: there is no name, or a number field holds words. */
	const saveBlocked = $derived(nameless ? NO_NAME : wrong[0] && `Enter a number in ${wrong[0].label}.`);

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

	function removeAsked(field: CustomField): void {
		// A field of this thing's alone goes at once; one asked of many asks first.
		if ('entity' in field.scope) removeField(field.id);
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
	const reachOf = ({ scope }: CustomField) => {
		if ('entity' in scope) return '';
		const typeNoun = NAME_GROUPS[scope.type as NamedType]?.noun ?? scope.type;
		return scope.classId === undefined ? `every ${typeNoun}` : `every ${noun}`;
	};

	function onkeydown(event: KeyboardEvent): void {
		const target = event.target as HTMLElement;
		if (event.key !== 'Escape' || target.isContentEditable || target instanceof HTMLInputElement) return;
		event.stopPropagation();
		if (editing && !changed) void stopEditing();
		else leaveTo(undefined);
	}
</script>

{#snippet mentionLink(thing: NamedEntity)}<ThingLink {editor} {thing} onfollow={leaveTo} class={INLINE_LINK} />{/snippet}

{#snippet removeButton(field: CustomField)}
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

<!-- The name and the type of what the Details are of, first among the fields. -->
{#snippet identity(named: NamedEntity)}
	<div class="flex flex-col gap-1">
		<label for={NAME_ID} class="flex min-h-6 items-center text-sm">Name</label>
		<Input
			id={NAME_ID}
			value={editing?.name ?? named.name}
			maxlength={MAX_NAME_LENGTH}
			autocomplete="off"
			spellcheck={false}
			aria-invalid={nameless ? true : undefined}
			aria-describedby={nameless ? `${NAME_ID}-error` : undefined}
			oninput={(event) => {
				if (editing) editing.name = event.currentTarget.value;
			}}
			onkeydown={(event) => {
				if (event.key === 'Enter') save();
			}}
		/>
		{#if nameless}
			<p id="{NAME_ID}-error" role="alert" class="text-danger-text text-xs">{NO_NAME}</p>
		{/if}
	</div>
	{#if types.length > 0}
		<div class="flex flex-col gap-1">
			<label for={TYPE_ID} class="flex min-h-6 items-center text-sm">Type</label>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} id={TYPE_ID} variant="field" class="w-full justify-between">
							<span class="text-fg truncate">{types.find(({ classId }) => classId === kind?.classId)?.label}</span>
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start" class="w-(--bits-dropdown-menu-anchor-width)">
					<DropdownMenu.RadioGroup
						value={kind?.classId}
						onValueChange={(classId) => {
							if (editing) editing.classId = classId;
						}}
					>
						{#each types as each (each.classId)}
							<DropdownMenu.RadioItem value={each.classId} closeOnSelect>{each.label}</DropdownMenu.RadioItem>
						{/each}
					</DropdownMenu.RadioGroup>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	{/if}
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
		<section bind:this={panel} aria-label={`Details of ${entity.name}`} class="{PANEL} @container/details w-full" {onkeydown}>
			<!--
				The title on its own ground, set as the name is on the map: its face, its color, its capitals.
				In a narrow panel the name moves to its own row below the buttons.
			-->
			<div class="{PANEL_HEADER} flex-wrap gap-x-4 gap-y-2 py-4 pl-6 @xl/details:flex-nowrap" style:background-color={ground}>
				<div class="order-last flex min-w-0 basis-full flex-col gap-0.5 @xl/details:order-none @xl/details:basis-auto" style:color={ink}>
					<span class="text-xs">{capitalized(noun)}</span>
					<h2
						class={[look ? FACE_TYPE[look.face] : 'font-medium', look?.capitals && 'uppercase', 'truncate text-3xl leading-tight']}
						style:font-family={`'${PAGE_FAMILY[editor.typeface]}', var(--font-family-site)`}
						style:letter-spacing={look ? `${look.trackingEm}em` : undefined}
					>
						{typedName || entity.name}
					</h2>
				</div>
				<div class="ml-auto flex shrink-0 items-center gap-2">
					<Button variant="ghost" size="sm" onclick={() => showOnMap(entity.id)}><LocateIcon />Show on map</Button>
					{#if editing}
						<Button variant="ghost" size="sm" onclick={stopEditing}>Cancel</Button>
						<UnavailableButton size="sm" unavailable={saveBlocked} onclick={save}>Save</UnavailableButton>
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
							onchange={(written) => {
								if (editing) editing.description = written;
							}}
						/>
						</div>
						<p class="text-fg-muted text-xs">Type @ to mention another name on the map. Write **bold**, *italic*, - for a list and ## for a heading.</p>
					{:else if entity.description}
						<div class="text-base leading-7 text-pretty" data-slot="details-description">
							<DescriptionText {editor} parts={entity.description} link={mentionLink} />
						</div>
					{:else}
						<p class="text-fg-muted text-sm">No description yet.</p>
					{/if}
				</section>

				<!-- The facts on the card's sunken ground, as a sidebar beside the page's column. -->
				<div class="flex min-w-0 flex-col gap-4 self-start">
				{#if pieceShown}
					<div class="flex justify-center overflow-hidden rounded-lg" style:background-color={ground} data-slot="details-piece">
						<PiecePicture piece={pieceShown.drawn} style={editor.sceneStyle} light={editor.scene?.terrain.light ?? USUAL_LIGHT} sidePx={PIECE_PX} label={capitalized(noun)} />
					</div>
				{/if}
				<aside aria-label="Facts" class="bg-surface-sunken flex flex-col gap-8 rounded-lg p-4">
					<section aria-labelledby="details-fields" class="flex flex-col gap-3">
						<h3 id="details-fields" class="text-fg-muted {EYEBROW}">Details</h3>
						<!-- Where it lies, worked out from the map: never typed, so read alone. -->
						<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 text-sm">
							<dt class="text-fg-muted">Latitude</dt>
							<dd class="tabular-nums" data-field="latitude">{latitude}</dd>
						</dl>
						{#if editing}
							<div class="flex flex-col gap-4">
								{@render identity(entity)}
								{#each fields as field (field.id)}
									{@const custom = customFieldOf(editor.customFields, field.id)}
									<div class="flex flex-col gap-1" data-field={field.id}>
										<div class="flex min-h-6 items-center justify-between gap-2">
											<label for={inputId(field)} class="text-sm">{field.label}</label>
											{#if custom}{@render removeButton(custom)}{/if}
										</div>
										{@render control(field)}
									</div>
								{/each}
								{#if pieceShown && !pieceShown.realm}
									<div class="flex flex-col gap-1" data-field="tone">
										<label for={TONE_ID} class="flex min-h-6 items-center text-sm">Color</label>
										<DropdownMenu.Root>
											<DropdownMenu.Trigger>
												{#snippet child({ props })}
													<Button {...props} id={TONE_ID} variant="field" class="w-full justify-between">
														<span class="text-fg truncate">{TONE_NAMES[pieceShown.tone]}</span>
													</Button>
												{/snippet}
											</DropdownMenu.Trigger>
											<DropdownMenu.Content align="start" class="w-(--bits-dropdown-menu-anchor-width)">
												<DropdownMenu.RadioGroup
													value={pieceShown.tone}
													onValueChange={(tone) => {
														if (editing && (tone === 'light' || tone === 'dark')) editing.tone = tone;
													}}
												>
													{#each Object.entries(TONE_NAMES) as [tone, label] (tone)}
														<DropdownMenu.RadioItem value={tone} closeOnSelect>{label}</DropdownMenu.RadioItem>
													{/each}
												</DropdownMenu.RadioGroup>
											</DropdownMenu.Content>
										</DropdownMenu.Root>
									</div>
								{/if}
								<UnavailableButton variant="ghost" size="sm" class="self-start" unavailable={addBlocked} onclick={() => (adding = true)}><PlusIcon />Add field</UnavailableButton>
							</div>
						{:else if filled.length > 0}
							<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
								{#each filled as field (field.id)}
									{@const value = savedValue(field)}
									{@const named = value && 'entity' in value ? editor.entity(value.entity) : undefined}
									<dt class="text-fg-muted">{field.label}</dt>
									<dd class="min-w-0 [overflow-wrap:anywhere]" data-field={field.id}>
										{#if named}
											<ThingLink {editor} thing={named} onfollow={leaveTo} class={INLINE_LINK} />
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
										<ThingLink
											{editor}
											thing={named}
											onfollow={leaveTo}
											class="hover:bg-surface-hover focus-visible:ring-ring/50 -mx-2 w-full rounded-md px-2 py-1 text-left text-sm outline-none focus-visible:ring-3"
										/>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</aside>
				</div>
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
