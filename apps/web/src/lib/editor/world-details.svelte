<!--
	The world's own Details (PLAN D164), opened by its name in the bar: the page its things have (D139), for
	the whole of it. Its title is set as its sheet sets it, on its open sea. Below stand its description, which
	may mention any of its things, and its realms by their flags, each leading to its own Details. Beside them
	are the facts the map gives of it. Edit turns the name, the subtitle and the description into fields.
	Someone who only views the world reads the same page.
-->
<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import XIcon from '@lucide/svelte/icons/x';
	import { type DescriptionPart, MAX_SUBTITLE_LENGTH, type NamedEntity } from '@map/doc';
	import type { NamedType } from '@map/engine';
	import { tick } from 'svelte';
	import { WORLD_NAME_MAX_LENGTH } from '../account/limits';
	import { Button } from '../components/ui/button/index.js';
	import { Input } from '../components/ui/input/index.js';
	import UnavailableButton from '../components/unavailable-button.svelte';
	import { couldNot } from '../failures';
	import { notify } from '../notify';
	import { INLINE_LINK, PANEL_GROUP } from '../styles/surfaces.js';
	import { EYEBROW, FIELD_HINT, FIELD_LABEL } from '../styles/type.js';
	import { shownScheme } from '../theme/scheme';
	import DescriptionText from './description-text.svelte';
	import {
		DESCRIPTION_HINT,
		DESCRIPTION_TOO_LONG,
		descriptionFits,
		FACE_TYPE,
		FACTS,
		latitudeText,
		realmTitle,
		summaryFacts,
	} from './details';
	import DetailsFrame from './details-frame.svelte';
	import DiscardPrompt from './discard-prompt.svelte';
	import { type Editor, WORLD_DETAILS, type WorldField } from './editor.svelte';
	import { givePage, PAGE_FAMILY } from './faces';
	import FlagPicture from './flag-picture.svelte';
	import { PLAIN_FLAG } from './flags';
	import MentionEditor from './mention-editor.svelte';
	import { groupLabel } from './names';
	import { formatArea, formatDistance } from './scale';
	import { byText } from './text-order';
	import ThingLink from './thing-link.svelte';
	import WorldPicture from './world-picture.svelte';

	let {
		editor,
		by,
		listedAs,
		onrename,
	}: {
		editor: Editor;
		/** Whose world it is, for a visitor from the gallery. */
		by?: string;
		/** What the gallery says of it, for a visitor: read here where the world says nothing itself. */
		listedAs?: string;
		onrename: (name: string) => void;
	} = $props();

	const ID = 'world-details';
	const NO_NAME = 'Enter a name.';
	const SUBTITLE_HINT = 'Appears under the world’s name on the map, if turned on in Style settings.';

	let editing = $state<{ name: string; subtitle: string; description?: DescriptionPart[] }>();
	let panel = $state<HTMLElement>();
	let editButton = $state<HTMLElement | null>(null);

	const open = $derived(editor.worldDetailsOpen);
	const typedName = $derived(editing?.name.trim());
	const nameless = $derived(typedName === '');
	const description = $derived(editor.description ?? (listedAs ? [{ text: listedAs }] : undefined));
	const changed = $derived(
		editing !== undefined &&
			(typedName !== editor.name || editing.subtitle.trim() !== editor.subtitle || editing.description !== undefined),
	);

	const sheet = $derived(editor.sceneStyle.sheet);
	/** Its open sea by day. By night that is as dark as the page itself, so the title stands on the shallows. */
	const colors = $derived.by(() => {
		const { palette, terrain } = editor.sceneStyle;
		const scheme = shownScheme();
		return realmTitle(palette[scheme][scheme === 'dark' ? terrain.water.shallow : terrain.water.deep]);
	});
	$effect(() => {
		givePage(editor.typeface);
	});

	/** Its realms by name, each with its flag, or a plain one in its color, and the first fact its Details give. */
	const realms = $derived(
		editor.polities
			.flatMap(({ id, color }) => {
				const realm = editor.entity(id);
				if (!realm || editor.isUnplaced(realm)) return [];
				const [fact] = summaryFacts(editor.content, editor.customFields, realm, editor.kindOf(realm), editor.entities);
				return [{ id, name: realm.name, look: editor.flagOf(id) ?? { color, flag: PLAIN_FLAG }, fact }];
			})
			.toSorted((a, b) => byText(a.name, b.name)),
	);

	const measured = $derived.by(() => {
		const { minX, minY, maxX, maxY } = editor.bounds;
		const [width, height] = [maxX - minX, maxY - minY].map((side) => formatDistance(side, editor.units));
		const { north, south } = editor.latitudes;
		return [
			{ label: 'Size', value: `${width} by ${height}` },
			{ label: 'Land area', value: formatArea(editor.landM2, editor.units) },
			{ label: 'Latitude', value: `${latitudeText(north)} to ${latitudeText(south)}` },
		];
	});

	/** The kinds whose largest is told, and what each is called. */
	const LARGEST: readonly { type: NamedType; called: (noun: string) => string }[] = [
		{ type: 'landmass', called: () => 'Largest landmass' },
		{ type: 'polity', called: (noun) => `Largest ${noun}` },
		{ type: 'water-body', called: (noun) => `Largest ${noun}` },
		{ type: 'watercourse', called: (noun) => `Longest ${noun}` },
	];
	const largest = $derived(
		LARGEST.flatMap(({ type, called }) => {
			const entity = editor.entities.find((each) => each.type === type && editor.places.get(each.id)?.largest);
			return entity ? [{ label: called(editor.nounOfEntity(entity)), entity, size: sizeOf(entity) }] : [];
		}),
	);

	function sizeOf({ id }: NamedEntity): string {
		const { areaM2 = 0, lengthM } = editor.places.get(id) ?? {};
		return lengthM === undefined ? formatArea(areaM2, editor.units) : formatDistance(lengthM, editor.units);
	}

	const fieldId = (field: WorldField) => `${ID}-${field}`;

	/** Turns the page into fields, the keyboard on the one asked for. */
	async function startEditing(at: WorldField = 'description'): Promise<void> {
		if (!editor.canEdit) return;
		editing = { name: editor.name, subtitle: editor.subtitle };
		await tick();
		if (at === 'description') {
			panel?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
			return;
		}
		const field = document.getElementById(fieldId(at)) as HTMLInputElement | null;
		field?.focus();
		field?.select();
	}

	/** Whether the page was opened for its name or its subtitle alone, and so shuts once that is done. */
	let forOneField = false;

	async function stopEditing(): Promise<void> {
		editing = undefined;
		await tick();
		if (forOneField) editor.closeDetails();
		else editButton?.focus();
	}

	function save(): void {
		if (!editing || nameless) return;
		const { subtitle, description: written } = editing;
		if (written && !descriptionFits(written)) {
			notify.warning(DESCRIPTION_TOO_LONG);
			return;
		}
		if (!editor.saveWorldDetails({ subtitle, ...(written ? { description: written } : {}) })) {
			notify.error(couldNot('save the Details'));
			return;
		}
		if (typedName && typedName !== editor.name) onrename(typedName);
		void stopEditing();
	}

	// Opened to be written in, the page starts in editing. Shut, or where the world can no longer be edited, it reads again.
	$effect(() => {
		if (!open || !editor.canEdit) {
			editing = undefined;
			forOneField = false;
			return;
		}
		if (editor.detailsEditAsked !== WORLD_DETAILS) return;
		editor.detailsEditAsked = undefined;
		forOneField = editor.worldFieldAsked !== 'description';
		void startEditing(editor.worldFieldAsked);
	});

	$effect(() => {
		if (open) editor.detailsEdited = editing !== undefined;
	});

	$effect(() => {
		if (open) editor.detailsUnsaved = changed;
	});

	const follow = (id: string) => editor.openDetails(id);

	function backOut(): void {
		if (editing && !changed) void stopEditing();
		else editor.closeDetails();
	}

	function onFieldKeyDown(event: KeyboardEvent): void {
		if (event.key === 'Enter') save();
	}
