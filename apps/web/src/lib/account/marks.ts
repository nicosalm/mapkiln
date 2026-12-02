/** A mark on an avatar (PLAN D91): staff from the admins' config, founder from the entitlements. */
export type Mark = 'staff' | 'founder';

/** An avatar shows one mark, staff before founder, so a staff member's word reads as official (D91). */
export function shownMark(marks: readonly Mark[]): Mark | undefined {
	return marks.includes('staff') ? 'staff' : marks.includes('founder') ? 'founder' : undefined;
}

export const MARK_LABELS: Record<Mark, string> = { staff: 'MapKiln staff', founder: 'Founder' };
