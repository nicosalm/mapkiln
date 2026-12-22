<!--
	Account settings (PLAN D98). The profile (D54, D135) is one form with one Save, and leaving with
	unsaved changes asks first. The username has its own dialog because changing it moves the
	profile's address. Then the ways to sign in, passkeys and two-factor (D53), the plan
	and a code to redeem (D87, D88), and export and delete (D38).
-->
<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import { SITE } from '@map/shared';
	import { onMount, tick } from 'svelte';
	import { deleteAccount, downloadAccountArchive, WorldNotArchivedError } from '#lib/account/export-account.js';
	import { BIO_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH, WEBSITE_MAX_LENGTH } from '#lib/account/limits.js';
	import { shownMark } from '#lib/account/marks.js';
	import { ownMarks } from '#lib/account/own-marks.svelte.js';
	import { photoUrl } from '#lib/account/photo.js';
	import { accountSession } from '#lib/account/session.svelte.js';
	import {
		AccountSettings,
		changedFields,
		type ErrorPlace,
		type ProfileDraft,
		type ProfileField,
		type SavedProfile,
	} from '#lib/account/settings.svelte.js';
	import { signInHref } from '#lib/account/sign-in.js';
	import { holdSignOut, signOut } from '#lib/account/sign-out.js';
	import { CHECKOUT_DONE, CHECKOUT_PARAM, SUBSCRIBED_HINT } from '#lib/billing/supporter.js';
	import AccountData from '#lib/components/account/account-data.svelte';
	import AvatarPicker from '#lib/components/account/avatar-picker.svelte';
	import PlanCodes from '#lib/components/account/plan-codes.svelte';
	import { SETTING_ROW as ROW } from '#lib/components/account/rows.js';
	import SignInWayIcon from '#lib/components/account/sign-in-way-icon.svelte';
	import UsernameDialog from '#lib/components/account/username-dialog.svelte';
	import Busy from '#lib/components/busy.svelte';
	import LengthCount from '#lib/components/length-count.svelte';
	import PageHead from '#lib/components/site/page-head.svelte';
	import { tabTitle } from '#lib/components/site/site.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as InputGroup from '#lib/components/ui/input-group/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import * as Tooltip from '#lib/components/ui/tooltip/index.js';
	import UnavailableButton from '#lib/components/unavailable-button.svelte';
	import { TRY_AGAIN } from '#lib/failures.js';
	import { karma } from '#lib/gallery/karma.svelte.js';
	import KarmaFigure from '#lib/gallery/karma-figure.svelte';
	import { profileHref } from '#lib/gallery/profile.js';
	import { notify } from '#lib/notify.js';
	import { PAGE_COLUMN, PAGE_PANEL, PAGE_PANEL_BODY, PAGE_PANEL_HEADER, PANEL_TITLE, TAG } from '#lib/styles/surfaces.js';
	import { TEXT_LINK } from '#lib/styles/type.js';
	import { supabase } from '#lib/supabase/client.js';
	import { CloudError, signedIn } from '#lib/worlds/cloud.js';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';

	const PROVIDER_NAMES: Record<string, string> = { google: 'Google', github: 'GitHub', email: 'Code by email' };
	/** Marks the way the session in this browser was signed in. */
	const SIGNED_IN_HERE = 'Signed in here';
	/** Why Save changes does nothing: every field holds what is saved. */
	const NO_CHANGES = 'No changes';
	/** The profile's fields in the form's order: the first with an error is focused after a save. */
	const FIELD_IDS: Record<ProfileField, string> = {
		displayName: 'display-name',
		bio: 'bio',
		website: 'website',
	};
	/** The button two-factor's row ends in, whichever of Turn on and Turn off it is. */
	const TWO_FACTOR_BUTTON_ID = 'two-factor-button';
	const DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

	const client = supabase();
	let settings = $state<AccountSettings | undefined>(undefined);
	let draft = $state<ProfileDraft>({ displayName: '', bio: '', website: '' });
	let changingUsername = $state(false);
	let twoFactorCode = $state('');
	let turningOffTwoFactor = $state(false);
	/**
	 * What stopped to ask about unsaved changes: signing out, or a navigation with where it was
	 * going, how far through history for Back or Forward, and whether it leaves the app.
	 */
	type Stopped = 'signOut' | { to: URL; delta?: number; unloads: boolean };
	let leaving = $state.raw<Stopped | undefined>(undefined);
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
		draft = draftOf(account);
		void settings.load();
	});

	function draftOf(saved: SavedProfile): ProfileDraft {
		return {
			displayName: saved.displayName ?? '',
			bio: saved.bio ?? '',
			website: saved.website ?? '',
		};
	}

	const saved = $derived<SavedProfile>(accountSession.account ?? {});
	const changed = $derived(changedFields(draft, saved));
	/** Changes there is an account to lose: once it is gone, nothing holds the page. */
	const unsaved = $derived(accountSession.account !== undefined && changed.length > 0);

	beforeNavigate((navigation) => {
		if (!unsaved) return;
		navigation.cancel();
		if (navigation.type === 'leave' || leaving || !navigation.to) return;
		leaving = {
			to: navigation.to.url,
			delta: navigation.type === 'popstate' ? navigation.delta : undefined,
			unloads: navigation.willUnload,
		};
	});

	onMount(() =>
		holdSignOut(() => {
			if (unsaved) leaving = 'signOut';
			return unsaved;
		}),
	);

	function discardChanges() {
		draft = draftOf(saved);
		settings?.clearProfileErrors();
		document.getElementById(FIELD_IDS.displayName)?.focus();
	}

	/** Goes on with what stopped to ask, which the guard now lets through: no changes are left. */
	function discardAndLeave() {
		const stopped = leaving;
		draft = draftOf(saved);
		leaving = undefined;
		if (stopped === 'signOut') void signOut();
		else if (stopped?.unloads) location.assign(stopped.to);
		else if (stopped?.delta !== undefined) history.go(stopped.delta);
		else if (stopped) void goto(stopped.to);
	}

	async function saveProfile(event: SubmitEvent) {
		event.preventDefault();
		if (!settings || settings.busy || changed.length === 0) return;
		const done = await settings.saveProfile(draft, saved);
		if (done) return;
		const first = (Object.keys(FIELD_IDS) as ProfileField[]).find((field) => settings?.errors[field]);
		if (first) document.getElementById(FIELD_IDS[first])?.focus();
	}

	async function focusTwoFactorButton() {
		await tick();
		document.getElementById(TWO_FACTOR_BUTTON_ID)?.focus();
	}

	async function confirmTwoFactor(event: SubmitEvent) {
		event.preventDefault();
		if (!(await settings?.confirmTwoFactor(twoFactorCode))) return;
		twoFactorCode = '';
		await focusTwoFactorButton();
	}

	function cancelTwoFactor() {
		twoFactorCode = '';
		void settings?.cancelTwoFactor();
		void focusTwoFactorButton();
	}

	async function turnOffTwoFactor() {
		turningOffTwoFactor = false;
		await settings?.turnOffTwoFactor();
		await focusTwoFactorButton();
	}

	async function copyKey(key: string) {
		try {
			await navigator.clipboard.writeText(key);
			notify.success('Key copied');
		} catch {
			notify.error('Could not copy the key', { description: 'Select it and copy it by hand.' });
		}
	}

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
			// The session lets the account go only after this turn, so its changes would hold the way home.
			draft = draftOf(saved);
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
</script>

