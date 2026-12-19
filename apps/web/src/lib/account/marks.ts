/** A mark on an avatar (PLAN D91): staff, from the admins' config, so a staff member's word reads as official. */
export type Mark = 'staff';

export const MARKS: readonly Mark[] = ['staff'];

export function isMark(value: unknown): value is Mark {
	return MARKS.some((mark) => mark === value);
}

/** The one mark an avatar shows, if any. */
export function markOf(staff: boolean): Mark | undefined {
	return staff ? 'staff' : undefined;
}

export function shownMark(marks: readonly Mark[]): Mark | undefined {
	return markOf(marks.includes('staff'));
}

export const MARK_LABELS: Record<Mark, string> = { staff: 'MapKiln staff' };
