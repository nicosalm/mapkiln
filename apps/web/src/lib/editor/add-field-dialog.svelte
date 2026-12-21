<!--
	Adding a field of the world's own from a thing's Details (PLAN D139): what it is called, whether
	it holds words or a number, and what it is asked of: that thing alone, every thing of its class
	(every forest), or every thing of its type (every settlement).
-->
<script lang="ts">
	import { type CustomField, type CustomFieldType, MAX_FIELD_LABEL_LENGTH, type NamedEntity } from '@map/doc';
	import { untrack } from 'svelte';
	import { Button } from '../components/ui/button/index.js';
	import * as Dialog from '../components/ui/dialog/index.js';
	import { Input } from '../components/ui/input/index.js';
	import * as ToggleGroup from '../components/ui/toggle-group/index.js';
	import * as Tooltip from '../components/ui/tooltip/index.js';
	import { RADIO, UNAVAILABLE } from '../styles/surfaces.js';
	import { type Kind, scopeChoices } from './details';

	let {
		open = $bindable(false),
		entity,
		kind,
		noun,
		taken,
		onadd,
	}: {
		open?: boolean;
		entity: NamedEntity;
		kind: Kind;
		/** What the thing is called: its class's noun ("town", "forest"). */
		noun: string;
		/** The labels of the fields the thing has already. */
		taken: readonly string[];
		/** Adds the field; says whether it was added. */
		onadd: (field: Omit<CustomField, 'id'>) => boolean;
	} = $props();

	const TYPES: readonly { id: CustomFieldType; label: string }[] = [
		{ id: 'text', label: 'Text' },
		{ id: 'number', label: 'Number' },
	];

	const choices = $derived(scopeChoices(entity, kind, noun));
	let label = $state('');
	let type = $state<CustomFieldType>('text');
	let reach = $state(0);

	// Each opening starts afresh; a change to the world while it is open leaves what is typed.
	$effect(() => {
		if (!open) return;
		untrack(() => {
			label = '';
			type = 'text';
			// Asked of every thing of its kind by default: a field is most often wanted across a kind.
			reach = Math.min(1, choices.length - 1);
		});
	});

	const sameLabel = (a: string, b: string) => a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;
	/** Why the field cannot be added as it stands, where it cannot. */
	const blocked = $derived(
		!label.trim()
			? 'Enter a label.'
			: taken.some((existing) => sameLabel(existing, label))
				? `${entity.name} has a field called ${label.trim()} already.`
				: undefined,
	);

	function add(event: SubmitEvent): void {
		event.preventDefault();
		const scope = choices[reach]?.scope;
		if (blocked || !scope) return;
		if (onadd({ label: label.trim(), type, scope })) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-sm">
		<form onsubmit={add} class="flex flex-col gap-4">
			<Dialog.Header>
				<Dialog.Title>Add field</Dialog.Title>
			</Dialog.Header>
			<div class="flex flex-col gap-1.5">
				<label for="new-field-label" class="text-sm font-medium">Label</label>
				<Input
					id="new-field-label"
					bind:value={label}
					maxlength={MAX_FIELD_LABEL_LENGTH}
					aria-invalid={label.trim() && blocked ? true : undefined}
					aria-describedby={label.trim() && blocked ? 'new-field-label-error' : undefined}
				/>
				{#if label.trim() && blocked}
					<p id="new-field-label-error" class="text-danger-text text-xs">{blocked}</p>
				{/if}
			</div>
			<div class="flex flex-col gap-1.5">
				<span id="new-field-type" class="text-sm font-medium">Type</span>
				<ToggleGroup.Root
					type="single"
					variant="outline"
					value={type}
					onValueChange={(value) => {
						const chosen = TYPES.find((option) => option.id === value);
						if (chosen) type = chosen.id;
					}}
					aria-labelledby="new-field-type"
					class="self-start"
				>
					{#each TYPES as option (option.id)}
						<ToggleGroup.Item value={option.id}>{option.label}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>
			<fieldset class="flex flex-col gap-2">
				<legend class="mb-1.5 text-sm font-medium">Add to</legend>
				{#each choices as choice, i (choice.label)}
					<div class="flex items-center gap-3">
						<input id="new-field-reach-{i}" type="radio" name="new-field-reach" value={i} bind:group={reach} class={RADIO} />
						<label for="new-field-reach-{i}" class="cursor-pointer text-sm">{choice.label}</label>
					</div>
				{/each}
			</fieldset>
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => (open = false)}>Cancel</Button>
				<Tooltip.Root disabled={!blocked}>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<Button {...props} type="submit" class={UNAVAILABLE} aria-disabled={blocked ? true : undefined}>Add field</Button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content>{blocked}</Tooltip.Content>
				</Tooltip.Root>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
