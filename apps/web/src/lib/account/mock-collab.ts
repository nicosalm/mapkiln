import { type Mark, MOCK_ACCOUNT } from './mock-account';

/**
 * Whether the parts M5 brings to the editor and the worlds page are drawn as mocks: sharing,
 * presence, connection notices, view-only and the guest's offer. Each is outlined in red and
 * changes nothing. Off, the editor is as it is today.
 */
export const MOCK_M5 = true;

export type Role = 'owner' | 'editor' | 'viewer';

export interface MockPerson {
	name: string;
	photo?: string;
	role: Role;
	marks: readonly Mark[];
	/** Where their pointer stands over the canvas, as shares of its width and height. */
	pointer?: { x: number; y: number };
}

/** The people in a mock world: the signed-in owner and two others, invented for the mock. */
export const MOCK_PEOPLE: readonly MockPerson[] = [
	{
		name: MOCK_ACCOUNT?.name ?? 'You',
		photo: MOCK_ACCOUNT?.photo,
		role: 'owner',
		marks: MOCK_ACCOUNT?.marks ?? [],
	},
	{ name: 'Alex Moreno', role: 'editor', marks: [], pointer: { x: 0.62, y: 0.44 } },
	{ name: 'Sam Lee', role: 'viewer', marks: ['founder'] },
];

export const ROLE_LABELS: Record<Role, string> = {
	owner: 'Owner',
	editor: 'Can edit',
	viewer: 'Can view',
};

/** A world's share setting (PLAN D41, D86). */
export type Visibility = 'private' | 'link' | 'listed';

export const VISIBILITY_LABELS: Record<Visibility, string> = {
	private: 'Only people invited',
	link: 'Anyone with the link can view',
	listed: 'Listed in the gallery',
};

/** The connection and account notices the editor will show, each previewed on its own. */
export const MOCK_NOTICES = [
	'none',
	'offline',
	'idle',
	'refused',
	'update',
	'viewer',
	'guest',
] as const;
export type MockNotice = (typeof MOCK_NOTICES)[number];
export const NOTICE_LABELS: Record<MockNotice, string> = {
	none: 'None',
	offline: 'Offline',
	idle: 'Idle tab',
	refused: 'Refused edits',
	update: 'New version',
	viewer: 'View only',
	guest: 'Guest offer',
};
