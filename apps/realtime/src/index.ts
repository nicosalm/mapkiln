// The realtime Worker: routes a world's WebSocket to its room. Credentials arrive inside the
// socket, in the client's first message, so the only thing read from the request is which world.

import { HttpStatus } from './http';
import { WORLD_ID_HEADER, WorldRoom } from './world-room';

export { WorldRoom };

const ROOM_PATH = /^\/world\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export default {
	async fetch(request, env): Promise<Response> {
		const worldId = ROOM_PATH.exec(new URL(request.url).pathname)?.[1];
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
