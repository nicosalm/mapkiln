<!--
	The license (PLAN D87, D90, D92, D98): what may be done with what is exported, for oneself and
	in work that is sold, in plain words. A draft from the plan; the red notes mark what only Nico
	can decide, and the whole waits for his read and for one from someone with a legal background.
-->
<script lang="ts">
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';

	const UPDATED = '2026-12-09';
	const SECTIONS = [
		{ id: 'yours', label: 'What is yours' },
		{ id: 'personal', label: 'Personal use' },
		{ id: 'commercial', label: 'Commercial use' },
		{ id: 'lasting', label: 'How long it lasts' },
		{ id: 'whose', label: 'Whose plan counts' },
		{ id: 'limits', label: 'What it leaves out' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/license')}</title>
</svelte:head>

<PolicyPage title="License" updated={UPDATED} sections={SECTIONS}>
	{#snippet intro()}
		<p>{PUBLIC_PAGE_WORDS['/license'].summary}</p>
		<p>It covers everything you export: images, SVG files and prints.</p>
		<TodoNote>
			Draft, written from PLAN D87 and D90. It waits for Nico’s read and for one from someone with a legal background
			(D92).
		</TodoNote>
	{/snippet}

	<PolicySection id="yours" title="What is yours">
		<p>
			Your map is yours: the land you drew, its names, its borders and everything else you put in it. MapKiln claims no
			right in it and asks for no credit.
		</p>
		<p>
			What MapKiln lends to an export is its look: the styles, symbols and typefaces the map is drawn in. This license says
			what you may do with an export that carries them.
		</p>
	</PolicySection>

	<PolicySection id="personal" title="Personal use">
		<p>
			On the Free and Regular plans, and without an account, you may use what you export for yourself and share it wherever
			no one pays for it: at your own table, in a campaign you run, on a blog, a wiki, a forum or social media.
		</p>
		<p>
			Personal use does not cover selling the export or a work that includes it, or using it to advertise a business.
			<TodoNote inline>Nico: where a paid stream, a Patreon or a commission falls</TodoNote>
		</p>
	</PolicySection>

	<PolicySection id="commercial" title="Commercial use">
		<p>
			With the Ultimate plan or the founder lifetime, you may use what you export in work you sell or are paid for: a
			published book or game, a map made for a client, a product with the map on it. MapKiln asks for no royalty and no
			credit, and sets no limit on copies.
		</p>
	</PolicySection>

	<PolicySection id="lasting" title="How long it lasts">
		<p>
			An export made while you hold Ultimate or the founder lifetime stays licensed for commercial use for good, after the
			plan has ended too. If the purchase is refunded, the commercial license it gave ends with it.
		</p>
	</PolicySection>

	<PolicySection id="whose" title="Whose plan counts">
		<p>
			A world is exported as its owner’s plan allows, by whoever in the world makes the export. The license an export
			carries is the one the owner’s plan gave on the day it was made.
			<TodoNote inline>Nico: confirm that an editor’s export from an Ultimate owner’s world is licensed commercially</TodoNote>
		</p>
		<p>
			Exporting a world you were shown by its link or in the gallery gives you no right to its map. That is its owner’s to
			give.
		</p>
	</PolicySection>

	<PolicySection id="limits" title="What it leaves out">
		<p>
			The styles, symbols and typefaces may not be taken out of a map and sold, shared or used on their own, as a set of
			icons or a font for instance. MapKiln’s name and logo are not part of this license.
		</p>
	</PolicySection>
</PolicyPage>
