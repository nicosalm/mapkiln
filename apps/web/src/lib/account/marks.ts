/** A mark on an avatar (PLAN D91): staff from the admins' config, founder from the entitlements. */
export type Mark = 'staff' | 'founder';

export const MARKS: readonly Mark[] = ['staff', 'founder'];

/** The product a founder's row names (PLAN D87, `private.founder_product()`): its holder's mark. */
export const FOUNDER_PRODUCT = 'founder_lifetime';

export function isMark(value: unknown): value is Mark {
	return MARKS.some((mark) => mark === value);
}

/** An avatar shows one mark, staff before founder, so a staff member's word reads as official (D91). */
export function markOf(staff: boolean, founder: boolean): Mark | undefined {
	return staff ? 'staff' : founder ? 'founder' : undefined;
}

export function shownMark(marks: readonly Mark[]): Mark | undefined {
	return markOf(marks.includes('staff'), marks.includes('founder'));
}

export const MARK_LABELS: Record<Mark, string> = { staff: 'MapKiln staff', founder: 'Founder' };
