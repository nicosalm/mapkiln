<!--
	The fields of a copyright notice or of an answer to one (PLAN D92), each under its label: a line
	or, for what runs longer, a few lines. Both forms set theirs with it, so they are filled alike.
-->
<script lang="ts" module>
	import type { FullAutoFill } from 'svelte/elements';

	export interface NoticeField {
		key: string;
		label: string;
		/** Runs to several lines: a description, a postal address. */
		long?: boolean;
		type?: 'email' | 'tel';
		optional?: boolean;
		autocomplete?: FullAutoFill;
		placeholder?: string;
	}
</script>

<script lang="ts">
	import { NOTICE_LINE_MAX_LENGTH, NOTICE_TEXT_MAX_LENGTH } from '../account/limits';
	import { Input } from '../components/ui/input/index.js';
	import { Textarea } from '../components/ui/textarea/index.js';

	let {
		fields,
		values = $bindable(),
		prefix,
		disabled = false,
	}: {
		fields: readonly NoticeField[];
		values: Record<string, string>;
		/** Sets each field's id apart from the other form's on the page. */
		prefix: string;
		disabled?: boolean;
	} = $props();
</script>

{#each fields as field (field.key)}
	{@const id = `${prefix}-${field.key}`}
	<div class="flex flex-col gap-2">
		<label for={id} class="font-medium">
			{field.label}{#if field.optional}{' '}<span class="text-fg-muted font-normal">(optional)</span>{/if}
		</label>
		{#if field.long}
			<Textarea
				{id}
				bind:value={values[field.key]}
				required={!field.optional}
				maxlength={NOTICE_TEXT_MAX_LENGTH}
				autocomplete={field.autocomplete}
				{disabled}
			/>
		{:else}
			<Input
				{id}
				type={field.type ?? 'text'}
				bind:value={values[field.key]}
				required={!field.optional}
				maxlength={NOTICE_LINE_MAX_LENGTH}
				autocomplete={field.autocomplete}
				placeholder={field.placeholder}
				{disabled}
			/>
		{/if}
	</div>
{/each}
