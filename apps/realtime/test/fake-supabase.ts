// A stand-in for Supabase as the realtime Worker sees it: the signing keys, membership read with
// the caller's own token (as the access rules allow) or the secret key, public links, the trash,
// and the mirror's writes, the versions the room keeps among them.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Role } from '@map/sync';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { HttpStatus } from '../src/http';

const KEY_ID = 'test-key';
const ALGORITHM = 'ES256';
const TOKEN_LIFETIME = '1h';
const EXPIRED_TOKEN_AGE = '-1m';
const REST_PATH = '/rest/v1/';
/** The secret key the tests give the Worker. */
export const FAKE_SECRET_KEY = 'sb_secret_test';

export interface FakeSupabase {
	url: string;
	token(userId: string, options?: { expired?: boolean; foreign?: boolean }): Promise<string>;
	setRole(worldId: string, userId: string, role: Role | undefined): void;
	/** Opens a world to a public link, or closes it with undefined. */
	setPublicLink(worldId: string, token: string | undefined): void;
	trash(worldId: string): void;
	/** Answers the next calls to the REST API as an outage would, that many of them. */
	failNext(requests: number): void;
	mirrored: { worldId: string; body: { doc_bytes: number; updated_at: string } }[];
	/** The versions the room listed, as it wrote them. */
	versions: VersionRow[];
	close(): Promise<void>;
}

export interface VersionRow {
	id: string;
	world_id: string;
	kind: string;
	doc_bytes: number;
	schema_version: number;
	/** The member whose first edit of the day a daily version was kept ahead of. */
	created_by?: string;
}

export async function startFakeSupabase(): Promise<FakeSupabase> {
	const keys = await generateKeyPair(ALGORITHM);
	const foreignKeys = await generateKeyPair(ALGORITHM);
	const jwk = { ...(await exportJWK(keys.publicKey)), kid: KEY_ID, alg: ALGORITHM, use: 'sig' };
	const roles = new Map<string, Role>();
	const publicLinks = new Map<string, string>();
	const trashed = new Set<string>();
	const eq = (params: URLSearchParams, key: string) => params.get(key)?.replace(/^eq\./, '') ?? '';
	const mirrored: FakeSupabase['mirrored'] = [];
	const versions: VersionRow[] = [];
	let failing = 0;
	let url = '';

	const server = createServer(async (request, response) => {
		const requestUrl = new URL(request.url ?? '/', url);
		const json = (status: number, body: unknown) => {
			response.writeHead(status, { 'content-type': 'application/json' });
			response.end(JSON.stringify(body));
		};
		if (requestUrl.pathname === '/auth/v1/.well-known/jwks.json') {
			json(HttpStatus.ok, { keys: [jwk] });
			return;
		}
		if (requestUrl.pathname.startsWith(REST_PATH) && failing > 0) {
			failing -= 1;
			json(HttpStatus.unavailable, {});
			return;
		}
		const secret = request.headers.apikey === FAKE_SECRET_KEY;
		if (requestUrl.pathname === '/rest/v1/world_members' && request.method === 'GET' && secret) {
			const worldId = eq(requestUrl.searchParams, 'world_id');
			const rows = [...roles]
				.filter(([key]) => key.startsWith(`${worldId}/`))
				.map(([key, role]) => ({ user_id: key.slice(worldId.length + 1), role }));
			json(HttpStatus.ok, rows);
			return;
		}
		if (requestUrl.pathname === '/rest/v1/worlds' && request.method === 'GET' && secret) {
			const worldId = eq(requestUrl.searchParams, 'id');
			json(HttpStatus.ok, [{ deleted_at: trashed.has(worldId) ? new Date().toISOString() : null }]);
			return;
		}
		if (requestUrl.pathname === '/rest/v1/rpc/free_entitlements' && request.method === 'POST') {
			json(HttpStatus.ok, {});
			return;
		}
		if (requestUrl.pathname === '/rest/v1/rpc/public_world' && request.method === 'POST') {
			let body = '';
			for await (const chunk of request) body += chunk;
			const { p_token: token } = JSON.parse(body) as { p_token: string };
			const worldId = [...publicLinks].find(([, link]) => link === token)?.[0];
			json(HttpStatus.ok, worldId && !trashed.has(worldId) ? [{ id: worldId, name: 'World' }] : []);
			return;
		}
		if (requestUrl.pathname === '/rest/v1/world_members' && request.method === 'GET') {
			const token = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
			const caller = await jwtVerify(token, keys.publicKey).then(
				({ payload }) => payload.sub,
				() => undefined,
			);
			const worldId = requestUrl.searchParams.get('world_id')?.replace(/^eq\./, '') ?? '';
			const userId = requestUrl.searchParams.get('user_id')?.replace(/^eq\./, '') ?? '';
			const role = caller === userId ? roles.get(`${worldId}/${userId}`) : undefined;
			json(HttpStatus.ok, role ? [{ role }] : []);
			return;
		}
		if (requestUrl.pathname === '/rest/v1/world_versions' && request.method === 'GET' && secret) {
			const worldId = eq(requestUrl.searchParams, 'world_id');
			const newest = versions.filter((row) => row.world_id === worldId).at(-1);
			json(HttpStatus.ok, newest ? [{ id: newest.id }] : []);
			return;
		}
		if (requestUrl.pathname === '/rest/v1/world_versions' && request.method === 'POST' && secret) {
			let body = '';
			for await (const chunk of request) body += chunk;
			versions.push(JSON.parse(body));
			response.writeHead(HttpStatus.created).end();
			return;
		}
		if (requestUrl.pathname === '/rest/v1/worlds' && request.method === 'PATCH') {
			let body = '';
			for await (const chunk of request) body += chunk;
			mirrored.push({
				worldId: requestUrl.searchParams.get('id')?.replace(/^eq\./, '') ?? '',
				body: JSON.parse(body),
			});
			response.writeHead(HttpStatus.noContent).end();
			return;
		}
		json(HttpStatus.notFound, {});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

	return {
		url,
		mirrored,
		versions,
		token: (userId, options = {}) =>
			new SignJWT({ role: 'authenticated' })
				.setProtectedHeader({ alg: ALGORITHM, kid: KEY_ID })
				.setIssuer(`${url}/auth/v1`)
				.setAudience('authenticated')
				.setSubject(userId)
				.setIssuedAt()
				.setExpirationTime(options.expired ? EXPIRED_TOKEN_AGE : TOKEN_LIFETIME)
				.sign(options.foreign ? foreignKeys.privateKey : keys.privateKey),
		setPublicLink: (worldId, token) => {
			if (token) publicLinks.set(worldId, token);
			else publicLinks.delete(worldId);
		},
		trash: (worldId) => {
			trashed.add(worldId);
		},
		failNext: (requests) => {
			failing = requests;
		},
		setRole: (worldId, userId, role) => {
			if (role) roles.set(`${worldId}/${userId}`, role);
			else roles.delete(`${worldId}/${userId}`);
		},
		close: () => new Promise((resolve) => server.close(() => resolve())),
	};
}
