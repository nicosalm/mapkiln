// The realtime Worker: routes a world's WebSocket to its room. Credentials arrive inside the
// socket, in the client's first message, so the only thing read from the request is which world.

import { type ExpiredVersion, purgeBlobs, purgePhotos, purgeVersions } from './blobs';
import { reporting } from './error-reports';
import { healthAnswer } from './health';
import { HttpStatus, REFRESH_SECRET_HEADER } from './http';
import { WORLD_ID_HEADER, WorldRoom } from './world-room';

export { WorldRoom };

/** A world's id or an account's. */
const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const ROOM_PATH = new RegExp(`^/world/${UUID}$`);
const REFRESH_PATH = new RegExp(`^/world/${UUID}/refresh$`);
const PURGE_PATH = new RegExp(`^/world/${UUID}/purge$`);
const CARD_PATH = new RegExp(`^/world/${UUID}/card$`);
const PHOTOS_PATH = new RegExp(`^/account/${UUID}/photos$`);
const VERSIONS_PATH = new RegExp(`^/versions/purge/${UUID}$`);
const HEALTH_PATH = '/health';

export default {
	fetch: (request, env) => reporting(env, 'answering a request', () => answer(request, env)),
} satisfies ExportedHandler<Env>;

async function answer(request: Request, env: Env): Promise<Response> {
	const path = new URL(request.url).pathname;
	if (path === HEALTH_PATH) return healthAnswer(env);
	const refreshed = REFRESH_PATH.exec(path)?.[1];
	if (refreshed) return fromPostgres(request, env, refreshed, (room) => room.refresh());
	const purged = PURGE_PATH.exec(path)?.[1];
	if (purged) {
		return fromPostgres(request, env, purged, async (room) => {
			await room.purge();
			await purgeBlobs(env.BLOBS, purged);
		});
	}
	const photosOf = PHOTOS_PATH.exec(path)?.[1];
	if (photosOf) return purgePhotosFromPostgres(request, env, photosOf);
	if (VERSIONS_PATH.test(path)) return purgeVersionsFromPostgres(request, env);
	const carded = CARD_PATH.exec(path)?.[1];
	if (carded) return drawFromPostgres(request, env, carded);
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
}

function allowedOrigins(env: Env): Set<string> {
	return new Set(env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()));
}

const encoder = new TextEncoder();

/** Whether two secrets are the same, told in a time that does not depend on where they first differ. */
function sameSecret(given: string, secret: string): boolean {
	const a = encoder.encode(given);
	const b = encoder.encode(secret);
	return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

/** Whether a request comes from Postgres: posted with the secret both share. */
function isFromPostgres(request: Request, env: Env): boolean {
	const secret = env.ROOM_REFRESH_SECRET;
	const given = request.headers.get(REFRESH_SECRET_HEADER);
	return (
		request.method === 'POST' && Boolean(secret) && given !== null && sameSecret(given, secret)
	);
}

/**
 * Passes word from Postgres to a world's room: its sharing changed (PLAN D15, D41), or the world
 * was deleted for good (D38).
 */
async function fromPostgres(
	request: Request,
	env: Env,
	worldId: string,
	tell: (room: DurableObjectStub<WorldRoom>) => Promise<void>,
): Promise<Response> {
	if (!isFromPostgres(request, env)) {
		return new Response('Not found', { status: HttpStatus.notFound });
	}
	await tell(env.WORLD_ROOM.getByName(worldId));
	return new Response(null, { status: HttpStatus.noContent });
}

/**
 * Deletes an account's photos but the one Postgres names as the newest (PLAN D54), when it is
 * replaced or removed and, with none named, when the account is deleted.
 */
async function purgePhotosFromPostgres(
	request: Request,
	env: Env,
	accountId: string,
): Promise<Response> {
	if (!isFromPostgres(request, env)) {
		return new Response('Not found', { status: HttpStatus.notFound });
	}
	const body = (await request.json().catch(() => undefined)) as { keep?: unknown } | undefined;
	const keep = body?.keep;
	if (keep !== null && typeof keep !== 'string') {
		return new Response(null, { status: HttpStatus.unprocessable });
	}
	await purgePhotos(env.BLOBS, accountId, keep);
	return new Response(null, { status: HttpStatus.noContent });
}

/** Deletes the states of versions Postgres no longer lists, up to a batch at a time (PLAN D87). */
async function purgeVersionsFromPostgres(request: Request, env: Env): Promise<Response> {
	if (!isFromPostgres(request, env)) {
		return new Response('Not found', { status: HttpStatus.notFound });
	}
	const body = (await request.json().catch(() => undefined)) as { versions?: unknown } | undefined;
	if (!Array.isArray(body?.versions) || !body.versions.every(isExpiredVersion)) {
		return new Response(null, { status: HttpStatus.unprocessable });
	}
	await purgeVersions(env.BLOBS, body.versions);
	return new Response(null, { status: HttpStatus.noContent });
}

const WHOLE_UUID = new RegExp(`^${UUID}$`);
const isUuid = (value: unknown) => typeof value === 'string' && WHOLE_UUID.test(value);

function isExpiredVersion(value: unknown): value is ExpiredVersion {
	const { world, version } = (value ?? {}) as Partial<ExpiredVersion>;
	return isUuid(world) && isUuid(version);
}

/**
 * Hands a public world's card that Postgres asks for (PLAN D101) to the world's room, which draws
 * it after this has been answered: Postgres sends its messages in turns, and waits for every
 * answer of one before the next, so a drawing waited for here held up all the others.
 */
async function drawFromPostgres(request: Request, env: Env, worldId: string): Promise<Response> {
	if (!isFromPostgres(request, env)) {
		return new Response('Not found', { status: HttpStatus.notFound });
	}
	const body = (await request.json().catch(() => undefined)) as { token?: unknown } | undefined;
	if (typeof body?.token !== 'string') {
		return new Response(null, { status: HttpStatus.unprocessable });
	}
	await env.WORLD_ROOM.getByName(worldId).askForCard(worldId, body.token);
	return new Response(null, { status: HttpStatus.noContent });
}
