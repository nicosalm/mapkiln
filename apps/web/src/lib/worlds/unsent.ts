// Which of this browser's copies of cloud worlds may hold edits their rooms have not kept. A
// copy is the only place such edits are, so it is marked the moment one is made and until the
// room says it stored them, and signing out clears no marked copy (`cloud-copies.ts`).
import type { RoomState } from '@map/sync';

const UNSENT_PREFIX = 'mapkiln:unsent:';
const MARK = '1';

/** Marks a world's copy as holding edits its room may not have. */
export function noteUnsent(worldId: string): void {
	try {
		localStorage.setItem(`${UNSENT_PREFIX}${worldId}`, MARK);
	} catch {
		// Without storage nothing is marked, and `mayHoldUnsent` then keeps every copy.
	}
}

/** Takes the mark off: the room has all of the copy, or the copy is gone. */
export function forgetUnsent(worldId: string): void {
	try {
		localStorage.removeItem(`${UNSENT_PREFIX}${worldId}`);
	} catch {
		// As above.
	}
}

/** Whether a world's copy may hold edits its room has not kept: every copy, where the browser cannot say. */
export function mayHoldUnsent(worldId: string): boolean {
	try {
		return localStorage.getItem(`${UNSENT_PREFIX}${worldId}`) !== null;
	} catch {
		return true;
	}
}

/**
 * Follows one connection to a world's room. The mark goes only once the room has stored what
 * this connection sent it: a room asks every client for its edits on connecting, so a copy
 * marked in an earlier visit stays marked until this one's answer is stored.
 */
export function unsentTracker(worldId: string): (state: RoomState) => void {
	let sent = false;
	return (state) => {
		if (state.unsaved) {
			sent = true;
			noteUnsent(worldId);
		} else if (sent && state.synced && state.connection === 'online') {
			forgetUnsent(worldId);
		}
	};
}
