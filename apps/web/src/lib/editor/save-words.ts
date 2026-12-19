// Where a world's changes are kept, in the words the save status and the Save key both use, so the
// two never disagree.
import type { RoomState } from '@map/sync';

const SAVED = 'Saved';
/** What is added to Saved where the changes are kept in this browser alone. */
export const KEPT_HERE = ' in this browser';

export const SAVED_WORDS = {
	refused: 'Not saved',
	saved: SAVED,
	here: `${SAVED}${KEPT_HERE}`,
} as const;

/**
 * Where a world's changes are known to be kept. A guest's world is saved in this browser. A cloud
 * world is saved once it is online with its room and the room has said it stored every change;
 * changes made while it is away are saved in this browser until they reach it. Otherwise it is
 * `reaching`: changes are on their way to the room, or it is away with none made and what the
 * room holds is not known until it is online again, and nothing is claimed. It is not saved where
 * the room refused its changes, or where this browser could not keep changes the room does not
 * yet hold.
 */
export type SavedWhere = keyof typeof SAVED_WORDS | 'reaching';

export function savedWhere(room: RoomState | undefined, keptHere = true): SavedWhere {
	const where = roomWhere(room);
	return keptHere || where === 'saved' ? where : 'refused';
}

function roomWhere(room: RoomState | undefined): SavedWhere {
	if (!room) return 'here';
	if (room.rejection || room.connection === 'refused') return 'refused';
	if (room.connection === 'online') return room.unsaved ? 'reaching' : 'saved';
	return room.unsaved ? 'here' : 'reaching';
}

/** What the Save key says once this browser holds every change: what is known, and no more. */
export function savedWords(where: SavedWhere): string {
	return SAVED_WORDS[where === 'reaching' ? 'here' : where];
}
