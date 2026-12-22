// Which of this browser's copies of cloud worlds their rooms have all of. A copy may be the only
// place an edit is, so it is marked stored only once the room says so, and the mark goes the
// moment another edit is made. Signing out clears no copy without the mark (`cloud-copies.ts`).
import type { RoomState } from '@map/sync';
import { z } from 'zod';
import { kept } from '../kept';

const STORED_PREFIX = 'mapkiln:stored:';
const storedMark = (worldId: string) => kept(`${STORED_PREFIX}${worldId}`, z.literal(true));

/** Marks a world's copy as one its room has all of. */
export function noteStored(worldId: string): void {
	storedMark(worldId).keep(true);
}

/** Takes the mark off: an edit was made that the room may not have, or the copy is gone. */
export function forgetStored(worldId: string): void {
	storedMark(worldId).forget();
}

/** Whether a world's copy may hold edits its room has not kept: every copy not known to be stored. */
export function mayHoldUnsent(worldId: string): boolean {
	return storedMark(worldId).read() === undefined;
}

/**
 * Follows one connection to a world's room. A copy is marked stored only once the room has stored
 * what this connection sent it: a room asks every client for its edits on connecting, so edits
 * from an earlier visit are in that answer.
 */
export function unsentTracker(worldId: string): (state: RoomState) => void {
	let sent = false;
	return (state) => {
		if (state.unsaved) {
			sent = true;
			forgetStored(worldId);
		} else if (sent && state.synced && state.connection === 'online') {
			noteStored(worldId);
		}
	};
}
