<!--
	Where a name is typed, on the map at the thing it names (naming is pointing), over its label
	where the map sets one, so another name is typed where the name was read. Enter gives
	the name, Escape gives it up, and leaving the field gives what was typed. Where several
	unnamed things lie under the point clicked, it also says which of them the name is for.
	Ground painted for an area or for a new realm waits here for its name: it stays, with what
	was painted and what was typed so far, through further strokes, until a name is given or
	Escape gives it up. A settlement put on the map waits for its name likewise, beside its
	mark. A road needs no name: typing none takes its name off, and the road stays.
-->
<script lang="ts">
	import { MAX_NAME_LENGTH } from '@map/doc';
	import { tick, untrack } from 'svelte';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { FLOAT_CARD } from '#lib/styles/surfaces.js';
	import { NAME_BAR_GAP_PX, POINT_TAG_GAP_PX } from './config';
	import type { Editor } from './editor.svelte';
	import { capitalized, nounOf } from './names';
	import { centeredAcross, clearOf, worldToScreen } from './view';

	let {
		editor,
		takenPx = 0,
	}: {
		editor: Editor;
		/** How much of the canvas's right side a page's own cards take. */
		takenPx?: number;
	} = $props();

	let field = $state<HTMLFieldSetElement>();
	let input = $state<HTMLInputElement | null>(null);
	let text = $state('');
	let widthPx = $state(0);

	const naming = $derived(editor.naming);
	const renamed = $derived(naming && 'entityId' in naming ? editor.entity(naming.entityId) : undefined);
	const ground = $derived(naming && 'ground' in naming ? naming.ground : undefined);
	const point = $derived(naming && 'point' in naming ? naming.point : undefined);
	const piece = $derived(naming && 'piece' in naming ? naming.piece : undefined);
	const road = $derived(naming && 'route' in naming ? editor.routeListing(naming.route) : undefined);
	const candidates = $derived(naming && 'candidates' in naming ? naming.candidates : []);
	const chosen = $derived(naming && 'candidates' in naming ? naming.chosen : 0);
	const nouns = $derived(candidates.map(({ thing }) => nounOf(editor.content, thing)));
	const groundNoun = $derived(ground?.kind === 'polity' ? editor.polityNoun : editor.zoneNoun);
	const pointNoun = $derived(
		point ? nounOf(editor.content, { type: point.kind, classId: point.classId }) : '',
	);
	const noun = $derived(
		renamed
			? editor.nounOfEntity(renamed)
			: ground
				? groundNoun
				: point
					? pointNoun
					: piece
						? nounOf(editor.content, { type: 'piece', classId: piece.classId })
					: road
						? road.noun
						: (nouns[chosen] ?? ''),
	);
	const label = $derived(renamed ? `Name of this ${noun}` : `Name this ${noun}`);
	/** A name set on the map is typed over its label: the field stands where the name was read. */
	const over = $derived(editor.renamedLabel);
	const at = $derived(
		over
			? editor.labelMiddle(over)
			: editor.namingPage
				? worldToScreen(editor.namingPage, editor.view, editor.bounds, editor.viewport)
				: editor.namingAt && editor.screenOf(editor.namingAt),
	);
	/** How far to the side of that point the field starts: a mark's new name is typed beside the mark. */
	const beside = $derived(
		over || editor.namingBesideM === undefined
			? undefined
			: editor.namingBesideM * editor.pixelsPerMeter + POINT_TAG_GAP_PX,
	);
	/**
	 * Where the field starts. By the canvas's side it keeps wholly in view: a mark's new name is
	 * typed on the mark's other side, and any other as near its middle as there is room. What is out
	 * of view takes its field with it.
	 */
	const left = $derived.by(() => {
		if (!at) return 0;
		const clear = clearOf(editor.viewport);
		const inView = at.x >= 0 && at.x <= clear.widthPx;
		const room = { ...clear, widthPx: clear.widthPx - takenPx };
		if (beside === undefined) {
			return inView ? centeredAcross(at.x, widthPx, NAME_BAR_GAP_PX, room) : at.x - widthPx / 2;
		}
		const fits = at.x + beside + widthPx + NAME_BAR_GAP_PX <= room.widthPx;
		return fits || !inView ? at.x + beside : at.x - beside - widthPx;
	});
	/**
	 * What the typing is for: another thing, or another set of things found, starts it afresh.
	 * Ground that waits for its name is one thing to name, however many strokes join it: it is
	 * told by its first.
	 */
	const subject = $derived.by(() => {
		if (!naming) return undefined;
		if ('entityId' in naming) return naming.entityId;
		// A settlement that waits for its name is one thing to name, wherever it is put meanwhile.
		if ('point' in naming) return naming.point.entityId;
		if ('piece' in naming) return naming.piece.entityId;
		if ('route' in naming) return naming.route;
		return 'ground' in naming ? (naming.ground.strokes[0]?.id ?? '') : naming.candidates;
	});

	$effect(() => {
		if (subject === undefined) return;
		// The name it starts from is read once: the thing is another object after every edit to the
		// world, and must not take back what has been typed since.
		text = untrack(() => renamed?.name ?? '');
		void tick().then(() => {
			input?.focus();
			input?.select();
		});
	});

	$effect(() => {
		// A stroke that joins ground waiting for its name took the keyboard: it comes back here.
		// So does a click that puts a waiting settlement somewhere else.
		if (ground || point || piece) void tick().then(() => input?.focus());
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
		class={[
			'absolute z-20 flex min-w-0 -translate-y-1/2 flex-col gap-1',
			beside === undefined ? 'items-center' : 'items-start',
		]}
		style:left="{left}px"
		bind:offsetWidth={widthPx}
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
			class="shadow-float h-7 w-48 text-sm"
			onkeydown={onKeyDown}
		/>
		{#if nouns.length > 1}
			<div class="{FLOAT_CARD} p-0.5">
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
