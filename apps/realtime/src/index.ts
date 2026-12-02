// The realtime Worker: routes a world's WebSocket to its room. Credentials arrive inside the
// socket, in the client's first message, so the only thing read from the request is which world.

import { purgeBlobs } from './blobs';
import { HttpStatus, REFRESH_SECRET_HEADER } from './http';
import { WORLD_ID_HEADER, WorldRoom } from './world-room';

export { WorldRoom };

const WORLD_ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const ROOM_PATH = new RegExp(`^/world/${WORLD_ID}$`);
const REFRESH_PATH = new RegExp(`^/world/${WORLD_ID}/refresh$`);
const PURGE_PATH = new RegExp(`^/world/${WORLD_ID}/purge$`);

export default {
	async fetch(request, env): Promise<Response> {
		const path = new URL(request.url).pathname;
		const refreshed = REFRESH_PATH.exec(path)?.[1];
		if (refreshed) return fromPostgres(request, env, refreshed, (room) => room.refresh());
		const purged = PURGE_PATH.exec(path)?.[1];
		if (purged) {
			return fromPostgres(request, env, purged, async (room) => {
				await room.purge();
				await purgeBlobs(env.BLOBS, purged);
			});
		}
		const worldId = ROOM_PATH.exec(path)?.[1];
		if (!worldId) return new Response('Not found', { status: HttpStatus.notFound });
		if (request.headers.get('upgrade') !== 'websocket') {
			return new Response('Expected a WebSocket upgrade', { status: HttpStatus.upgradeRequired });
		}
		const origin = request.headers.get('origin');
		if (!origin || !allowedOrigins(env).has(origin)) {
			return new Response('Origin not allowed', { status: HttpStatus.forbidden });
		}
		const headers = new Headers(request.headers);
		headers.set(WORLD_ID_HEADER, worldId);
		return env.WORLD_ROOM.getByName(worldId).fetch(new Request(request, { headers }));
	},
} satisfies ExportedHandler<Env>;

function allowedOrigins(env: Env): Set<string> {
	return new Set(env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()));
}

/**
 * Passes word from Postgres to a world's room, when it comes with the shared secret: its sharing
 * changed (PLAN D15, D41), or the world was deleted for good (D38).
 */
async function fromPostgres(
	request: Request,
	env: Env,
	worldId: string,
	tell: (room: DurableObjectStub<WorldRoom>) => Promise<void>,
): Promise<Response> {
	const secret = env.ROOM_REFRESH_SECRET;
	if (
		request.method !== 'POST' ||
		!secret ||
		request.headers.get(REFRESH_SECRET_HEADER) !== secret
	) {
		return new Response('Not found', { status: HttpStatus.notFound });
	}
	await tell(env.WORLD_ROOM.getByName(worldId));
	return new Response(null, { status: HttpStatus.noContent });
}
