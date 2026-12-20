// What the editor shows when a world fails to open.
import { NewerSchemaError } from '@map/doc';
import { NEWER_WORLD } from '../failures';
import { VersionMismatchError, WorldNotFoundError } from './worlds';

export const NOT_OPENED = 'Could not open this world. Reload the page to try again.';

export type OpenFailure = { status: 'missing' } | { status: 'error'; message: string };

/** Turns an error from opening a world into a missing state or a message for the user. */
export function openFailure(error: unknown): OpenFailure {
	if (error instanceof WorldNotFoundError) return { status: 'missing' };
	if (error instanceof NewerSchemaError) return { status: 'error', message: NEWER_WORLD };
	if (error instanceof VersionMismatchError) return { status: 'error', message: error.message };
	return { status: 'error', message: NOT_OPENED };
}
