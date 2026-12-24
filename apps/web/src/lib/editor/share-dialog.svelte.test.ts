import '../../routes/layout.css';
import axe from 'axe-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { accountSession } from '../account/session.svelte';
import { notify } from '../notify';
import PagePart from '../testing/page-part.svelte';
import type { WorldSharing } from '../worlds/sharing.svelte';
import { WorldMarks } from '../worlds/world-marks.svelte';
import ShareDialog from './share-dialog.svelte';

const PEOPLE = [
	{ userId: 'me', role: 'owner' as const, name: 'Ada Lane', username: 'ada_lane' },
	{ userId: 'bo', role: 'editor' as const, name: 'Bo Reyes', username: 'bo' },
	{ userId: 'cy', role: 'viewer' as const, username: 'cy' },
];

function fakeSharing(
	role: 'owner' | 'editor',
	visibility: 'private' | 'link' | 'listed' = 'private',
) {
	return {
		worldId: 'w1',
		role,
		isOwner: role === 'owner',
		people: PEOPLE,
		inviteToken: role === 'owner' ? 'edit-token' : undefined,
		sharing:
			role === 'owner'
				? {
						visibility,
						publicToken: visibility === 'link' ? 'public-token' : undefined,
						takedownReason: undefined as string | undefined,
						takedownForCopyright: undefined as true | undefined,
					}
				: undefined,
		invited: role === 'owner' ? [{ email: 'cy@example.com', role: 'viewer' as const }] : [],
		description: visibility === 'listed' ? 'Islands in a cold sea.' : '',
		busy: false,
		error: undefined as string | undefined,
		invite: vi.fn(async () => true),
		cancelInvite: vi.fn(async () => true),
		load: vi.fn(async () => {}),
		setRole: vi.fn(async () => true),
		remove: vi.fn(async () => true),
		leave: vi.fn(async () => true),
		renewInvite: vi.fn(async () => true),
		setVisibility: vi.fn(async () => true),
		renewPublicLink: vi.fn(async () => true),
		list: vi.fn(async () => true),
		describe: vi.fn(async () => true),
	};
}

/** The owner signed in, as the listing step reads their display name. */
function signedInAsOwner() {
	accountSession.account = {
		id: 'me',
		name: 'Ada Lane',
		displayName: 'Ada Lane',
		createdAt: '2026-11-01T00:00:00Z',
	};
	onTestFinished(() => {
		accountSession.account = undefined;
	});
}

async function shown(
	sharing: ReturnType<typeof fakeSharing>,
	selfId = 'me',
	onleft = vi.fn(),
	marks?: WorldMarks,
) {
	const target = document.body.appendChild(document.createElement('main'));
	onTestFinished(() => {
		target.remove();
	});
	await render(PagePart, {
		target,
		props: {
			component: ShareDialog,
			props: {
				open: true,
				worldName: 'Aldmere',
				sharing: sharing as unknown as WorldSharing,
				marks,
				selfId,
				onleft,
			},
		},
	});
	await expect.element(page.getByRole('dialog')).toBeVisible();
	await Promise.all(document.getAnimations().map((animation) => animation.finished));
	return onleft;
}

