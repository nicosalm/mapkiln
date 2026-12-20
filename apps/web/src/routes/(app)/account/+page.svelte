<!--
	Account settings (PLAN D98): the profile (D54), with the mark, the day the account was made, its
	karma (D86, D91), and the bio and website its public profile shows (D135); the ways to sign in, passkeys among them, and two-factor (D53); the plan
	and a code to redeem (D87, D88); and export and delete (D38).
-->
<script lang="ts">
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import { SITE } from '@map/shared';
	import { deleteAccount, downloadAccountArchive, WorldNotArchivedError } from '#lib/account/export-account.js';
	import { BIO_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH, USERNAME_MAX_LENGTH, WEBSITE_MAX_LENGTH } from '#lib/account/limits.js';
	import { shownMark } from '#lib/account/marks.js';
	import { ownMarks } from '#lib/account/own-marks.svelte.js';
	import { photoUrl } from '#lib/account/photo.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import { AccountSettings, bioOf, type ErrorPlace, USERNAME_FORM, websiteOf } from '#lib/account/settings.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { signOut } from '#lib/account/sign-out.js';
	import { CHECKOUT_DONE, CHECKOUT_PARAM, SUBSCRIBED_HINT } from '#lib/billing/supporter.js';
	import AccountData from '#lib/components/account/account-data.svelte';
	import AvatarPicker from '#lib/components/account/avatar-picker.svelte';
	import PlanCodes from '#lib/components/account/plan-codes.svelte';
	import { SETTING_ROW as ROW } from '#lib/components/account/rows.js';
	import SignInWayIcon from '#lib/components/account/sign-in-way-icon.svelte';
	import LengthCount from '#lib/components/length-count.svelte';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import UnavailableButton from '#lib/components/unavailable-button.svelte';
	import { TRY_AGAIN } from '#lib/failures.js';
	import { karma } from '#lib/gallery/karma.svelte.js';
	import { notify } from '#lib/notify.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE, TAG } from '#lib/styles/surfaces.js';
	import { supabase } from '#lib/supabase/client.js';
	import { CloudError, signedIn } from '#lib/worlds/cloud.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', email: 'Code by email' };
	/** Marks the way the session in this browser was signed in. */
	const SIGNED_IN_HERE = 'Signed in here';
	/** Why Save does nothing: the field holds what is saved. */
	const NO_CHANGES = 'No changes';
	const DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

	const client = supabase();
	let settings = $state<AccountSettings | undefined>(undefined);
	let displayName = $state('');
	let username = $state('');
	let bio = $state('');
	let website = $state('');
	let twoFactorCode = $state('');
	let exporting = $state(false);
	let deleting = $state(false);

	$effect(() => {
		const { status } = accountSession;
		if (status === 'guest' || status === 'second-factor') void goto(signInHref(page.url), { replace: true });
	});

	$effect(() => {
		const account = accountSession.account;
		if (!client || !account || settings) return;
		settings = new AccountSettings(client, account.id, () => accountSession.refresh());
		displayName = account.displayName ?? '';
		username = account.username ?? '';
		bio = account.bio ?? '';
		website = account.website ?? '';
		void settings.load();
	});

	async function exportEverything() {
		exporting = true;
		try {
			const signedInTo = await signedIn();
			if (!signedInTo) return;
			await downloadAccountArchive(signedInTo.cloud, signedInTo.account);
			notify.success('Export downloaded');
		} catch (error) {
			notify.error('Could not export everything', {
				description:
					error instanceof WorldNotArchivedError ? `“${error.worldName}” could not be read from your account. ${TRY_AGAIN}` : TRY_AGAIN,
			});
		} finally {
			exporting = false;
		}
	}

	async function deleteEverything() {
		deleting = true;
		try {
			const signedInTo = await signedIn();
			if (!signedInTo) return;
			await deleteAccount(signedInTo.cloud);
			notify.success('Your account is deleted.');
			await goto('/', { replace: true });
		} catch (error) {
			notify.error('Could not delete your account', {
				description:
					error instanceof CloudError && error.hint === SUBSCRIBED_HINT
						? 'Cancel Supporter in Manage billing first.'
						: TRY_AGAIN,
			});
		} finally {
			deleting = false;
		}
	}

	/** The mark the bar's account menu reads for this account. */
	const mark = $derived(shownMark(ownMarks.value));
	const nameChanged = $derived(displayName.trim() !== (accountSession.account?.displayName ?? ''));
	const usernameChanged = $derived(username.trim() !== (accountSession.account?.username ?? ''));
	const bioChanged = $derived(bioOf(bio) !== (accountSession.account?.bio ?? null));
	/** A website typed as it is kept, so `ada.example` after saving reads as the `https://ada.example/` saved. */
	const websiteChanged = $derived.by(() => {
		const kept = websiteOf(website);
		return kept === 'invalid' || kept.website !== (accountSession.account?.website ?? null);
	});
