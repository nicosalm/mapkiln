// A stand-in for Supabase as the realtime Worker sees it: the signing keys, membership read with
// the caller's own token (as the access rules allow), and the mirror's writes.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Role } from '@map/sync';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { HttpStatus } from '../src/http';

const KEY_ID = 'test-key';
const ALGORITHM = 'ES256';
const TOKEN_LIFETIME = '1h';
const EXPIRED_TOKEN_AGE = '-1m';

export interface FakeSupabase {
	url: string;
	token(userId: string, options?: { expired?: boolean; foreign?: boolean }): Promise<string>;
	setRole(worldId: string, userId: string, role: Role | undefined): void;
	mirrored: { worldId: string; body: { doc_bytes: number; updated_at: string } }[];
	close(): Promise<void>;
}

export async function startFakeSupabase(): Promise<FakeSupabase> {
	const keys = await generateKeyPair(ALGORITHM);
	const foreignKeys = await generateKeyPair(ALGORITHM);
	const jwk = { ...(await exportJWK(keys.publicKey)), kid: KEY_ID, alg: ALGORITHM, use: 'sig' };
	const roles = new Map<string, Role>();
	const mirrored: FakeSupabase['mirrored'] = [];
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
		token: (userId, options = {}) =>
			new SignJWT({ role: 'authenticated' })
				.setProtectedHeader({ alg: ALGORITHM, kid: KEY_ID })
				.setIssuer(`${url}/auth/v1`)
				.setAudience('authenticated')
				.setSubject(userId)
				.setIssuedAt()
				.setExpirationTime(options.expired ? EXPIRED_TOKEN_AGE : TOKEN_LIFETIME)
				.sign(options.foreign ? foreignKeys.privateKey : keys.privateKey),
		setRole: (worldId, userId, role) => {
			if (role) roles.set(`${worldId}/${userId}`, role);
			else roles.delete(`${worldId}/${userId}`);
		},
		close: () => new Promise((resolve) => server.close(() => resolve())),
	};
}