describe('share dialog', () => {
	it('shows the owner everyone with their usernames, the invite link and the visibility, and passes axe', async () => {
		const sharing = fakeSharing('owner', 'link');
		await shown(sharing);
		expect(sharing.load).toHaveBeenCalled();
		const people = page.getByRole('list', { name: 'Members' });
		await expect.element(people.getByText(/Ada Lane/)).toBeVisible();
		await expect.element(people.getByText('@ada_lane')).toBeVisible();
		await expect.element(people.getByText('Unnamed user')).toBeVisible();
		await expect
			.element(page.getByLabelText('Invite link'))
			.toHaveValue(`${location.origin}/join#edit-token`);
		await expect
			.element(page.getByLabelText('Public link'))
			.toHaveValue(`${location.origin}/w/w1#view=public-token`);
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	// Regression: Share also listed an invite link for viewing. It required an account, and people
	// could copy it instead of the public link.
	it('offers one link for editing and one for viewing, and says that viewers can read descriptions', async () => {
		await shown(fakeSharing('owner', 'link'));
		await expect.element(page.getByLabelText('Public link')).toBeVisible();
		const links = [...document.querySelectorAll<HTMLInputElement>('input[readonly]')];
		expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
			'Invite link',
			'Public link',
		]);
		await expect
			.element(page.getByText(/can view this world and the descriptions of its places/))
			.toBeVisible();
	});

	it('asks an owner for a display name until one is saved', async () => {
		signedInAsOwner();
		const named = accountSession.account;
		if (named) accountSession.account = { ...named, displayName: 'Mapmaker' };
		await shown(fakeSharing('owner'));
		await expect.element(page.getByLabelText('Display name')).toBeVisible();
		if (named) accountSession.account = named;
		await expect.element(page.getByLabelText('Display name')).not.toBeInTheDocument();
	});

	// Regression: the reason for a refused listing appeared below the visible part of the dialog.
	it('brings an error into view', async () => {
		signedInAsOwner();
		const sharing = fakeSharing('owner', 'listed');
		sharing.people = Array.from({ length: 20 }, (_, index) => ({
			userId: `p${index}`,
			role: 'editor' as const,
			name: `Person ${index}`,
			username: `person_${index}`,
		}));
		sharing.error = 'Could not reset the link. Try again.';
		await shown(sharing);
		const dialog = page.getByRole('dialog').element().getBoundingClientRect();
		const alert = page.getByRole('alert').element().getBoundingClientRect();
		expect(alert.bottom).toBeLessThanOrEqual(dialog.bottom);
	});

	// Regression: an account signed up by email starts as Mapmaker, and two of them had one label.
	it('tells apart two members of one name by their usernames', async () => {
		const sharing = fakeSharing('owner');
		sharing.people = [
			...PEOPLE,
			{ userId: 'dee', role: 'editor' as const, name: 'Bo Reyes', username: 'bo_reyes2' },
		];
		await shown(sharing);
		await expect
			.element(page.getByRole('button', { name: 'Can edit, change for Bo Reyes (@bo)' }))
			.toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Can edit, change for Bo Reyes (@bo_reyes2)' }))
			.toBeVisible();
	});

	// Regression: the space before it was trimmed, and the name ran into it: "Ada Lane(you)".
	it('sets "(you)" a space after one’s own name, and beside no one else’s', async () => {
		await shown(fakeSharing('owner'));
		const people = page.getByRole('list', { name: 'Members' });
		expect(people.getByText(/^Ada Lane/).element().textContent).toBe('Ada Lane (you)');
		expect(people.getByText(/^Bo Reyes/).element().textContent).toBe('Bo Reyes');
	});

	it('marks each person’s avatar, and names the mark in its tooltip', async () => {
		const answer = {
			people: [{ id: 'me' }, { id: 'bo', mark: 'staff' }, { id: 'cy' }],
		};
		const send = vi.fn(async () => new Response(JSON.stringify(answer)));
		await shown(fakeSharing('editor'), 'bo', vi.fn(), new WorldMarks('w1', send));
		const people = page.getByRole('list', { name: 'Members' });
		const staff = people.getByRole('img', { name: 'MapKiln staff' });
		await expect.element(staff).toBeVisible();
		expect(people.getByRole('img').elements()).toHaveLength(1);
		expect(send).toHaveBeenCalledOnce();
		await staff.hover();
		await expect.element(page.getByText('MapKiln staff').first()).toBeVisible();
		const options = { rules: { region: { enabled: false } } };
		expect((await axe.run(document.body, options)).violations).toEqual([]);
	});

	it('changes a role and removes someone from each person’s menu, by keyboard', async () => {
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByRole('button', { name: 'Can edit, change for Bo Reyes (@bo)' }).click();
		await page.getByRole('menuitemradio', { name: 'Can view' }).click();
		expect(sharing.setRole).toHaveBeenCalledWith('bo', 'viewer');
		await page.getByRole('button', { name: 'Can edit, change for Bo Reyes (@bo)' }).click();
		await expect.element(page.getByRole('menu')).toBeVisible();
		// Into the menu, then down past the second role to Remove, and choose it.
		await userEvent.keyboard('{ArrowDown}');
		await expect.poll(() => document.activeElement?.getAttribute('role')).toBe('menuitemradio');
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		await expect
			.poll(() => document.activeElement?.textContent?.trim())
			.toBe('Remove from this world');
		await userEvent.keyboard('{Enter}');
		expect(sharing.remove).toHaveBeenCalledWith('bo');
	});

	it('makes a link new, and opens the world to its link', async () => {
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByRole('button', { name: 'Reset link' }).first().click();
		expect(sharing.renewInvite).toHaveBeenCalledOnce();
		await page.getByRole('radio', { name: 'Link' }).click();
		expect(sharing.setVisibility).toHaveBeenCalledWith('link');
	});

	// Regression: a link reset ended the old link with no word but a token changing in its field.
	it('says a link was reset once it is, and nothing where it was not', async () => {
		const said = vi.spyOn(notify, 'success').mockImplementation(() => 0);
		onTestFinished(() => {
			said.mockRestore();
		});
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByRole('button', { name: 'Reset link' }).first().click();
		await vi.waitFor(() => expect(said).toHaveBeenCalledExactlyOnceWith('Link reset'));
		sharing.renewInvite.mockResolvedValueOnce(false);
		await page.getByRole('button', { name: 'Reset link' }).first().click();
		await vi.waitFor(() => expect(sharing.renewInvite).toHaveBeenCalledTimes(2));
		expect(said).toHaveBeenCalledOnce();
	});

	// Regression: a visibility the world did not take was still shown as chosen.
	it('shows the visibility the world has where a change to it was refused', async () => {
		const sharing = fakeSharing('owner');
		sharing.setVisibility.mockResolvedValueOnce(false);
		await shown(sharing);
		await page.getByRole('radio', { name: 'Link' }).click();
		await vi.waitFor(() => expect(sharing.setVisibility).toHaveBeenCalledWith('link'));
		await expect.element(page.getByRole('radio', { name: 'Private' })).toBeChecked();
		await expect.element(page.getByRole('radio', { name: 'Link' })).not.toBeChecked();
	});

	it('lists the world in the gallery only once its card’s name and description are shown, passing axe', async () => {
		signedInAsOwner();
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByRole('radio', { name: 'Gallery' }).click();
		expect(sharing.setVisibility).not.toHaveBeenCalled();
		const listing = page.getByRole('form', { name: 'List in the gallery' });
		await expect.element(listing.getByLabelText('Your display name')).toHaveValue('Ada Lane');
		expect(
			(await axe.run(document.body, { rules: { region: { enabled: false } } })).violations,
		).toEqual([]);
		await listing.getByLabelText('Description').fill('Islands in a cold sea.');
		await listing.getByRole('button', { name: 'List in gallery' }).click();
		expect(sharing.list).toHaveBeenCalledWith(
			{ id: 'me', name: undefined },
			'Islands in a cold sea.',
		);
	});

	it('tells a new account when it can list a world, in place of the form', async () => {
		signedInAsOwner();
		const { account } = accountSession;
		if (account) accountSession.account = { ...account, createdAt: new Date().toISOString() };
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByRole('radio', { name: 'Gallery' }).click();
		await expect
			.poll(() => page.getByRole('status').element().textContent)
			.toMatch(
				/at least 3 days old to list worlds in the gallery\. You will be able to list this world on .+ at .+\./,
			);
		await expect
			.element(page.getByRole('form', { name: 'List in the gallery' }))
			.not.toBeInTheDocument();
		expect(sharing.setVisibility).not.toHaveBeenCalled();
	});

	it('takes a display name changed there with the listing, and Cancel lists nothing', async () => {
		signedInAsOwner();
		const sharing = fakeSharing('owner');
		await shown(sharing);
		const listing = page.getByRole('form', { name: 'List in the gallery' });
		await page.getByRole('radio', { name: 'Gallery' }).click();
		await listing.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(listing).not.toBeInTheDocument();
		await page.getByRole('radio', { name: 'Gallery' }).click();
		await page.getByLabelText('Your display name').fill('Ada of the Isles');
		await page.getByRole('button', { name: 'List in gallery' }).click();
		expect(sharing.list).toHaveBeenCalledWith({ id: 'me', name: 'Ada of the Isles' }, '');
	});

	// Regression: Gallery pressed and the dialog closed with nothing listed, it opened again with
	// Gallery chosen, as if the world were in the gallery.
	it('forgets a listing that was not gone through with once it is closed', async () => {
		signedInAsOwner();
		const sharing = fakeSharing('owner');
		const target = document.body.appendChild(document.createElement('main'));
		onTestFinished(() => {
			target.remove();
		});
		const props = {
			worldName: 'Aldmere',
			sharing: sharing as unknown as WorldSharing,
			selfId: 'me',
			onleft: vi.fn(),
		};
		const screen = await render(PagePart, {
			target,
			props: { component: ShareDialog, props: { ...props, open: true } },
		});
		const listing = page.getByRole('form', { name: 'List in the gallery' });
		await page.getByRole('radio', { name: 'Gallery' }).click();
		await expect.element(listing).toBeVisible();
		await page.getByRole('button', { name: 'Close' }).click();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await screen.rerender({ component: ShareDialog, props: { ...props, open: false } });
		await screen.rerender({ component: ShareDialog, props: { ...props, open: true } });
		await expect.element(page.getByRole('radio', { name: 'Private' })).toBeChecked();
		await expect.element(listing).not.toBeInTheDocument();
		expect(sharing.list).not.toHaveBeenCalled();
	});

	it('gives a listed world’s address to copy, and saves its description once changed, closing its form alone', async () => {
		const sharing = fakeSharing('owner', 'listed');
		let saved: () => void = () => {};
		sharing.describe = vi.fn(
			() => new Promise<boolean>((resolve) => (saved = () => resolve(true))),
		);
		await shown(sharing);
		await expect.element(page.getByLabelText('World link')).toHaveValue(`${location.origin}/w/w1`);
		const edit = page.getByRole('button', { name: 'Edit description' });
		await expect.element(page.getByText('Islands in a cold sea.')).toBeVisible();
		await edit.click();
		const field = page.getByLabelText('Description', { exact: true });
		await field.fill('Another sea.');
		await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
		await expect.element(edit).toHaveFocus();
		await edit.click();
		await expect.element(field).toHaveValue('Islands in a cold sea.');
		const save = page.getByRole('button', { name: 'Save' });
		await expect.element(save).toBeDisabled();
		await field.fill('Islands in a colder sea.');
		await save.click();
		expect(sharing.describe).toHaveBeenCalledWith('Islands in a colder sea.');
		await expect.element(page.getByRole('button', { name: 'Saving...' })).toBeVisible();
		saved();
		// Save closes the form it belongs to, and leaves Share open.
		await expect.element(field).not.toBeInTheDocument();
		await expect.element(edit).toHaveFocus();
		await expect.element(page.getByLabelText('World link')).toBeVisible();
	});

	it('says why a world taken down stays private, its sharing shut', async () => {
		const sharing = fakeSharing('owner');
		sharing.sharing = {
			visibility: 'private',
			publicToken: undefined,
			takedownReason: 'Hateful names',
			takedownForCopyright: undefined,
		};
		await shown(sharing);
		await expect
			.element(
				page.getByText('MapKiln staff took this world down: Hateful names.', { exact: false }),
			)
			.toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'Gallery' })).toBeDisabled();
		expect(page.getByRole('link', { name: /counter-notice/ }).elements()).toEqual([]);
	});

	it('leads from a takedown for copyright to the form that answers it', async () => {
		const sharing = fakeSharing('owner');
		sharing.sharing = {
			visibility: 'private',
			publicToken: undefined,
			takedownReason: 'A notice says its coast copies the Atlas of Holt',
			takedownForCopyright: true,
		};
		await shown(sharing);
		await expect
			.element(page.getByRole('link', { name: 'Answer it with a counter-notice' }))
			.toHaveAttribute('href', '/copyright#counter');
	});

	it('shows anyone else who is in it, and lets them leave, with no links', async () => {
		const sharing = fakeSharing('editor');
		const onleft = await shown(sharing, 'bo');
		expect(page.getByLabelText(/Invite link/).elements()).toEqual([]);
		expect(page.getByRole('button', { name: /change for/ }).elements()).toEqual([]);
		await page.getByRole('button', { name: 'Leave' }).click();
		expect(sharing.leave).toHaveBeenCalledWith('bo');
		await vi.waitFor(() => expect(onleft).toHaveBeenCalled());
	});

	it('invites by email in a role, and cancels an invite still waiting', async () => {
		const sharing = fakeSharing('owner');
		await shown(sharing);
		await page.getByLabelText('Email address to invite').fill('bo@example.com');
		await page.getByRole('dialog').getByRole('radio', { name: 'Can view' }).click();
		await page.getByRole('button', { name: 'Invite', exact: true }).click();
		expect(sharing.invite).toHaveBeenCalledWith('bo@example.com', 'viewer');
		await expect.element(page.getByLabelText('Email address to invite')).toHaveValue('');
		const waiting = page.getByRole('list', { name: 'Invited by email' });
		await expect.element(waiting.getByText('cy@example.com')).toBeVisible();
		await waiting.getByRole('button', { name: 'Cancel' }).click();
		expect(sharing.cancelInvite).toHaveBeenCalledWith('cy@example.com');
	});
});
