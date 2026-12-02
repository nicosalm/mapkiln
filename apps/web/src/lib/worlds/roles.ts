import type { Role } from '@map/sync';

/** A role as the share dialog and the worlds page name it (PLAN D15). */
export const ROLE_LABELS: Record<Role, string> = {
	owner: 'Owner',
	editor: 'Can edit',
	viewer: 'Can view',
};
