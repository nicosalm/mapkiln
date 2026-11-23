import { describe, expect, it } from 'vitest';
import { backupStatus } from './backup-status';

const HOUR_MS = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const world = { id: 'w', name: 'W', createdAt: NOW - 4 * HOUR_MS, updatedAt: NOW - 2 * HOUR_MS };

describe('backupStatus', () => {
	it('flags a world that was never backed up', () => {
		expect(backupStatus(world, NOW)).toEqual({ stale: true, label: 'No backup yet' });
	});

	it('is calm when the last backup covers every change', () => {
		const status = backupStatus({ ...world, backedUpAt: NOW - HOUR_MS }, NOW);
		expect(status).toEqual({ stale: false, label: 'Backed up 1 hour ago' });
	});

	it('flags changes made after the last backup', () => {
		const status = backupStatus({ ...world, backedUpAt: NOW - 3 * HOUR_MS }, NOW);
		expect(status).toEqual({ stale: true, label: 'Changed since backup 3 hours ago' });
	});
});
