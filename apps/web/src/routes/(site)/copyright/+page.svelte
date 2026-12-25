<!--
	The copyright policy (PLAN D92, D98): where to write about a world that copies someone's work, what
	MapKiln does about it, and what its owner can do if that was a mistake.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle, SUPPORT_HREF } from '#lib/components/site/site.js';

	const UPDATED = '2026-12-25';
	const SECTIONS = [
		{ id: 'report', label: 'Reporting a world' },
		{ id: 'takedown', label: 'What MapKiln does' },
		{ id: 'mistake', label: 'If your world was taken down' },
		{ id: 'repeat', label: 'Repeated infringement' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/copyright')}</title>
</svelte:head>

<PolicyPage title="Copyright" summary={PUBLIC_PAGE_WORDS['/copyright'].summary} updated={UPDATED} sections={SECTIONS}>
	{#snippet preamble()}
		<p>MapKiln takes down worlds that copy someone else’s work without permission.</p>
	{/snippet}

	<PolicySection id="report" title="Reporting a world">
		<p>
			If a world on MapKiln copies your work without your permission, write to <a href={SUPPORT_HREF}>{SITE.support}</a>.
			Include:
		</p>
		<ul>
			<li>a link to the world, and what in it copies your work;</li>
			<li>what the original work is, with a link if there is one;</li>
			<li>your name, and how to reach you;</li>
			<li>
				a statement that you believe in good faith that the use is not authorized by the copyright’s owner, its agent or the
				law;
			</li>
			<li>
				a statement, under penalty of perjury, that what you wrote is accurate and that you own the copyright or may act for
				its owner;
			</li>
			<li>your signature, for which your typed name is enough.</li>
		</ul>
	</PolicySection>

	<PolicySection id="takedown" title="What MapKiln does">
		<p>If your report is complete, MapKiln makes the world private and tells its owner why.</p>
	</PolicySection>

	<PolicySection id="mistake" title="If your world was taken down">
		<p>
			If you think it was a mistake, write to <a href={SUPPORT_HREF}>{SITE.support}</a> and explain why. MapKiln will look at
			it again, and lift the takedown if it was wrong.
		</p>
	</PolicySection>

	<PolicySection id="repeat" title="Repeated infringement">
		<p>MapKiln may close the account of someone who repeatedly shares worlds that copy other people’s work.</p>
	</PolicySection>
</PolicyPage>
