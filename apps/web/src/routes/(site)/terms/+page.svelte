<!--
	The terms of service (PLAN D92, D98), fitted from the Basecamp open-source policies to what PLAN
	D86 to D101 decide, and kept to what they need to say.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle, SUPPORT_HREF } from '#lib/components/site/site.js';

	const UPDATED = '2026-12-25';
	const SECTIONS = [
		{ id: 'guest', label: 'Without an account' },
		{ id: 'account', label: 'Your account' },
		{ id: 'content', label: 'Your content' },
		{ id: 'use', label: 'Acceptable use' },
		{ id: 'plans', label: 'Plans and payment' },
		{ id: 'ending', label: 'Ending your account' },
		{ id: 'disclaimer', label: 'Disclaimer' },
		{ id: 'ownership', label: 'MapKiln’s property' },
		{ id: 'liability', label: 'Limitation of liability' },
		{ id: 'indemnity', label: 'Indemnity' },
		{ id: 'general', label: 'General' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/terms')}</title>
</svelte:head>

<PolicyPage title="Terms of Service" summary={PUBLIC_PAGE_WORDS['/terms'].summary} updated={UPDATED} sections={SECTIONS} adapted>
	{#snippet preamble()}
		<p>
			These terms are an agreement between you and MapKiln, a sole proprietorship in Wisconsin, United States. They cover
			the site at mapkiln.com, the editor and the gallery. By using MapKiln, with or without an account, you agree to them.
			The <a href="/privacy">privacy policy</a> describes how MapKiln handles personal data.
		</p>
	{/snippet}

	<PolicySection id="guest" title="Without an account">
		<p>
			You can use the editor without an account. Worlds made that way are stored only in your browser. MapKiln cannot
			recover them if the browser’s storage is cleared, so export a backup of anything you want to keep.
		</p>
	</PolicySection>

	<PolicySection id="account" title="Your account">
		<p>
			You must be at least 13, and old enough where you live to agree to these terms. An account is for one person and may
			not be created by automated means.
		</p>
		<p>
			You are responsible for keeping your sign-in methods secure and for what happens under your account, including what
			the editors you invite do in your worlds. You may not use a name, photo or profile to impersonate anyone.
		</p>
	</PolicySection>

	<PolicySection id="content" title="Your content">
		<p>
			You own what you create on MapKiln. You give MapKiln a worldwide, non-exclusive, royalty-free license to store, copy,
			process and display it, only as needed to run the service for you and the people you share it with. That license ends
			when the content is deleted, apart from copies in backups until they expire.
		</p>
		<p>
			A world is private until you invite someone to it, turn on its link or list it in the gallery. A listed world and your
			profile can be seen by anyone. You are responsible for what you share and must have the rights to it. What you may do
			with what you export is set out in the <a href="/license">license</a>.
		</p>
	</PolicySection>

	<PolicySection id="use" title="Acceptable use">
		<p>You may not use MapKiln to:</p>
		<ul>
			<li>break the law;</li>
			<li>
				infringe anyone’s copyright or other rights (the <a href="/copyright">copyright policy</a> says how claims are
				handled);
			</li>
			<li>
				harass or threaten anyone, or post hateful or sexually explicit content in the gallery or on a profile, including
				anything drawn on a map;
			</li>
			<li>send spam, trade or fake votes, or make false reports;</li>
			<li>
				get into an account or world that is not yours, test the service’s security without permission, or overload it with
				automated requests;
			</li>
			<li>copy the service or sell access to it.</li>
		</ul>
		<p>
			MapKiln does not review content before it is shared and is not responsible for what others share. It may make a world
			private, remove it from the gallery, or suspend or close an account that breaks these terms or the law.
		</p>
	</PolicySection>

	<PolicySection id="plans" title="Plans and payment">
		<p>
			The features and limits of each plan are listed on the <a href="/pricing">pricing page</a> and may change. Only a
			world’s owner pays.
		</p>
		<p>
			Supporter is a subscription sold by Stripe as merchant of record, and Stripe’s terms apply to the payment. It renews
			automatically each month or year until you cancel it in Manage billing, in
			<a href="/account">account settings</a>. A cancellation takes effect at the end of the period already paid for. A
			change in price applies only from a renewal after you have been told of it.
		</p>
		<p>
			A charge is refunded in full if you ask within 30 days of it, by writing to
			<a href={SUPPORT_HREF}>{SITE.support}</a>. A refund or a disputed charge ends Supporter. A code grants a plan for the
			period it states.
		</p>
		<p>
			When Supporter ends, your worlds remain and stay editable. The features only Supporter provides stop, and you cannot
			create worlds or invite editors beyond the free plan’s limits.
		</p>
	</PolicySection>

	<PolicySection id="ending" title="Ending your account">
		<p>
			You can delete your account in <a href="/account">account settings</a> at any time. This permanently deletes the
			worlds you own, for everyone in them, and cannot be undone, so export what you want to keep first.
		</p>
		<p>
			MapKiln may suspend or close an account that breaks these terms, such as one that repeatedly infringes copyright (as
			the <a href="/copyright">copyright policy</a> describes), lists worlds with hateful or sexually explicit content, or
			makes false reports of any kind. MapKiln may also stop offering the service.
		</p>
	</PolicySection>

	<PolicySection id="disclaimer" title="Disclaimer">
		<p>
			<strong>
				MapKiln is provided “as is” and “as available”, without warranties of any kind, express or implied, including
				warranties of merchantability, fitness for a particular purpose and non-infringement, and without any promise that
				it will be uninterrupted, error-free or free of data loss.
			</strong>
			Features may change or be removed. Keep your own backups of work that matters to you.
		</p>
	</PolicySection>

	<PolicySection id="ownership" title="MapKiln’s property">
		<p>
			The software, the site’s design, the map styles and symbols, and the MapKiln name and logo belong to MapKiln or its
			licensors. You may use the styles and symbols in maps you make on MapKiln as the <a href="/license">license</a> allows.
			The typefaces are used under their own open licenses.
		</p>
	</PolicySection>

	<PolicySection id="liability" title="Limitation of liability">
		<p>
			<strong>
				To the fullest extent the law allows, MapKiln is not liable for any indirect, incidental, special, consequential or
				punitive damages, or for lost profits, data or goodwill, arising from or relating to MapKiln or these terms, even if
				it was told such damages were possible. MapKiln’s total liability for any claim is limited to the greater of what
				you paid for MapKiln in the 12 months before the claim and US$50.
			</strong>
		</p>
		<p>Nothing in these terms limits a right that the law where you live does not allow to be limited.</p>
	</PolicySection>

	<PolicySection id="indemnity" title="Indemnity">
		<p>
			You will indemnify MapKiln against claims, losses and costs, including reasonable legal fees, that arise from your
			content or from your breach of these terms.
		</p>
	</PolicySection>

	<PolicySection id="general" title="General">
		<p>
			MapKiln may change these terms. Account holders are told of a material change before it takes effect, and using
			MapKiln afterwards means you accept the changed terms.
		</p>
		<p>
			These terms are governed by the laws of Wisconsin, United States, and disputes are heard in the courts there. If any
			part of them is unenforceable, the rest still applies. Not enforcing a part is not a waiver of it.
		</p>
		<p>Questions about these terms go to <a href={SUPPORT_HREF}>{SITE.support}</a>.</p>
	</PolicySection>
</PolicyPage>