</script>

{#snippet errorIn(place: ErrorPlace)}
	{#if settings?.error?.at === place}<p role="alert" class="text-danger-text text-sm">{settings.error.text}</p>{/if}
{/snippet}

<svelte:head>
	<title>{tabTitle('Account')}</title>
</svelte:head>

<PageHead title="Account">
	{#snippet actions()}
		{#if accountSession.account}
			<Button variant="outline" onclick={() => void signOut()}><LogOutIcon />Sign out</Button>
		{/if}
	{/snippet}
</PageHead>

{#if accountSession.status === 'unavailable'}
	<div class={PAGE_COLUMN}>
		<p class="text-fg-muted text-xs">This copy of {SITE.name} has no accounts. Worlds stay in this browser.</p>
	</div>
{:else if accountSession.account && settings}
	{@const account = accountSession.account}
	<div class={PAGE_COLUMN}>
		<!-- As wide as a reading column, which the panels' forms are set for. -->
		<div class="flex max-w-3xl flex-col gap-4">
			<section aria-labelledby="profile" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}>
					<h2 id="profile" class={PANEL_TITLE}>Profile</h2>
					{#if account.createdAt}<span class="text-fg-muted text-xs">Joined {DATE.format(new Date(account.createdAt))}</span>{/if}
				</div>
				<div class={PAGE_PANEL_BODY}>
					<AvatarPicker
						id={account.id}
						photo={account.photoKey ? photoUrl(account.photoKey) : undefined}
						photoShown={account.photo !== undefined}
						{mark}
						busy={settings.busy}
						error={settings.error?.at === 'avatar' ? settings.error.text : undefined}
						onshow={(shown) => void settings?.showPhoto(shown)}
						onupload={async (photo) => {
							await settings?.uploadPhoto(photo);
							return settings?.error?.at !== 'avatar';
						}}
						onremove={() => void settings?.removePhoto()}
					/>
					{@render errorIn('avatar')}
					<form
						class="flex max-w-md flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void settings?.saveName(displayName);
						}}
					>
						<label for="display-name" class="font-medium">Display name</label>
						<div class="flex gap-2">
							<Input
								id="display-name"
								bind:value={displayName}
								maxlength={DISPLAY_NAME_MAX_LENGTH}
								placeholder={account.email}
								autocomplete="name"
								aria-describedby="display-name-count"
							/>
							<UnavailableButton type="submit" variant="outline" disabled={settings.busy} unavailable={nameChanged ? undefined : NO_CHANGES}>Save</UnavailableButton>
						</div>
						<LengthCount id="display-name-count" value={displayName} max={DISPLAY_NAME_MAX_LENGTH} />
						{@render errorIn('displayName')}
					</form>
					<form
						class="flex max-w-md flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void settings?.saveUsername(username);
						}}
					>
						<label for="username" class="font-medium">Username</label>
						<div class="flex gap-2">
							<InputGroup.Root>
								<InputGroup.Addon><InputGroup.Text>@</InputGroup.Text></InputGroup.Addon>
								<InputGroup.Input
									id="username"
									bind:value={() => username, (typed) => (username = typed.toLowerCase())}
									maxlength={USERNAME_MAX_LENGTH}
									autocomplete="username"
									autocapitalize="none"
									spellcheck={false}
									aria-describedby="username-form username-count"
									aria-invalid={settings.error?.at === 'username' || undefined}
								/>
							</InputGroup.Root>
							<UnavailableButton type="submit" variant="outline" disabled={settings.busy} unavailable={usernameChanged ? undefined : NO_CHANGES}>Save</UnavailableButton>
						</div>
						<span class="flex justify-between gap-4">
							<span id="username-form" class="text-fg-muted text-xs">{USERNAME_FORM}</span>
							<LengthCount id="username-count" value={username} max={USERNAME_MAX_LENGTH} />
						</span>
						{@render errorIn('username')}
					</form>
					<form
						class="flex max-w-md flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void settings?.saveBio(bio);
						}}
					>
						<label for="bio" class="font-medium">Bio</label>
						<div class="flex items-start gap-2">
							<Textarea
								id="bio"
								bind:value={() => bio, (typed) => (bio = typed.replace(/[\r\n]+/g, ' '))}
								maxlength={BIO_MAX_LENGTH}
								rows={2}
								class="min-h-0 resize-none"
								aria-describedby="bio-count"
								aria-invalid={settings.error?.at === 'bio' || undefined}
								onkeydown={(event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										event.currentTarget.form?.requestSubmit();
									}
								}}
							/>
							<UnavailableButton type="submit" variant="outline" disabled={settings.busy} unavailable={bioChanged ? undefined : NO_CHANGES}>Save</UnavailableButton>
						</div>
						<LengthCount id="bio-count" value={bio} max={BIO_MAX_LENGTH} />
						{@render errorIn('bio')}
					</form>
					<form
						class="flex max-w-md flex-col gap-2"
						onsubmit={(event) => {
							event.preventDefault();
							void settings?.saveWebsite(website);
						}}
					>
						<label for="website" class="font-medium">Website</label>
						<div class="flex gap-2">
							<Input
								id="website"
								inputmode="url"
								bind:value={website}
								maxlength={WEBSITE_MAX_LENGTH}
								placeholder="example.com"
								autocomplete="url"
								autocapitalize="none"
								spellcheck={false}
								aria-invalid={settings.error?.at === 'website' || undefined}
							/>
							<UnavailableButton type="submit" variant="outline" disabled={settings.busy} unavailable={websiteChanged ? undefined : NO_CHANGES}>Save</UnavailableButton>
						</div>
						{@render errorIn('website')}
					</form>
					{#if karma.value}
						<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 text-sm">
							<dt class="text-fg-muted">Karma</dt>
							<dd class="tabular-nums">{karma.value.toLocaleString('en-US')}</dd>
						</dl>
					{/if}
				</div>
			</section>

			<section aria-labelledby="signing-in" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}><h2 id="signing-in" class={PANEL_TITLE}>Signing in</h2></div>
				<div class={PAGE_PANEL_BODY}>
					{#each settings.identities as identity (identity.provider)}
						<div class={ROW}>
							<div class="flex items-center gap-3">
								<SignInWayIcon way={identity.provider} />
								<div class="flex flex-col">
									<span class="font-medium">{PROVIDER_NAMES[identity.provider] ?? identity.provider}</span>
									{#if identity.email}<span class="text-fg-muted text-xs">{identity.email}</span>{/if}
								</div>
							</div>
							{#if settings.current?.kind === 'identity' && settings.current.provider === identity.provider}
								<span class={TAG}>{SIGNED_IN_HERE}</span>
							{/if}
						</div>
					{/each}
					<div class="flex flex-col gap-3 border-t pt-5">
						<div class={ROW}>
							<div class="flex items-center gap-3">
								<SignInWayIcon way="passkey" />
								<div class="flex flex-col">
									<span class="font-medium">Passkeys</span>
									<span class="text-fg-muted text-xs">Sign in with this device's fingerprint, face or screen lock.</span>
								</div>
							</div>
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.addPasskey()}>Add a passkey</Button>
						</div>
						{#each settings.passkeys as passkey (passkey.id)}
							<div class="{ROW} pl-8">
								<div class="flex flex-col">
									<span>{passkey.friendly_name ?? 'Passkey'}</span>
									<span class="text-fg-muted text-xs">
										Added {DATE.format(new Date(passkey.created_at))}{#if passkey.last_used_at}, last used {DATE.format(new Date(passkey.last_used_at))}{/if}
									</span>
								</div>
								<div class="flex items-center gap-2">
									{#if settings.current?.kind === 'passkey' && settings.current.passkeyId === passkey.id}
										<span class={TAG}>{SIGNED_IN_HERE}</span>
									{/if}
									<Button variant="ghost" size="sm" disabled={settings.busy} onclick={() => void settings?.removePasskey(passkey.id)}>Remove</Button>
								</div>
							</div>
						{/each}
					</div>
					<div class="flex flex-col gap-4 border-t pt-5">
						<div class={ROW}>
							<div class="flex flex-col">
								<span class="font-medium">Two-factor authentication</span>
								{#if !settings.twoFactorId}
									<span class="text-fg-muted text-xs">A code from an authenticator app each time you sign in.</span>
								{/if}
							</div>
							{#if settings.twoFactorId}
								<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.turnOffTwoFactor()}>Turn off</Button>
							{:else if !settings.enrollment}
								<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.startTwoFactor()}>Turn on</Button>
							{/if}
						</div>
						{#if settings.enrollment}
							{@const enrollment = settings.enrollment}
							<form
								class="flex flex-col gap-3"
								onsubmit={(event) => {
									event.preventDefault();
									void settings?.confirmTwoFactor(twoFactorCode);
								}}
							>
								<p>Scan this code with your authenticator app, or enter the key below. Then enter the code the app shows.</p>
								<img src={enrollment.qrCode} alt="QR code to add {SITE.name} to an authenticator app" class="bg-scan-plate size-40 rounded-md p-2" />
								<div class="flex max-w-md flex-col gap-1.5">
									<label for="two-factor-key" class="text-sm font-medium">Key</label>
									<Input id="two-factor-key" value={enrollment.secret} readonly class="font-mono" onfocus={(event) => event.currentTarget.select()} />
								</div>
								<div class="flex max-w-md flex-col gap-1.5">
									<label for="two-factor-code" class="text-sm font-medium">Code from your app</label>
									<div class="flex gap-2">
										<Input id="two-factor-code" bind:value={twoFactorCode} inputmode="numeric" autocomplete="one-time-code" required />
										<Button type="submit" disabled={settings.busy}>Turn on</Button>
										<Button type="button" variant="ghost" onclick={() => void settings?.cancelTwoFactor()}>Cancel</Button>
									</div>
								</div>
							</form>
						{/if}
					</div>
					{@render errorIn('signIn')}
				</div>
			</section>

			<section aria-labelledby="billing" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}><h2 id="billing" class={PANEL_TITLE}>Plan and billing</h2></div>
				<div class={PAGE_PANEL_BODY}>
					{#if client}
						<PlanCodes {client} accountId={account.id} awaitCheckout={page.url.searchParams.get(CHECKOUT_PARAM) === CHECKOUT_DONE} />
					{/if}
				</div>
			</section>

			<section aria-labelledby="data" class={PAGE_PANEL}>
				<div class={PAGE_PANEL_HEADER}><h2 id="data" class={PANEL_TITLE}>Your data</h2></div>
				<div class={PAGE_PANEL_BODY}>
				<AccountData {exporting} {deleting} onexport={() => void exportEverything()} ondelete={() => void deleteEverything()} />
				</div>
			</section>
		</div>
	</div>
{/if}
