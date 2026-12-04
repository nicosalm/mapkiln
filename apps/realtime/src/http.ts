export const HttpStatus = {
	switchingProtocols: 101,
	ok: 200,
	created: 201,
	noContent: 204,
	forbidden: 403,
	notFound: 404,
	unprocessable: 422,
	upgradeRequired: 426,
	tooManyRequests: 429,
	serverError: 500,
	unavailable: 503,
} as const;

/** A WebSocket closed with nothing wrong (RFC 6455 §7.4.1). */
export const NORMAL_CLOSURE = 1000;

/**
 * Postgres says a world's sharing changed with this header, carrying the secret both share
 * (`private.refresh_room` in supabase/migrations).
 */
export const REFRESH_SECRET_HEADER = 'x-refresh-secret';
