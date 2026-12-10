<!--
	The terms of service (PLAN D92, D98): a draft fitted from the Basecamp open-source policies to
	what PLAN D86 to D101 decide. The red notes mark what only Nico can say, and the whole waits for
	his read and for one from someone with a legal background.
-->
<script lang="ts">
	import { TRASH_DAYS } from '#lib/account/limits.js';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';

	const UPDATED = '2026-12-09';
	const SECTIONS = [
		{ id: 'guest', label: 'Without an account' },
		{ id: 'account', label: 'Your account' },
		{ id: 'maps', label: 'Your maps' },
		{ id: 'use', label: 'Acceptable use' },
		{ id: 'plans', label: 'Plans and payment' },
		{ id: 'exports', label: 'What you export' },
		{ id: 'leaving', label: 'Leaving' },
		{ id: 'service', label: 'The service' },
		{ id: 'privacy', label: 'Privacy' },
		{ id: 'ownership', label: 'MapKiln’s own work' },
		{ id: 'liability', label: 'Liability' },
		{ id: 'changes', label: 'Changes and questions' },
	] as const;
</script>

<svelte:head>
	<title>{pageTitle('/terms')}</title>
</svelte:head>

<PolicyPage title="Terms of Service" updated={UPDATED} sections={SECTIONS} adapted>
	{#snippet intro()}
		<p>{PUBLIC_PAGE_WORDS['/terms'].summary}</p>
		<p>
			These terms cover the site at mapkiln.com, the editor and the gallery. MapKiln is run by
			<TodoNote inline>Nico: the legal entity’s name and where it is registered</TodoNote>. Where these terms say MapKiln, they
			mean that entity, and where they say you, they mean the person using MapKiln, with an account or without one.
		</p>
		<TodoNote>
			Draft, fitted from a template to PLAN D86 to D101. It waits for Nico’s read and for one from someone with a legal
			background (D92).
		</TodoNote>
	{/snippet}

	<PolicySection id="guest" title="Without an account">
		<p>
			You can open the editor and draw without an account. A world made that way is kept in your browser, on that computer,
			and never reaches MapKiln’s servers. MapKiln cannot bring it back if the browser clears its storage, so export a backup
			of anything you want to keep.
		</p>
		<p>These terms apply to you all the same, apart from the parts about accounts and payment.</p>
	</PolicySection>

	<PolicySection id="account" title="Your account">
		<ol>
			<li>Accounts are for people 13 and over.</li>
			<li>An account belongs to one person. Signing up by a script or a bot is not allowed.</li>
			<li>
				You sign in with Google, GitHub, a passkey or a one-time code sent to your email address. Keeping those secure is
				your part, and MapKiln is not liable for a loss that follows from their being used by someone else. Two-factor
				sign-in is offered in account settings.
			</li>
			<li>
				You answer for the worlds you own, including what the people you invite as editors do in them, and for what you do
				in the worlds others share with you.
			</li>
			<li>A display name may not pass you off as someone on MapKiln’s staff.</li>
		</ol>
	</PolicySection>

	<PolicySection id="maps" title="Your maps">
		<ol>
			<li>
				You own your maps. Nothing in these terms gives MapKiln or anyone else ownership of what you draw, name or write.
			</li>
			<li>
				To run the service MapKiln needs your permission to store your worlds, to show each one to the people you share it
				with, and to draw the picture that stands for it on a card or where its link is pasted. You give MapKiln that
				permission, for that purpose and no other, for as long as the world is kept.
			</li>
			<li>
				Sharing is yours to choose. A world is private until you invite someone to it, turn on its link or list it in the
				gallery. Listing a world shows the whole of it to everyone, with your display name beside it. It gives no one any
				right to the world, and you can take it out of the gallery at any time.
			</li>
			<li>
				MapKiln does not look at worlds before they are shared. It may take down a world that is listed or open to its link
				if the world breaks these terms or the law. The world is then made private, you are told why by email, and you can
				still open and edit it.
			</li>
		</ol>
	</PolicySection>

	<PolicySection id="use" title="Acceptable use">
		<p>You may not use MapKiln to:</p>
		<ul>
			<li>break the law, or help someone else to break it;</li>
			<li>
				share what infringes someone else’s copyright or other rights (the <a href="/copyright">copyright policy</a> says how
				such claims are handled);
			</li>
			<li>harass or threaten anyone, or list in the gallery what is hateful or sexually explicit;</li>
			<li>fill the gallery with spam, or trade or fake votes;</li>
			<li>
				get into an account or a world that is not yours, look for weaknesses in the service without MapKiln’s leave, or
				load it with automated requests;
			</li>
			<li>copy the service or sell access to it.</li>
		</ul>
		<p>
			Someone signed in can flag a listed world, and anyone can send a copyright notice. Either queues a review by MapKiln’s
			staff, and nothing is taken down by a flag alone.
		</p>
	</PolicySection>

	<PolicySection id="plans" title="Plans and payment">
		<ol>
			<li>The free plan is free. It asks for no card, and it is not paid for by selling your data.</li>
			<li>
				Paid plans and the founder lifetime are sold through Stripe, which is the merchant of record: Stripe charges your
				card, sends your receipt, and collects sales tax or VAT where either applies. The price shown includes tax.
			</li>
			<li>
				Only a world’s owner pays. Editors and viewers never do, and working in someone else’s world does not count against
				your own limits.
			</li>
			<li>
				A move to a higher plan takes effect at once, and you are charged only for what is left of the period. A move to a
				lower plan, or a cancellation, takes effect when the period you paid for ends.
			</li>
			<li>
				When a paid plan ends or steps down, every world and every editor you have stays, and all of it stays editable. Past
				the lower plan’s limits you cannot make a new world or invite a new editor until you are under them. What goes is
				what only the higher plan gave: its exports, the commercial license for new exports, and history older than the
				lower plan keeps, which is hidden and not deleted.
			</li>
			<li>
				A subscription renews until you cancel it, which is one click in account settings. A reminder is sent before each
				yearly renewal. A rise in price never reaches a subscription while it stays active.
			</li>
			<li>
				Any purchase, the founder lifetime included, is refunded if you ask within 30 days, by writing to
				<TodoNote inline>Nico: the support address (D93)</TodoNote>.
			</li>
			<li>
				The founder lifetime gives the Ultimate plan for as long as MapKiln runs. It covers that plan as it grows, it is
				sold once and never again, and it holds if MapKiln is sold to someone else. An add-on sold separately is part of no
				plan.
			</li>
			<li>
				Ultimate sets no limit on worlds or editors beyond fair use, which is a published number: 1,000 worlds. That number
				never falls for someone who holds the founder lifetime.
			</li>
			<li>
				A code gives a plan for the time it states. When that time ends the plan ends as a cancelled one does, and an email
				says so 7 days before.
			</li>
			<li>If the free plan’s limits are ever tightened, the worlds you already have stay as they are.</li>
		</ol>
	</PolicySection>

	<PolicySection id="exports" title="What you export">
		<p>
			On the Free and Regular plans, what you export from MapKiln is for personal use. Ultimate and the founder lifetime add
			commercial use, and what you export while you hold either stays licensed for good, unless the purchase is refunded.
			The <a href="/license">license</a> says what each covers.
		</p>
	</PolicySection>

	<PolicySection id="leaving" title="Leaving">
		<ol>
			<li>
				You can delete your account from account settings at any time. Export everything first: it gives you each world you
				own as a file, and your account’s records.
			</li>
			<li>
				Deleting your account deletes the worlds you own for everyone in them, those in the trash included, and takes you
				out of the worlds others shared with you. It cannot be undone, and a founder lifetime ends with the account.
			</li>
			<li>
				A world moved to the trash is kept for {TRASH_DAYS} days and then deleted. What is deleted is gone from MapKiln’s
				backups <TodoNote inline>Nico: within how many days, once backups are set up</TodoNote>.
			</li>
			<li>
				MapKiln may suspend or close an account that breaks these terms, and says why by email. An account with three
				standing copyright takedowns is closed, as the <a href="/copyright">copyright policy</a> describes.
			</li>
			<li>If MapKiln ever closes, you get 90 days of notice, and export keeps working throughout.</li>
		</ol>
	</PolicySection>

	<PolicySection id="service" title="The service">
		<ol>
			<li>
				MapKiln is provided as it is and as it is available. It comes with no promise that it will be free of faults, will
				always be reachable or will suit a particular purpose, and with no service-level agreement.
			</li>
			<li>
				A feature may change or be withdrawn. One world may hold up to 16 MB as MapKiln stores it, on every plan.
			</li>
			<li>
				MapKiln keeps backups, and a world in the cloud keeps a history of its versions, but neither is a promise that
				nothing can be lost. Export a backup of work that matters to you.
			</li>
		</ol>
	</PolicySection>

	<PolicySection id="privacy" title="Privacy">
		<p>
			The <a href="/privacy">privacy policy</a> says what MapKiln stores and why. MapKiln’s staff can open what a world holds
			only to read it, and only with a reason that is written down first: to help with a request you made, to review a flag
			or a copyright notice, or because the law requires it.
		</p>
	</PolicySection>

	<PolicySection id="ownership" title="MapKiln’s own work">
		<p>
			The software, the design of the site, the name MapKiln and its logo belong to MapKiln. The map styles, symbols and
			typefaces are yours to use in the maps you make here, as the <a href="/license">license</a> says. They may not be
			taken out of MapKiln and sold or given away on their own.
		</p>
	</PolicySection>

	<PolicySection id="liability" title="Liability">
		<p>
			You understand and agree that MapKiln is not liable, in law or in equity, to you or to anyone else for any direct,
			indirect, incidental, special, consequential, punitive or exemplary damages, including damages for loss of profits,
			goodwill, use, data or other intangible losses, even if MapKiln has been told that such damages are possible, that
			result from: (i) the use of MapKiln or the inability to use it; (ii) the cost of getting substitute goods or
			services; (iii) access to your data by someone not allowed it, or a change made to it; (iv) what anyone else says or
			does on MapKiln; or (v) any other matter to do with these terms or with MapKiln, whether as a breach of contract, a
			tort (negligence included) or under any other theory of liability.
		</p>
		<p>Nothing in these terms limits a right that the law where you live does not allow to be limited.</p>
	</PolicySection>

	<PolicySection id="changes" title="Changes and questions">
		<p>
			MapKiln may change these terms. When a change matters, the date at the top of this page changes and people with an
			account are told. Using MapKiln after a change takes effect means you agree to the terms as changed. A right MapKiln
			does not enforce on one occasion is not given up.
		</p>
		<p>
			These terms are governed by <TodoNote inline>Nico: the governing law and where disputes are heard</TodoNote>.
		</p>
		<p>Questions about these terms go to <TodoNote inline>Nico: the support address (D93)</TodoNote>.</p>
	</PolicySection>
</PolicyPage>
