// What the share dialog shows and changes (PLAN D15, D41, D86): who is in a world, its invite
// links, its public link and its listing in the gallery, read when the dialog opens and again after
// every change.
import type { Role } from '@map/sync';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NAME_REFUSED, writeDisplayName } from '../account/settings.svelte';
import { galleryRefusal } from '../gallery/refusals';
import {
	cancelEmailInvite,
	cloudWorldDescription,
	describeCloudWorld,
	type EmailInvite,
	emailInvites,
	type InviteRole,
	inviteLinks,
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

const FAILED = 'That did not work. Try again.';
/** Making someone an editor, refused at the owner's limit. */
export const AT_EDITOR_LIMIT =
	'This world has as many editors as your plan allows. Make one a viewer first.';

export class WorldSharing {
	people = $state<WorldPerson[]>([]);
	links = $state<Record<InviteRole, string> | undefined>(undefined);
	sharing = $state<Sharing | undefined>(undefined);
	/** Invites sent by email and not yet taken, for the owner. */
	invited = $state<EmailInvite[]>([]);
	/** What the world's card in the gallery says of it, for the owner. */
	description = $state('');
	busy = $state(false);
	error = $state<string | undefined>(undefined);

	constructor(
		private readonly client: SupabaseClient,
		readonly worldId: string,
		/** The person looking, and their role: only an owner reads links and changes sharing. */
		readonly role: Role,
	) {}

	get isOwner(): boolean {
		return this.role === 'owner';
	}

	async load(): Promise<void> {
		await this.run(() => this.reload());
	}

	setRole(userId: string, role: Role): Promise<void> {
		return this.change(() => setMemberRole(this.client, this.worldId, userId, role));
	}

	/** The owner removes someone else. */
	remove(userId: string): Promise<void> {
		return this.change(() => removeMember(this.client, this.worldId, userId));
	}

	/** Leaves the world; true once left. There is nothing to read again of a world one has left. */
	async leave(selfId: string): Promise<boolean> {
		let left = false;
		await this.run(async () => {
			await removeMember(this.client, this.worldId, selfId);
			left = true;
		});
		return left;
	}

	renewInvite(role: InviteRole): Promise<void> {
		return this.change(() => renewInviteLink(this.client, this.worldId, role));
	}

	setVisibility(visibility: Visibility): Promise<void> {
		return this.change(() => setVisibility(this.client, this.worldId, visibility));
	}

	renewPublicLink(): Promise<void> {
		return this.change(() => renewPublicLink(this.client, this.worldId));
	}

	/**
	 * Lists the world in the gallery: the owner's display name first, where they changed it here,
	 * as its card will carry it, then its description, then the listing itself.
	 */
	list(owner: { id: string; name?: string }, description: string): Promise<void> {
		return this.change(async () => {
			const written =
				owner.name === undefined
					? 'saved'
					: await writeDisplayName(this.client, owner.id, owner.name);
			if (written === 'failed') throw new Error('The display name was not saved');
			if (written !== 'saved') throw new ShownError(NAME_REFUSED[written]);
			await describeCloudWorld(this.client, this.worldId, description);
			await setVisibility(this.client, this.worldId, 'listed');
		});
	}

	describe(description: string): Promise<void> {
		return this.change(() => describeCloudWorld(this.client, this.worldId, description));
	}

	/** Sends an invite by email; true once sent. */
	async invite(email: string, role: InviteRole): Promise<boolean> {
		let sent = false;
		await this.change(async () => {
			await sendEmailInvite(this.worldId, email, role);
			sent = true;
		});
		return sent;
	}

	cancelInvite(email: string): Promise<void> {
		return this.change(() => cancelEmailInvite(this.client, this.worldId, email));
	}

	private async change(apply: () => Promise<unknown>) {
		await this.run(async () => {
			await apply();
			await this.reload();
		});
	}

	private async reload() {
		this.people = await worldPeople(this.client, this.worldId);
		if (!this.isOwner) return;
		[this.links, this.sharing, this.invited, this.description] = await Promise.all([
			inviteLinks(this.client, this.worldId),
			worldSharing(this.client, this.worldId),
			emailInvites(this.client, this.worldId),
			cloudWorldDescription(this.client, this.worldId),
		]);
	}

	private async run(work: () => Promise<void>) {
		this.busy = true;
		this.error = undefined;
		try {
			await work();
		} catch (error) {
			if (error instanceof ShownError) this.error = error.message;
			else if (limitReached(error) === 'maxEditors') this.error = AT_EDITOR_LIMIT;
			else this.error = galleryRefusal(error) ?? FAILED;
		} finally {
			this.busy = false;
		}
	}
}
