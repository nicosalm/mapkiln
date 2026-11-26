<!--
	Where a name is typed, on the map at the thing it names (naming is pointing). Enter gives
	the name, Escape gives it up, and leaving the field gives what was typed. Where several
	unnamed things lie under the point clicked, it also says which of them the name is for.
	Ground painted for an area or for a new realm waits here for its name: it stays, with what
	was painted and what was typed so far, through further strokes, until a name is given or
	Escape gives it up.
-->
<script lang="ts">
	import { MAX_NAME_LENGTH } from '@map/doc';
	import { tick } from 'svelte';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import type { Editor } from './editor.svelte';
	import { capitalized, nounOf } from './names';

	let { editor }: { editor: Editor } = $props();

	let field = $state<HTMLFieldSetElement>();
	let input = $state<HTMLInputElement | null>(null);
	let text = $state('');

	const naming = $derived(editor.naming);
	const renamed = $derived(naming && 'entityId' in naming ? editor.entity(naming.entityId) : undefined);
	const ground = $derived(naming && 'ground' in naming ? naming.ground : undefined);
	const candidates = $derived(naming && 'candidates' in naming ? naming.candidates : []);
	const chosen = $derived(naming && 'candidates' in naming ? naming.chosen : 0);
	const nouns = $derived(candidates.map(({ thing }) => nounOf(editor.content, thing)));
	const groundNoun = $derived(ground?.kind === 'polity' ? editor.polityNoun : editor.zoneNoun);
	const noun = $derived(
		renamed ? editor.nounOfEntity(renamed) : ground ? groundNoun : (nouns[chosen] ?? ''),
	);
	const label = $derived(renamed ? `Name of this ${noun}` : `Name this ${noun}`);
	const at = $derived(editor.namingAt && editor.screenOf(editor.namingAt));
	/**
	 * What the typing is for: another thing, or another set of things found, starts it afresh.
	 * Ground that waits for its name is one thing to name, however many strokes join it: it is
	 * told by its first.
	 */
	const subject = $derived.by(() => {
		if (!naming) return undefined;
		if ('entityId' in naming) return naming.entityId;
		return 'ground' in naming ? (naming.ground.strokes[0]?.id ?? '') : naming.candidates;
	});

	$effect(() => {
		if (subject === undefined) return;
		text = renamed?.name ?? '';
		void tick().then(() => {
			input?.focus();
			input?.select();
		});
	});

	$effect(() => {
		// A stroke that joins ground waiting for its name took the keyboard: it comes back here.
		if (ground) void tick().then(() => input?.focus());
	});

	function onKeyDown(event: KeyboardEvent): void {
		if (event.key !== 'Enter' && event.key !== 'Escape') return;
		const map = field?.closest<HTMLElement>('[role="application"]');
		if (event.key === 'Enter') editor.commitName(text);
		else editor.cancelNaming();
		// The keyboard goes back to the map the name was typed on, unless a name is still awaited.
		if (!editor.naming) map?.focus();
	}

	function onFocusOut(event: FocusEvent): void {
		const next = event.relatedTarget;
		if (!(next instanceof Node) || !field?.contains(next)) editor.commitName(text);
	}

	function choose(value: string): void {
		if (value !== '') editor.chooseCandidate(Number(value));
		input?.focus();
	}
</script>

{#if naming && at}
	<fieldset
		bind:this={field}
		data-name-field
		class="absolute z-20 flex min-w-0 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
		style:left="{at.x}px"
		style:top="{at.y}px"
		onfocusout={onFocusOut}
	>
		<legend class="sr-only">{label}</legend>
		<Input
			bind:ref={input}
			bind:value={text}
			maxlength={MAX_NAME_LENGTH}
			autocomplete="off"
			spellcheck={false}
			aria-label={label}
			placeholder={renamed ? undefined : label}
			class="bg-surface-raised dark:bg-surface-raised h-7 w-48 text-sm shadow-md"
			onkeydown={onKeyDown}
		/>
		{#if nouns.length > 1}
			<div class="bg-surface-raised rounded-lg border p-0.5 shadow-md">
				<!-- One of them is always the one named: pressing it again leaves it so. -->
				<ToggleGroup.Root
					type="single"
					size="sm"
					bind:value={() => String(chosen), choose}
					aria-label="What to name"
				>
					{#each nouns as candidate, index (index)}
						<ToggleGroup.Item value={String(index)} class="h-6 px-2! text-xs">
							{capitalized(candidate)}
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>
		{/if}
	</fieldset>
{/if}
