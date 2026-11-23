import { relativeTime } from './relative-time';
import type { WorldSummary } from './world-list';

export interface BackupStatus {
	/** True when the world has changes that no downloaded backup contains. */
	stale: boolean;
	label: string;
}

/** Guest worlds live only in this browser, so each card says whether a backup covers it. */
export function backupStatus(world: WorldSummary, now: number): BackupStatus {
	if (world.backedUpAt === undefined) return { stale: true, label: 'No backup yet' };
	const when = relativeTime(world.backedUpAt, now);
	return world.updatedAt > world.backedUpAt
		? { stale: true, label: `Changed since backup ${when}` }
		: { stale: false, label: `Backed up ${when}` };
}
