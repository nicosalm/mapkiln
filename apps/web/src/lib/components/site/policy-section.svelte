<!--
	One section of a policy: its heading, numbered where its page numbers its sections, where a jump
	from the contents stops, and its text, whose paragraphs, lists and links are set here so every
	policy sets them alike.
-->
<script lang="ts">
	import { getContext, type Snippet } from 'svelte';
	import { BELOW_BAR_SCROLL, BELOW_CONTENTS_SCROLL } from '../../styles/surfaces.js';
	import { SITE_HEADING, SITE_TEXT } from '../../styles/type.js';
	import { POLICY_SECTIONS, type PolicySections, sectionNumber } from './policy-sections.js';

	let { id, title, children }: { id: string; title: string; children: Snippet } = $props();

	const page = getContext<(() => PolicySections) | undefined>(POLICY_SECTIONS);
	const number = $derived(sectionNumber(page?.(), id));

	const LISTS =
		'[&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-6 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-6';
	const LINKS =
		'[&_a]:focus-visible:ring-focus-ring/50 [&_a]:rounded-sm [&_a]:underline [&_a]:decoration-1 [&_a]:underline-offset-4 [&_a]:outline-none [&_a]:focus-visible:ring-3';
	/** The site's face has no bold: what a paragraph leads with is set in its semibold. */
	const LEADS = '[&_strong]:font-semibold';
</script>

<section aria-labelledby={id} class="flex flex-col gap-3">
	<h2 {id} class="{SITE_HEADING} {BELOW_BAR_SCROLL} {BELOW_CONTENTS_SCROLL}">
		{#if number !== undefined}<span class="text-fg-muted mr-2 tabular-nums">{number}.</span>{" "}{/if}{title}
	</h2>
	<div class="{SITE_TEXT} {LISTS} {LINKS} {LEADS} flex flex-col gap-3">
		{@render children()}
	</div>
</section>
