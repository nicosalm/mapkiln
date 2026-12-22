// Clears this browser's copies of an account's worlds after it signs out. The code that does so is
// loaded only then, which fails offline or after a deploy, and a world open in another tab cannot
// be cleared yet. So the request is kept in the browser until it is done, and each page load
// tries again.
import { z } from 'zod';
import { kept } from '../kept';

const asked = kept('mapkiln:clear-copies', z.literal(true));

async function clear(): Promise<void> {
	try {
		const { clearCloudCopies } = await import('./cloud-copies');
		if (await clearCloudCopies()) asked.forget();
	} catch (error) {
		console.error('This browser’s copies of the account’s worlds could not be cleared', error);
	}
}

/** Clears the copies, and keeps trying on later page loads until every one is cleared. */
export async function clearCopies(): Promise<void> {
	asked.keep(true);
	await clear();
}

/** Finishes a clearing an earlier page could not. */
export async function resumeClearing(): Promise<void> {
	if (asked.read()) await clear();
}
