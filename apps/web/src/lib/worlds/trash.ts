// The trash (PLAN D38): a cloud world its owner moved there stays for `TRASH_DAYS`, then Postgres
// deletes it for good, in its nightly run.
import { TRASH_DAYS } from '../account/limits';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The day a world moved to the trash at `deletedAt` is still kept through; it goes after it. */
export function keptInTrashThrough(deletedAt: number): number {
	return deletedAt + TRASH_DAYS * MS_PER_DAY;
}
