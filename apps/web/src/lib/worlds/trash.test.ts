import { expect, it } from 'vitest';
import { TRASH_DAYS } from '../account/limits';
import { keptInTrashThrough } from './trash';

it('keeps a world in the trash for its days from when it was moved there', () => {
	const movedAt = Date.UTC(2026, 11, 2, 9);
	expect(new Date(keptInTrashThrough(movedAt)).toISOString()).toBe('2027-01-01T09:00:00.000Z');
	expect(TRASH_DAYS).toBe(30);
});
