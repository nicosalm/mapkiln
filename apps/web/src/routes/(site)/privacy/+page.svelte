<!--
	The privacy policy (PLAN D92, D98), fitted from the Basecamp open-source policies to what MapKiln
	stores (DATA_MODEL) and to PLAN D37, D54 and D93, and kept to what it needs to say. Deleted data is
	gone within 30 days because Cloudflare can bring a room back for that long; Supabase's backups go
	back seven.
-->
<script lang="ts">
	import { SITE } from '@map/shared';
	import { TIER_ENTITLEMENTS, TRASH_DAYS } from '#lib/account/limits.js';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle, SUPPORT_HREF } from '#lib/components/site/site.js';

	const UPDATED = '2026-12-30';
	const SECTIONS = [
		{ id: 'collects', label: 'What MapKiln collects' },
		{ id: 'uses', label: 'How it is used' },
		{ id: 'browser', label: 'Cookies and storage' },
		{ id: 'others', label: 'Who receives it' },
		{ id: 'rights', label: 'Your rights' },
		{ id: 'keeping', label: 'Retention' },
		{ id: 'security', label: 'Security' },
		{ id: 'where', label: 'Where it is stored' },
		{ id: 'children', label: 'Children' },
		{ id: 'changes', label: 'Changes and contact' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/privacy')}</title>
</svelte:head>

<PolicyPage title="Privacy policy" summary={PUBLIC_PAGE_WORDS['/privacy'].summary} updated={UPDATED} sections={SECTIONS} adapted>
	{#snippet preamble()}
		<p>
			MapKiln, as named in the <a href="/terms">Terms of service</a>, is
			responsible for the personal data described here. It does not sell personal data or share it for advertising.
		</p>
	{/snippet}

	<PolicySection id="collects" title="What MapKiln collects">
		<p>
			Without an account, your worlds stay in your browser and are not sent to MapKiln. With an account, MapKiln collects:
		</p>
		<ul>
			<li>
				your email address, display name and username, the photo, bio and website you add to your profile, how you sign in,
				and when the account was created and last used (if you sign in with Google, Discord or GitHub, MapKiln receives the name
				that provider holds for you);
			</li>
			<li>
				your worlds: their content, settings, versions and preview images, who is in each and in what role, and the email
				addresses invitations are sent to;
			</li>
			<li>the worlds you list in the gallery, the votes you give, and the flags and reports you send, with any note;</li>
			<li>your plan and Stripe’s references to your subscription (Stripe holds your card and billing details);</li>
			<li>
				the messages and feedback you send to support, and copyright complaints, with the contact details in them (those sent
				from the site also name your browser, the kind of page you were on and, if you are signed in, your username).
			</li>
		</ul>
		<p>
			MapKiln’s servers also see your IP address, which is used to prevent abuse such as repeated sign-in attempts. When
			you sign up, or write to support without signing in, Cloudflare Turnstile reads signals from your browser to check for bots.
		</p>
		<p>
			When something fails, MapKiln sends a report of the error to its own server. The report says what failed and where in
			the code, the kind of page you were on, and your browser and operating system. It does not include your worlds, your
			name, your email address or the page’s address.
		</p>
	</PolicySection>

	<PolicySection id="uses" title="How it is used">
		<p>
			MapKiln uses this data to provide the service you ask for, to keep it secure, prevent abuse and fix errors, to meet
			its legal obligations, such as handling copyright complaints, and to email you about your account, your worlds and your
			plan. The legal bases are, respectively, the contract with you, MapKiln’s legitimate interest in a secure service that
			works, and legal obligation.
		</p>
	</PolicySection>

	<PolicySection id="browser" title="Cookies and storage">
		<p>
			MapKiln sets only the cookies needed to keep you signed in. Your browser also stores your worlds, so they open quickly
			and work offline, and a few preferences such as your theme. Signing out removes these copies from that browser, except
			for worlds with unsaved changes.
		</p>
		<p>
			Visits to the site’s pages, but not the editor, are counted with Rybbit, run on MapKiln’s own server without cookies.
			It records the page, the referring site, the browser and device type, and the country.
		</p>
	</PolicySection>

	<PolicySection id="others" title="Who receives it">
		<p>
			People in a world see each other’s name and photo, and where each is working. A listed world shows its owner’s name
			and photo to anyone, and so does a profile, with what it shows.
		</p>
		<p>These service providers process data on MapKiln’s behalf:</p>
		<ul>
			<li>Cloudflare, for hosting, storage, email and the check for bots;</li>
			<li>Supabase, for the database and signing in;</li>
			<li>Stripe, for payments;</li>
			<li>Google, Discord or GitHub, if you sign in with one of them.</li>
		</ul>
		<p>
			MapKiln may also disclose data when the law requires it, to protect its rights or its users, or as part of a sale or
			merger of the service.
		</p>
	</PolicySection>

	<PolicySection id="rights" title="Your rights">
		<p>
			Depending on where you live, you may have the right to access, correct, export or delete your data, to restrict or
			object to its use, and to complain to your data protection authority. You can export, change or delete your data in
			<a href="/account">account settings</a>, or write to <a href={SUPPORT_HREF}>{SITE.support}</a>.
		</p>
	</PolicySection>

	<PolicySection id="keeping" title="Retention">
		<p>
			Your account and worlds are kept while the account exists. A world in the trash is deleted after {TRASH_DAYS} days,
			and deleting your account deletes your worlds and profile. On the free plan, versions of a world are deleted after
			{TIER_ENTITLEMENTS.free.historyDays} days, except the newest. Deleted data leaves backups within
			30 days. Error reports are deleted after 90 days. Records of staff actions, copyright complaints and payments are kept
			as long as needed for legal purposes.
		</p>
	</PolicySection>

	<PolicySection id="security" title="Security">
		<p>
			MapKiln encrypts data in transit and limits who can read it, but no system is perfectly secure.
		</p>
	</PolicySection>

	<PolicySection id="where" title="Where it is stored">
		<p>
			Accounts, error reports and visit counts are stored in the United States. Cloudflare stores each world close to where
			it was first opened, and its versions and preview images in North America. If you live elsewhere, your data is
			transferred to these places with the safeguards the law requires.
		</p>
	</PolicySection>

	<PolicySection id="children" title="Children">
		<p>
			Accounts are for people 13 and over, or older where the law requires. MapKiln deletes an account it learns belongs to
			someone younger.
		</p>
	</PolicySection>

	<PolicySection id="changes" title="Changes and contact">
		<p>
			MapKiln may update this policy. Account holders are told of a material change. Questions about your data go to
			<a href={SUPPORT_HREF}>{SITE.support}</a>.
		</p>
	</PolicySection>
</PolicyPage>
