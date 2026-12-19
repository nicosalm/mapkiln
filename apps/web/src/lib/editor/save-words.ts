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
export type SavedWhere = keyof typeof SAVED_WORDS;

/**
 * A guest's world is saved in this browser. A cloud world is saved once its room has stored every
 * change, reached or not, and saved in this browser while changes wait to reach it; it is not
 * saved where the room refused them.
 */
export function savedWhere(room: RoomState | undefined): SavedWhere {
	if (!room) return 'here';
	if (room.rejection || room.connection === 'refused') return 'refused';
	return room.unsaved && room.connection !== 'online' ? 'here' : 'saved';
}
