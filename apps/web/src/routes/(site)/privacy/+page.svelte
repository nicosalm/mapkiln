<!--
	The privacy policy (PLAN D92, D98): a draft fitted from the Basecamp open-source policies to
	what MapKiln stores (DATA_MODEL) and to PLAN D37, D54, D92 and D93. The red notes mark what only
	Nico can say, and the whole waits for his read and for one from someone with a legal background.
-->
<script lang="ts">
	import { TRASH_DAYS } from '#lib/account/limits.js';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';

	const UPDATED = '2026-12-19';
	const SECTIONS = [
		{ id: 'stores', label: 'What MapKiln stores' },
		{ id: 'browser', label: 'In your browser' },
		{ id: 'visits', label: 'Counting visits' },
		{ id: 'others', label: 'Who else sees it' },
		{ id: 'rights', label: 'Your rights' },
		{ id: 'security', label: 'How it is kept safe' },
		{ id: 'keeping', label: 'Keeping and deleting' },
		{ id: 'where', label: 'Where it is kept' },
		{ id: 'children', label: 'Children' },
		{ id: 'changes', label: 'Changes and questions' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/privacy')}</title>
</svelte:head>

<PolicyPage title="Privacy policy" updated={UPDATED} sections={SECTIONS} adapted>
	{#snippet intro()}
		<p>{PUBLIC_PAGE_WORDS['/privacy'].summary}</p>
		<p>MapKiln does not sell your data and carries no advertising.</p>
		<TodoNote>
			Draft, fitted from a template to what MapKiln stores. It waits for Nico’s read and for one from someone with a legal
			background (D92).
		</TodoNote>
	{/snippet}

	<PolicySection id="stores" title="What MapKiln stores, and why">
		<p>
			<strong>Without an account.</strong> Nothing you draw reaches MapKiln’s servers. Your worlds are kept in your browser,
			on your computer. Visits to the pages of this site are counted, as described under Counting visits.
		</p>
		<p>
			<strong>Your account.</strong> Your email address, the display name you choose, the ways of signing in you have set
			up, and when the account was made and last used. If you sign in with Google or GitHub, MapKiln also receives the name
			that provider holds for you, as your first display name; it does not take your photo there. If you upload a photo,
			MapKiln keeps it, at the size an avatar shows, until you replace or remove it, or delete your account. MapKiln uses
			these to sign you in, to show who you are to the people you share worlds with, and to send the emails listed below.
		</p>
		<p>
			<strong>Your worlds.</strong> What you draw and name in each world, its settings and description, the versions its
			history keeps, and the pictures drawn from it for its card. MapKiln also keeps who is in each world and in what role,
			and the invites you send. An invite sent by email holds the address it went to until it is taken or cancelled.
		</p>
		<p>
			<strong>The gallery.</strong> Which of your worlds are listed, the votes you give, and the flags you raise, with the
			note you add to a flag.
		</p>
		<p>
			<strong>Payments.</strong> Stripe takes your payment and keeps your card and billing details. MapKiln never sees your
			card. It keeps what you bought, when, and Stripe’s reference for the purchase, so that a refund can find it. A code
			you redeem is kept against your account.
		</p>
		<p>
			<strong>Email.</strong> MapKiln writes to you only when something happened to you: a code to sign in, an invite
			someone sent you, a takedown of a world you own and the reason for it, a plan about to end or renew, and notice if
			MapKiln were ever to close. Receipts come from Stripe. Nothing else is sent unless you ask for it.
		</p>
		<p>
			<strong>What you write to MapKiln.</strong> An email asking for help, a copyright notice or an answer to one is kept,
			with the address it came from, so that there is a record to go back to.
		</p>
		<p>
			<strong>The address you connect from.</strong> MapKiln’s servers see your network address, as every site’s do. It is
			used to hold back repeated attempts, such as guesses at a code, and is not kept with your account.
			<TodoNote inline>Nico: how long Cloudflare’s request logs are kept, once observability is set up</TodoNote>
		</p>
		<p>
			<strong>The check for bots.</strong> When you sign up, Cloudflare Turnstile checks that a person is there. It reads
			signals from your browser to do so and tells MapKiln only whether the check passed.
		</p>
	</PolicySection>

	<PolicySection id="browser" title="In your browser">
		<p>
			MapKiln sets only the cookies it needs to keep you signed in. It sets none for advertising or for following you
			between sites, which is why it shows no cookie banner.
		</p>
		<p>
			Your browser’s own storage holds your worlds, so that they open at once and keep working offline, along with the
			theme you chose, which way of signing in you used last (never your email address), and your name and photo as the bar
			last showed them.
		</p>
		<p>
			Copies of the worlds you opened stay in that browser after you sign out, until you clear the site’s data in the
			browser’s settings. On a computer you share, do that.
		</p>
	</PolicySection>

	<PolicySection id="visits" title="Counting visits">
		<p>
			Visits to the pages of this site are counted by Rybbit, an open-source program that runs on a server of MapKiln’s own.
			It sets no cookie and keeps nothing in your browser. It records the page, the site that led to it, the kind of browser
			and device, and the country, and it does not record who you are.
			<TodoNote inline>Nico: check this against the Rybbit server’s settings, and say how long it keeps a visit</TodoNote>
		</p>
		<p>
			Nothing is counted in the editor, on the page where you sign in, or on a page whose address carries a code.
		</p>
	</PolicySection>

	<PolicySection id="others" title="Who else sees your data">
		<p>
			<strong>The people you share with.</strong> The people in a world see each other’s display name, photo and mark, and
			where each is working while they are in it. Someone who opens a world by its link or from the gallery is shown none of
			the people in it. A listed world shows its owner’s display name, and the photo they show, to everyone.
			Your profile shows everyone your display name, username and photo, the bio and website you add, your karma,
			the month you joined, a Supporter label while you hold Supporter, your badges and the worlds you list.
		</p>
		<p>
			<strong>The companies MapKiln runs on.</strong> Each handles your data only to do its part:
		</p>
		<ul>
			<li>Cloudflare serves the site and the editor, stores worlds with their versions and pictures, sends MapKiln’s email and runs the check for bots.</li>
			<li>Supabase holds the database of accounts, of who is in which world and of the gallery, and signs you in.</li>
			<li>Stripe takes payments, as the merchant of record.</li>
			<li>Google or GitHub, if you sign in with one of them, learns that you signed in to MapKiln.</li>
		</ul>
		<p>
			<strong>MapKiln’s staff.</strong> Staff can open what a world holds only to read it, and only with a reason that is
			written down first: to help with a request you made, to review a flag or a copyright notice, or because the law
			requires it. Everything staff do to an account or a world is recorded.
		</p>
		<p>
			<strong>The law.</strong> MapKiln gives your data to an authority only when a valid legal order requires it, and tells
			you first unless it is forbidden to.
		</p>
		<p>
			<strong>A sale.</strong> If MapKiln is ever sold or merged, you are told before your data comes under a different
			policy.
		</p>
	</PolicySection>

	<PolicySection id="rights" title="Your rights">
		<p>These are the same wherever you live.</p>
		<ul>
			<li>
				<strong>To see and take your data.</strong> Export everything, in account settings, gives you each world you own as
				a file and your account’s records.
			</li>
			<li>
				<strong>To correct it.</strong> Your display name, your photo, your email address and your ways of signing in are
				changed in account settings.
			</li>
			<li>
				<strong>To delete it.</strong> Deleting your account, in account settings, deletes the worlds you own and takes you
				out of the worlds others shared with you.
			</li>
			<li>
				<strong>To object or complain.</strong> Write to <TodoNote inline>Nico: the support address (D93)</TodoNote>. You may
				also complain to the data protection authority where you live.
			</li>
		</ul>
		<p>MapKiln makes no decision about you by automated means alone, and treats you no differently for using these rights.</p>
	</PolicySection>

	<PolicySection id="security" title="How it is kept safe">
		<p>
			Everything travels between your browser and MapKiln encrypted. MapKiln stores no passwords: you sign in through a
			provider, with a passkey or with a code sent to your email address, and can add a second factor. The database lets
			each person read only the worlds they are in, and MapKiln’s staff must sign in with a second factor.
		</p>
	</PolicySection>

	<PolicySection id="keeping" title="Keeping and deleting">
		<ul>
			<li>Your account and your worlds are kept for as long as the account exists.</li>
			<li>A world moved to the trash is kept for {TRASH_DAYS} days, so that you can bring it back, and then deleted.</li>
			<li>
				Versions older than your plan shows are hidden and not deleted, so that they come back if you move to a plan that
				shows them.
			</li>
			<li>
				Deleting your account deletes your worlds and your account’s records. The votes you gave go with them, and a flag
				you raised stays without your name on it.
			</li>
			<li>
				What is deleted is gone from MapKiln’s backups
				<TodoNote inline>Nico: within how many days, once backups are set up</TodoNote>.
			</li>
			<li>
				The record of what MapKiln’s staff did, and copyright notices with their answers, are kept as records. They hold
				none of what your worlds contain.
			</li>
		</ul>
	</PolicySection>

	<PolicySection id="where" title="Where it is kept">
		<p>
			<TodoNote inline>
				Nico: the country of the Supabase project and of the Rybbit server, and how Cloudflare places a world’s storage
			</TodoNote>
			If you live somewhere else, your data is sent to and kept in that country.
		</p>
	</PolicySection>

	<PolicySection id="children" title="Children">
		<p>
			Accounts are for people 13 and over. MapKiln does not knowingly keep an account for anyone younger, and deletes one
			when it learns of it. Someone younger can use the editor without an account, which stores nothing about them on
			MapKiln’s servers.
		</p>
	</PolicySection>

	<PolicySection id="changes" title="Changes and questions">
		<p>
			MapKiln may change this policy to keep it true to what it does and to the law. When a change matters, the date at the
			top of this page changes and people with an account are told.
		</p>
		<p>Questions about your data go to <TodoNote inline>Nico: the support address (D93)</TodoNote>.</p>
	</PolicySection>
</PolicyPage>
