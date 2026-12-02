import type { Role } from '@map/sync';
import { type Mark, MOCK_ACCOUNT } from './mock-account';

/**
 * Whether version history (M6) is drawn as a mock in the editor: a panel from the bar, outlined
 * in red, that saves and restores nothing.
 */
export const MOCK_M5 = true;

export interface MockPerson {
	name: string;
	photo?: string;
	role: Role;
	marks: readonly Mark[];
}

/** The people the version history mock names as having made versions, invented for it. */
export const MOCK_PEOPLE: readonly MockPerson[] = [
	{
		name: MOCK_ACCOUNT?.name ?? 'You',
		photo: MOCK_ACCOUNT?.photo,
		role: 'owner',
		marks: MOCK_ACCOUNT?.marks ?? [],
	},
	{ name: 'Alex Moreno', role: 'editor', marks: [] },
	{ name: 'Sam Lee', role: 'viewer', marks: ['founder'] },
];
