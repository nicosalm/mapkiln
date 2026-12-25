// Whether a picture a browser already has is sent to it again.
import type { APIRequestContext } from '@playwright/test';

const NOT_MODIFIED = 304;

/** Asks for a picture as a browser that has it does once its day is over; whether it is told that what it has still stands. */
export async function stillStands(request: APIRequestContext, address: string): Promise<boolean> {
	const { etag } = (await request.get(address)).headers();
	if (!etag) return false;
	const again = await request.get(address, { headers: { 'if-none-match': etag } });
	return again.status() === NOT_MODIFIED;
}
