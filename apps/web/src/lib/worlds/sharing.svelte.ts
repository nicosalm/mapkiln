// What the share dialog shows and changes (PLAN D15, D41, D86): who is in a world, its invite
// links, its public link and its listing in the gallery, read when the dialog opens and again after
// every change.
import type { Role } from '@map/sync';
import { NAME_REFUSED, writeDisplayName } from '../account/settings.svelte';
import { couldNot } from '../failures';
import { galleryRefusal } from '../gallery/refusals';
import type { Supabase } from '../supabase/types';
import {
	cancelEmailInvite,
	cloudWorldDescription,
	describeCloudWorld,
	type EmailInvite,
	emailInvites,
	type InviteRole,
	inviteLinkToken,
	limitReached,
	removeMember,
	renewInviteLink,
	renewPublicLink,
	type Sharing,
	ShownError,
	sendEmailInvite,
	setMemberRole,
	setVisibility,
	type Visibility,
	type WorldPerson,
	worldPeople,
	worldSharing,
} from './cloud';

/** Making someone an editor, refused at the owner's limit. */
export const AT_EDITOR_LIMIT =
	'This world has reached your plan’s editor limit. Make an editor a viewer first.';

export class WorldSharing {
	people = $state<WorldPerson[]>([]);
	/** The token of the invite link, for the owner. */
	inviteToken = $state<string | undefined>(undefined);
	sharing = $state<Sharing | undefined>(undefined);
	/** Invites sent by email and not yet taken, for the owner. */
	invited = $state<EmailInvite[]>([]);
	/** What the world's card in the gallery says of it, for the owner. */
	description = $state('');
	busy = $state(false);
	error = $state<string | undefined>(undefined);

	constructor(
		private readonly client: Supabase,
		readonly worldId: string,
		/** The person looking, and their role: only an owner reads links and changes sharing. */
		readonly role: Role,
	) {}

	get isOwner(): boolean {
		return this.role === 'owner';
	}

	async load(): Promise<void> {
		await this.run(() => this.reload(), couldNot('load the sharing settings'));
	}

	setRole(userId: string, role: Role): Promise<boolean> {
		return this.change(
			() => setMemberRole(this.client, this.worldId, userId, role),
			couldNot('change the role'),
		);
	}

	/** The owner removes someone else. */
	remove(userId: string): Promise<boolean> {
		return this.change(
			() => removeMember(this.client, this.worldId, userId),
			couldNot('remove the member'),
		);
	}

	/** Leaves the world; true once left. There is nothing to read again of a world one has left. */
	async leave(selfId: string): Promise<boolean> {
		let left = false;
		await this.run(async () => {
			await removeMember(this.client, this.worldId, selfId);
			left = true;
		}, couldNot('leave the world'));
		return left;
	}

	renewInvite(): Promise<boolean> {
		return this.change(
			() => renewInviteLink(this.client, this.worldId),
			couldNot('reset the link'),
		);
	}

	setVisibility(visibility: Visibility): Promise<boolean> {
		return this.change(
			() => setVisibility(this.client, this.worldId, visibility),
			couldNot('change the visibility'),
		);
	}

	renewPublicLink(): Promise<boolean> {
		return this.change(
			() => renewPublicLink(this.client, this.worldId),
			couldNot('reset the link'),
		);
	}

	/**
	 * Lists the world in the gallery: the owner's display name first, where they changed it here,
	 * as its card will carry it, then its description, then the listing itself.
	 */
	list(owner: { id: string; name?: string }, description: string): Promise<boolean> {
		return this.change(async () => {
			const written =
				owner.name === undefined
					? 'saved'
					: await writeDisplayName(this.client, owner.id, owner.name);
			if (written === 'failed') throw new Error('The display name was not saved');
			if (written !== 'saved') throw new ShownError(NAME_REFUSED[written]);
			await describeCloudWorld(this.client, this.worldId, description);
			await setVisibility(this.client, this.worldId, 'listed');
		}, couldNot('list the world in the gallery'));
	}

	describe(description: string): Promise<boolean> {
		return this.change(
			() => describeCloudWorld(this.client, this.worldId, description),
			couldNot('save the description'),
		);
	}

	/** Sends an invite by email; true once sent. */
	async invite(email: string, role: InviteRole): Promise<boolean> {
		let sent = false;
		await this.change(async () => {
			await sendEmailInvite(this.worldId, email, role);
			sent = true;
		}, couldNot('send the invite'));
		return sent;
	}

	cancelInvite(email: string): Promise<boolean> {
		return this.change(
			() => cancelEmailInvite(this.client, this.worldId, email),
			couldNot('cancel the invite'),
		);
	}

	/**
	 * Makes a change and reads the world again; true where the change was made. A world that could
	 * not be read again keeps what was read before: the change was still made.
	 */
	private async change(apply: () => Promise<unknown>, failure: string): Promise<boolean> {
		let made = false;
		await this.run(async () => {
			await apply();
			made = true;
			await this.reload().catch((error: unknown) =>
				console.error('Reading the world’s sharing again failed', error),
			);
		}, failure);
		return made;
	}

	private async reload() {
		this.people = await worldPeople(this.client, this.worldId);
		if (!this.isOwner) return;
		[this.inviteToken, this.sharing, this.invited, this.description] = await Promise.all([
			inviteLinkToken(this.client, this.worldId),
			worldSharing(this.client, this.worldId),
			emailInvites(this.client, this.worldId),
			cloudWorldDescription(this.client, this.worldId),
		]);
	}

	/** Runs the work. If it fails, shows the server's reason when there is one, and `failure` otherwise. */
	private async run(work: () => Promise<void>, failure: string) {
		this.busy = true;
		this.error = undefined;
		try {
			await work();
		} catch (error) {
			if (error instanceof ShownError) this.error = error.message;
			else if (limitReached(error) === 'maxEditors') this.error = AT_EDITOR_LIMIT;
			else this.error = galleryRefusal(error) ?? failure;
		} finally {
			this.busy = false;
		}
	}
}
