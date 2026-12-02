import nico from '../assets/about/nico-480.webp';

/** A mark on an avatar (PLAN D91): staff from the admins' config, founder from the entitlements. */
export type Mark = 'staff' | 'founder';

export interface MockAccount {
	name: string;
	photo: string;
	email: string;
	karma: number;
	/** When the profile was made (`profiles.created_at`, DATA_MODEL §5), as an ISO date. */
	createdAt: string;
	marks: readonly Mark[];
}

/**
 * Who the site shows as signed in until accounts exist (PLAN M5): Nico, so the account menu, the
 * marks and the account page can be seen where they will stand. Every part drawn from it is
 * outlined in red as a mock. Set to `undefined` to see the site as a guest does.
 */
export const MOCK_ACCOUNT: MockAccount | undefined = {
	name: 'Nico Salm',
	photo: nico,
	email: 'you@example.com',
	karma: 128,
	createdAt: '2026-11-23',
	marks: ['staff', 'founder'],
};

/** An avatar shows one mark, staff before founder, so a staff member's word reads as official (D91). */
export function shownMark(marks: readonly Mark[]): Mark | undefined {
	return marks.includes('staff') ? 'staff' : marks.includes('founder') ? 'founder' : undefined;
}

/** How long ago an account was made, in plain words: "Joined November 2026". */
export function joinedLabel(createdAt: string): string {
	const date = new Date(`${createdAt}T00:00:00Z`);
	return `Joined ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
}

export const MARK_LABELS: Record<Mark, string> = { staff: 'MapKiln staff', founder: 'Founder' };
