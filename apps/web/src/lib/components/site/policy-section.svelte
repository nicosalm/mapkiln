<!--
	One section of a policy: its heading, where a jump from the list of sections stops, and its
	text, whose paragraphs, lists and links are set here so every policy sets them alike.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BELOW_BAR_SCROLL } from '../../styles/surfaces.js';
	import { SITE_HEADING, SITE_TEXT } from '../../styles/type.js';

	let { id, title, children }: { id: string; title: string; children: Snippet } = $props();

	const LISTS =
		'[&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-3 [&_ol]:pl-6 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-6';
	const LINKS =
		'[&_a]:focus-visible:ring-focus-ring/50 [&_a]:rounded-sm [&_a]:underline [&_a]:decoration-1 [&_a]:underline-offset-4 [&_a]:outline-none [&_a]:focus-visible:ring-3';
	/** The site's face has no bold: what a paragraph leads with is set in its semibold. */
	const LEADS = '[&_strong]:font-semibold';
</script>

<section aria-labelledby={id} class="flex flex-col gap-5">
	<h2 {id} class="{SITE_HEADING} {BELOW_BAR_SCROLL}">{title}</h2>
	<div class="{SITE_TEXT} {LISTS} {LINKS} {LEADS} flex flex-col gap-4">
		{@render children()}
	</div>
</section>
