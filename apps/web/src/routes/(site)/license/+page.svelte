<!--
	The license (PLAN D87, D90, D92, D98): what may be done with what is exported, for oneself and in
	work that is sold, kept to what it needs to say.
-->
<script lang="ts">
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';

	const UPDATED = '2026-12-19';
	const SECTIONS = [
		{ id: 'yours', label: 'What is yours' },
		{ id: 'personal', label: 'Personal use' },
		{ id: 'commercial', label: 'Commercial use' },
		{ id: 'whose', label: 'Whose plan counts' },
		{ id: 'limits', label: 'What it does not cover' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/license')}</title>
</svelte:head>

<PolicyPage title="License" updated={UPDATED} sections={SECTIONS}>
	{#snippet intro()}
		<p>{PUBLIC_PAGE_WORDS['/license'].summary}</p>
		<p>It covers everything you export from MapKiln, as images, SVG files or prints.</p>
	{/snippet}

	<PolicySection id="yours" title="What is yours">
		<p>
			The content of your map is yours: what you drew, named and wrote. MapKiln claims no right in it. An export also
			carries MapKiln’s map styles and symbols, and MapKiln grants you a worldwide, non-exclusive license to use them in your
			exports as this page describes. The typefaces are used under their own open licenses.
		</p>
	</PolicySection>

	<PolicySection id="personal" title="Personal use">
		<p>
			On the free plan, and without an account, you may use your exports for non-commercial purposes, and share them where
			no one pays for them. Commercial use means selling an export or anything that includes it, using it in work you are
			paid for, or using it to promote a business.
		</p>
	</PolicySection>

	<PolicySection id="commercial" title="Commercial use">
		<p>
			With Supporter, you may also use your exports commercially, without royalties or credit, and the people you make
			work for may use it the same way. An export made while you hold Supporter keeps its commercial license after
			Supporter ends, unless the charge for that period is refunded.
		</p>
	</PolicySection>

	<PolicySection id="whose" title="Whose plan counts">
		<p>
			An export carries the license of the world owner’s plan on the day it is made, whoever in the world makes it.
			Exporting a world you were shown by its link or in the gallery gives you no right to its content, which is its owner’s
			to give.
		</p>
	</PolicySection>

	<PolicySection id="limits" title="What it does not cover">
		<p>
			The styles and symbols may not be taken out of a map and sold, shared or used on their own. MapKiln’s name and logo
			are not licensed.
		</p>
	</PolicySection>
</PolicyPage>