</script>

{#snippet mentionLink(thing: NamedEntity)}<ThingLink {editor} {thing} onfollow={follow} class={INLINE_LINK} />{/snippet}

{#snippet title()}
	<!-- Set as the sheet round the map sets it: in capitals, spaced out, in the world's own typeface. -->
	<h2
		class="{FACE_TYPE[sheet.title.face]} line-clamp-2 text-3xl leading-tight text-balance uppercase"
		style:font-family={`'${PAGE_FAMILY[editor.typeface]}', var(--font-family-site)`}
		style:letter-spacing="{sheet.title.trackingEm}em"
	>
		{typedName || editor.name}
	</h2>
	{#if editing ? editing.subtitle : editor.subtitle}
		<p
			class="{FACE_TYPE[sheet.subtitle.face]} truncate text-lg"
			style:font-family={`'${PAGE_FAMILY[editor.typeface]}', var(--font-family-site)`}
		>
			{editing ? editing.subtitle : editor.subtitle}
		</p>
	{/if}
{/snippet}

{#snippet actions()}
	{#if editing}
		<Button variant="outline" onclick={stopEditing}>Cancel</Button>
		<UnavailableButton unavailable={nameless ? NO_NAME : undefined} onclick={save}>Save</UnavailableButton>
	{:else}
		<Button bind:ref={editButton} variant="outline" onclick={() => startEditing()}><PencilIcon />Edit</Button>
	{/if}
{/snippet}

{#snippet icons()}
	<Button variant="ghost" size="icon" aria-label="Close Details" onclick={() => editor.closeDetails()}><XIcon /></Button>
{/snippet}

{#snippet main()}
	<!-- Someone who cannot write a description is not told that there is none, unless there is nothing else here. -->
	{#if editing || description || editor.canEdit || realms.length === 0}
		<section aria-labelledby={fieldId('description')} class="flex min-w-0 flex-col gap-3">
			<h3 id={fieldId('description')} class="text-fg-muted {EYEBROW}">Description</h3>
			{#if editing}
				<div class="text-base leading-7">
					<MentionEditor
						{editor}
						entityId={WORLD_DETAILS}
						value={editing.description ?? editor.description ?? []}
						label={`Description of ${editor.name}`}
						onsave={save}
						onchange={(written) => {
							if (editing) editing.description = written;
						}}
					/>
				</div>
				<p class={FIELD_HINT}>{DESCRIPTION_HINT}</p>
			{:else if description}
				<div class="text-base leading-7" data-slot="details-description">
					<DescriptionText {editor} parts={description} link={mentionLink} />
				</div>
			{:else if editor.canEdit}
				<button type="button" class="{INLINE_LINK} self-start text-sm" onclick={() => startEditing()}>Add a description</button>
			{:else}
				<p class="text-fg-muted text-sm">No description yet.</p>
			{/if}
		</section>
	{/if}
	{#if realms.length > 0}
		<section aria-labelledby="{ID}-realms" class="flex min-w-0 flex-col gap-3">
			<h3 id="{ID}-realms" class="text-fg-muted {EYEBROW}">{groupLabel('polity', editor.content)}</h3>
			<ul class="-mx-2 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-1">
				{#each realms as realm (realm.id)}
					<li>
						<button
							type="button"
							class="hover:bg-surface-hover focus-visible:ring-ring/50 flex size-full flex-col items-start gap-2 rounded-lg p-2 text-left text-sm outline-none focus-visible:ring-3"
							onclick={() => follow(realm.id)}
						>
							<FlagPicture
								look={realm.look}
								style={editor.sceneStyle}
								class="border-border-strong box-content rounded-xs border"
							/>
							<span class="flex w-full min-w-0 flex-col">
								<span class="text-primary truncate font-medium">{realm.name}</span>
								{#if realm.fact}<span class="text-fg-muted truncate text-xs">{realm.fact.label}: {realm.fact.value}</span>{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

{#snippet names()}
	{#if editing}
		<div class="bg-surface-sunken flex flex-col gap-4 rounded-lg p-4">
			<div class="flex flex-col gap-1">
				<label for={fieldId('name')} class={FIELD_LABEL}>Name</label>
				<Input
					id={fieldId('name')}
					bind:value={editing.name}
					maxlength={WORLD_NAME_MAX_LENGTH}
					autocomplete="off"
					spellcheck={false}
					aria-invalid={nameless ? true : undefined}
					aria-describedby={nameless ? `${ID}-error` : undefined}
					onkeydown={onFieldKeyDown}
				/>
				{#if nameless}<p id="{ID}-error" role="alert" class="text-danger-text text-xs">{NO_NAME}</p>{/if}
			</div>
			<div class="flex flex-col gap-1">
				<label for={fieldId('subtitle')} class={FIELD_LABEL}>Subtitle</label>
				<Input
					id={fieldId('subtitle')}
					bind:value={editing.subtitle}
					maxlength={MAX_SUBTITLE_LENGTH}
					autocomplete="off"
					aria-describedby="{ID}-subtitle-hint"
					onkeydown={onFieldKeyDown}
				/>
				<p id="{ID}-subtitle-hint" class={FIELD_HINT}>{SUBTITLE_HINT}</p>
			</div>
		</div>
	{/if}
{/snippet}

{#snippet side()}
	{#if !editing && editor.landM2 > 0}
		<WorldPicture {editor} label={`Map of ${editor.name}`} />
	{/if}
	<aside aria-labelledby="{ID}-facts" class="bg-surface-sunken rounded-lg p-4 {PANEL_GROUP}">
		<h3 id="{ID}-facts" class="text-fg-muted {EYEBROW}">Facts</h3>
		<dl class={FACTS}>
			{#if by}
				<dt class="text-fg-muted">By</dt>
				<dd class="min-w-0 truncate">{by}</dd>
			{/if}
			{#each measured as { label, value } (label)}
				<dt class="text-fg-muted">{label}</dt>
				<dd class="tabular-nums">{value}</dd>
			{/each}
			{#each largest as { label, entity, size } (entity.id)}
				<dt class="text-fg-muted">{label}</dt>
				<dd class="min-w-0">
					<ThingLink {editor} thing={entity} onfollow={follow} class="{INLINE_LINK} max-w-full truncate" />
					<div class="text-fg-muted text-xs tabular-nums">{size}</div>
				</dd>
			{/each}
		</dl>
	</aside>
{/snippet}

{#if open}
	<DetailsFrame
		bind:ref={panel}
		label={`Details of ${editor.name}`}
		kind="World"
		ground={colors.ground}
		ink={colors.ink}
		ring={colors.ink}
		{title}
		actions={editor.canEdit ? actions : undefined}
		{icons}
		first={editing ? names : undefined}
		{main}
		{side}
		onescape={backOut}
	/>
	<DiscardPrompt
		{editor}
		name={editor.name}
		ondiscard={() => {
			editing = undefined;
		}}
	/>
{/if}
