<!--
	The copyright policy (PLAN D92, D98): how a claim that a world infringes is sent, what MapKiln
	does with it, how the world's owner answers, and what repeated infringement costs an account. A
	fitted from the Basecamp open-source policies; the red note marks what only Nico can say.
-->
<script lang="ts">
	import { COUNTER_NOTICE_WAIT, STRIKES_TO_CLOSE } from '#lib/account/limits.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import PolicyPage from '#lib/components/site/policy-page.svelte';
	import PolicySection from '#lib/components/site/policy-section.svelte';
	import { PUBLIC_PAGE_WORDS, pageTitle } from '#lib/components/site/site.js';
	import TodoNote from '#lib/components/site/todo-note.svelte';
	import NoticeForm from '#lib/copyright/notice-form.svelte';
	import TakedownAnswers from '#lib/copyright/takedown-answers.svelte';
	import { supabase } from '#lib/supabase/client.js';
	import { page } from '$app/state';

	const UPDATED = '2026-12-19';
	const SECTIONS = [
		{ id: 'notice', label: 'Sending a notice' },
		{ id: 'takedown', label: 'What MapKiln does' },
		{ id: 'counter', label: 'Answering a notice' },
		{ id: 'repeat', label: 'Repeated infringement' },
		{ id: 'agent', label: 'The designated agent' },
	] as const;

	const client = supabase();
</script>

<svelte:head>
	<title>{pageTitle('/copyright')}</title>
</svelte:head>

<PolicyPage title="Copyright" summary={PUBLIC_PAGE_WORDS['/copyright'].summary} updated={UPDATED} sections={SECTIONS} adapted>
	{#snippet preamble()}
		<p>MapKiln follows the notice and takedown procedure of the US Digital Millennium Copyright Act (17 U.S.C. § 512).</p>
	{/snippet}

	<PolicySection id="notice" title="Sending a notice">
		<p>
			If you believe a world on MapKiln infringes your copyright, send a written notice to MapKiln’s designated agent, using
			the form below or by writing to the agent. The notice must include:
		</p>
		<ol>
			<li>the work you say is infringed, or a representative list if there are several;</li>
			<li>the address of the world on MapKiln, and what in it infringes your work;</li>
			<li>your name, and an email address, a postal address or a telephone number to reach you by;</li>
			<li>
				a statement that you believe in good faith that the use you complain of is not authorized by the copyright’s owner,
				its agent or the law;
			</li>
			<li>
				a statement that the notice is accurate and, under penalty of perjury, that you are the owner of the right you say
				is infringed or are authorized to act for its owner;
			</li>
			<li>your physical or electronic signature.</li>
		</ol>
		<p>
			Consider first whether the use is a <a href="https://www.copyright.gov/fair-use/">fair use</a>. Someone who knowingly
			misstates that a world infringes is liable for the damages that follow (17 U.S.C. § 512(f)).
		</p>
		<NoticeForm />
	</PolicySection>

	<PolicySection id="takedown" title="What MapKiln does with a notice">
		<p>
			When a notice is complete, MapKiln disables access to the world by making it private, and tells its owner.
		</p>
	</PolicySection>

	<PolicySection id="counter" title="Answering a notice">
		<p>
			If a world you own was taken down by mistake or misidentification, send a written counter-notice to the designated
			agent, signed in here or by writing to the agent. The counter-notice must include:
		</p>
		<ol>
			<li>the world that was taken down, and its address on MapKiln before it was;</li>
			<li>
				a statement, under penalty of perjury, that you believe in good faith that the world was taken down by mistake or
				because it was misidentified;
			</li>
			<li>your name, postal address and telephone number;</li>
			<li>
				a statement that you consent to the jurisdiction of the federal district court for the district your address is in
				or, if your address is outside the United States, for any judicial district in which MapKiln may be found, and
				that you will accept service of process from the person who sent the notice or from that person’s agent;
			</li>
			<li>your physical or electronic signature.</li>
		</ol>
		<p>
			MapKiln sends a copy of the counter-notice, with your name and contact details, to the person who sent the notice.
			The takedown is lifted {COUNTER_NOTICE_WAIT.leastBusinessDays} to {COUNTER_NOTICE_WAIT.mostBusinessDays} business
			days later, unless that person tells the designated agent that they have filed a court action to stop the
			infringement.
		</p>
		{#if client && accountSession.status === 'signed-in'}
			<TakedownAnswers {client} />
		{:else if client && accountSession.status === 'guest'}
			<p><a href={signInHref(page.url)}>Sign in</a> to answer the takedown of a world you own.</p>
		{/if}
	</PolicySection>

	<PolicySection id="repeat" title="Repeated infringement">
		<p>
			MapKiln closes the accounts of repeat infringers. A copyright takedown that stands is a strike against the account
			that owns the world, and one lifted after a counter-notice no longer counts. An account with {STRIKES_TO_CLOSE}
			standing strikes is closed, and MapKiln may close one sooner where the circumstances warrant it.
		</p>
	</PolicySection>

	<PolicySection id="agent" title="The designated agent">
		<p>
			Notices and counter-notices go to MapKiln’s designated agent:
			<TodoNote inline>
				Nico: the agent’s name, postal address, telephone number and email address, as registered with the US Copyright
				Office (D92)
			</TodoNote>.
		</p>
	</PolicySection>
</PolicyPage>
