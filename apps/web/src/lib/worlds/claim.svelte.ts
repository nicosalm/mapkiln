// Claiming a guest's worlds on signing in (PLAN D21, D99, D100): each world in this browser's
// guest list is made a cloud world under the id it already has, given what it lacks for sharing,
// and sent to its room. It leaves the guest list only once the room has stored all of it, so a
// claim cut short is taken up again on the next visit and nothing is lost on the way.
import { ensureLabelRecords, SCHEMA_VERSION } from '@map/doc';
import { RoomProvider, type RoomSocket, type RoomState, roomPath } from '@map/sync';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { accessToken, type CloudContext, createCloudWorld } from './cloud';
import { listWorlds, removeWorld } from './world-list';
import { DOC_PREFIX, fitWorldName } from './worlds';

export class Claims {
	/** Worlds still to send, with the one being sent. */
	remaining = $state(0);
	running = $state(false);
	/** Worlds that could not be sent this time and stay in this browser. */
	failed = $state(0);
	private listeners = new Set<() => void>();

	/** Called whenever a world has moved to the account. */
	onClaimed(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Sends every guest world in this browser to the account; a second call while running waits on the first. */
	async claimAll(cloud: CloudContext): Promise<void> {
		if (this.running) return;
		const worlds = await listWorlds();
		if (worlds.length === 0) return;
		this.running = true;
		this.failed = 0;
		this.remaining = worlds.length;
		try {
			for (const world of worlds) {
				const claimed = await claimWorld(cloud, world.id, world.name).catch(() => false);
				if (claimed) {
					await removeWorld(world.id);
					for (const listener of this.listeners) listener();
				} else {
					this.failed += 1;
				}
				this.remaining -= 1;
			}
		} finally {
			this.running = false;
		}
	}
}

export const claims = new Claims();

/** Makes one guest world a cloud world and sends it whole. True once the room has stored it all. */
async function claimWorld(cloud: CloudContext, id: string, name: string): Promise<boolean> {
	await createCloudWorld(cloud.client, id, fitWorldName(name));
	const doc = new Y.Doc();
	const persistence = new IndexeddbPersistence(`${DOC_PREFIX}${id}`, doc);
	await persistence.whenSynced;
	ensureLabelRecords(doc);
	const url = new URL(roomPath(id), cloud.realtimeUrl);
	const stored = await new Promise<boolean>((resolve) => {
		const provider = new RoomProvider({
			url: url.href,
			doc,
			schema: SCHEMA_VERSION,
			token: () => accessToken(cloud.client),
			createSocket: (address) => new WebSocket(address) as unknown as RoomSocket,
			onChange: (state: RoomState) => {
				const done = state.synced && !state.unsaved;
				const stopped = state.connection === 'refused' || state.rejection !== undefined;
				if (!done && !stopped) return;
				queueMicrotask(() => provider.destroy());
				resolve(done && !stopped);
			},
		});
	});
	await persistence.destroy();
	doc.destroy();
	return stored;
}
