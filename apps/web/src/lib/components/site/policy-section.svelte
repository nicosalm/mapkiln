<!--
	One section of a policy: its heading, numbered where its page numbers its sections, where a jump
	from the contents stops, and its text, whose paragraphs, lists and links are set here so every
	policy sets them alike.
-->
<script lang="ts">
	import { getContext, type Snippet } from 'svelte';
	import { BELOW_BAR_SCROLL, BELOW_CONTENTS_SCROLL } from '../../styles/surfaces.js';
	import { SITE_HEADING } from '../../styles/type.js';
	import { POLICY_SECTIONS, POLICY_TEXT, type PolicySections, sectionNumber } from './policy-sections.js';

	let { id, title, children }: { id: string; title: string; children: Snippet } = $props();

	const page = getContext<(() => PolicySections) | undefined>(POLICY_SECTIONS);
	const number = $derived(sectionNumber(page?.(), id));

</script>

<section aria-labelledby={id} class="flex flex-col gap-3">
	<h2 {id} class="{SITE_HEADING} {BELOW_BAR_SCROLL} {BELOW_CONTENTS_SCROLL}">
		{#if number !== undefined}<span class="text-fg-muted mr-2 tabular-nums">{number}.</span>{" "}{/if}{title}
	</h2>
	<div class="{POLICY_TEXT} flex flex-col gap-3">
		{@render children()}
	</div>
</section>