{#snippet errorIn(place: ErrorPlace)}
	{#if settings?.errors[place]}<p id="{place}-error" role="alert" class="text-danger-text text-sm">{settings.errors[place]}</p>{/if}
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
					<div class="flex items-center gap-4 text-xs">
						{#if account.createdAt}<span class="text-fg-muted">Joined {DATE.format(new Date(account.createdAt))}</span>{/if}
						{#if account.username}<a href={profileHref(account.username)} class={TEXT_LINK}>View profile</a>{/if}
					</div>
				</div>
				<div class={PAGE_PANEL_BODY}>
					<fieldset class="flex flex-col gap-2">
						<legend class="mb-2 font-medium">Photo</legend>
						<AvatarPicker
							id={account.id}
							photo={account.photoKey ? photoUrl(account.photoKey) : undefined}
							photoShown={account.photo !== undefined}
							{mark}
							busy={settings.busy}
							error={settings.errors.avatar}
							onshow={(shown) => void settings?.showPhoto(shown)}
							onupload={async (photo) => {
								await settings?.uploadPhoto(photo);
								return !settings?.errors.avatar;
							}}
							onremove={() => void settings?.removePhoto()}
						/>
						{@render errorIn('avatar')}
					</fieldset>
					{#if account.username}
						<div class={ROW}>
							<div class="flex flex-col">
								<span class="font-medium">Username</span>
								<span class="text-fg-muted text-sm">@{account.username}</span>
							</div>
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => (changingUsername = true)}>Change username</Button>
						</div>
					{/if}
					<form class="flex flex-col gap-5 border-t pt-5" aria-labelledby="profile" onsubmit={(event) => void saveProfile(event)}>
						<div class="flex max-w-md flex-col gap-2">
							<label for="display-name" class="font-medium">Display name</label>
							<Input
								id="display-name"
								bind:value={draft.displayName}
								maxlength={DISPLAY_NAME_MAX_LENGTH}
								placeholder={account.email}
								autocomplete="name"
								aria-describedby="display-name-count displayName-error"
								aria-invalid={settings.errors.displayName ? true : undefined}
							/>
							<LengthCount id="display-name-count" value={draft.displayName} max={DISPLAY_NAME_MAX_LENGTH} />
							{@render errorIn('displayName')}
						</div>
						<div class="flex max-w-md flex-col gap-2">
							<label for="bio" class="font-medium">Bio</label>
							<Textarea
								id="bio"
								bind:value={() => draft.bio, (typed) => (draft.bio = typed.replace(/[\r\n]+/g, ' '))}
								maxlength={BIO_MAX_LENGTH}
								rows={2}
								class="min-h-0 resize-none"
								aria-describedby="bio-count bio-error"
								aria-invalid={settings.errors.bio ? true : undefined}
								onkeydown={(event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										event.currentTarget.form?.requestSubmit();
									}
								}}
							/>
							<LengthCount id="bio-count" value={draft.bio} max={BIO_MAX_LENGTH} />
							{@render errorIn('bio')}
						</div>
						<div class="flex max-w-md flex-col gap-2">
							<label for="website" class="font-medium">Website</label>
							<Input
								id="website"
								inputmode="url"
								bind:value={draft.website}
								maxlength={WEBSITE_MAX_LENGTH}
								placeholder="example.com"
								autocomplete="url"
								autocapitalize="none"
								spellcheck={false}
								aria-describedby="website-error"
								aria-invalid={settings.errors.website ? true : undefined}
							/>
							{@render errorIn('website')}
						</div>
						{#if karma.value}
							<dl class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-8 text-sm">
								<dt class="text-fg-muted">Karma</dt>
								<dd><KarmaFigure value={karma.value} /></dd>
							</dl>
						{/if}
						<div class="flex justify-end gap-2 border-t pt-5">
							{#if changed.length > 0}
								<Button type="button" variant="ghost" disabled={settings.working === 'profile'} onclick={discardChanges}>Discard</Button>
							{/if}
							<UnavailableButton type="submit" disabled={settings.busy} unavailable={changed.length > 0 ? undefined : NO_CHANGES}>
								{#if settings.working === 'profile'}<Busy>Saving</Busy>{:else}Save changes{/if}
							</UnavailableButton>
						</div>
					</form>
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
									<span class="text-fg-muted text-xs">Sign in with a fingerprint, face scan or device PIN.</span>
								</div>
							</div>
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.addPasskey()}>
								{#if settings.working === 'addPasskey'}<Busy>Adding</Busy>{:else}Add a passkey{/if}
							</Button>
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
									<Button variant="ghost" size="sm" disabled={settings.busy} onclick={() => void settings?.removePasskey(passkey.id)}>
										{#if settings.working === `removePasskey:${passkey.id}`}<Busy>Removing</Busy>{:else}Remove{/if}
									</Button>
								</div>
							</div>
						{/each}
						{@render errorIn('passkeys')}
					</div>
					<div class="flex flex-col gap-4 border-t pt-5">
						<div class={ROW}>
							<div class="flex flex-col">
								<span class="flex items-center gap-2 font-medium">
									Two-factor authentication
									{#if settings.twoFactorId}<span class={TAG}>On</span>{/if}
								</span>
								<span class="text-fg-muted text-xs">Require a code from an authenticator app to sign in.</span>
							</div>
							{#if settings.twoFactorId}
								<Button id={TWO_FACTOR_BUTTON_ID} variant="outline" size="sm" disabled={settings.busy} onclick={() => (turningOffTwoFactor = true)}>Turn off</Button>
							{:else if !settings.enrollment}
								<Button id={TWO_FACTOR_BUTTON_ID} variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.startTwoFactor()}>
									{#if settings.working === 'twoFactor'}<Busy>Starting</Busy>{:else}Turn on{/if}
								</Button>
							{/if}
						</div>
						{#if settings.enrollment}
							{@const enrollment = settings.enrollment}
							<form class="flex flex-col gap-3" onsubmit={(event) => void confirmTwoFactor(event)}>
								<p>Scan this code with your authenticator app, or enter the key below. Then enter the code the app shows.</p>
								<img src={enrollment.qrCode} alt="QR code to add {SITE.name} to an authenticator app" class="bg-scan-plate size-40 rounded-md p-2" />
								<div class="flex max-w-md flex-col gap-1.5">
									<label for="two-factor-key" class="text-sm font-medium">Key</label>
									<InputGroup.Root>
										<InputGroup.Input id="two-factor-key" value={enrollment.secret} readonly class="font-mono" onfocus={(event) => event.currentTarget.select()} />
										<InputGroup.Addon align="inline-end">
											<Tooltip.Root>
												<Tooltip.Trigger>
													{#snippet child({ props })}
														<InputGroup.Button {...props} aria-label="Copy key" size="icon-xs" onclick={() => void copyKey(enrollment.secret)}><CopyIcon /></InputGroup.Button>
													{/snippet}
												</Tooltip.Trigger>
												<Tooltip.Content>Copy key</Tooltip.Content>
											</Tooltip.Root>
										</InputGroup.Addon>
									</InputGroup.Root>
								</div>
								<div class="flex max-w-md flex-col gap-1.5">
									<label for="two-factor-code" class="text-sm font-medium">Code from your app</label>
									<div class="flex gap-2">
										<Input
											id="two-factor-code"
											bind:value={twoFactorCode}
											inputmode="numeric"
											autocomplete="one-time-code"
											required
											aria-describedby="twoFactor-error"
											aria-invalid={settings.errors.twoFactor ? true : undefined}
										/>
										<Button type="submit" disabled={settings.busy}>
											{#if settings.working === 'twoFactor'}<Busy>Turning on</Busy>{:else}Turn on{/if}
										</Button>
										<Button type="button" variant="ghost" onclick={cancelTwoFactor}>Cancel</Button>
									</div>
								</div>
							</form>
						{/if}
						{@render errorIn('twoFactor')}
					</div>
					<div class="flex flex-col gap-3 border-t pt-5">
						<div class={ROW}>
							<div class="flex flex-col">
								<span class="font-medium">Sessions</span>
								<span class="text-fg-muted text-xs">Sign out of every other browser and device. This can take up to an hour.</span>
							</div>
							<Button variant="outline" size="sm" disabled={settings.busy} onclick={() => void settings?.signOutOthers()}>
								{#if settings.working === 'sessions'}<Busy>Signing out</Busy>{:else}Sign out other sessions{/if}
							</Button>
						</div>
						{@render errorIn('sessions')}
					</div>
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

	{#if account.username}
		<UsernameDialog
			bind:open={changingUsername}
			username={account.username}
			error={settings.errors.username}
			saving={settings.working === 'username'}
			onsave={(typed) => settings?.changeUsername(typed) ?? Promise.resolve(false)}
			onclose={() => settings?.clearUsernameError()}
		/>
	{/if}

	<AlertDialog.Root bind:open={turningOffTwoFactor}>
		<AlertDialog.Content>
			<AlertDialog.Header>
				<AlertDialog.Title>Turn off two-factor authentication?</AlertDialog.Title>
				<AlertDialog.Description>Signing in will no longer ask for a code from your authenticator app.</AlertDialog.Description>
			</AlertDialog.Header>
			<AlertDialog.Footer>
				<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
				<Button variant="destructive" onclick={() => void turnOffTwoFactor()}>Turn off</Button>
			</AlertDialog.Footer>
		</AlertDialog.Content>
	</AlertDialog.Root>
{/if}

<AlertDialog.Root
	open={leaving !== undefined}
	onOpenChange={(open) => {
		if (!open) leaving = undefined;
	}}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>Discard unsaved changes?</AlertDialog.Title>
			<AlertDialog.Description>Your profile has changes that are not saved.</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>Keep editing</AlertDialog.Cancel>
			<Button variant="destructive" onclick={discardAndLeave}>Discard</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
