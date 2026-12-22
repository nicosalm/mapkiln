// What a client and a world's room say to each other (DATA_MODEL §7). Document sync and presence
// travel as y-protocols' binary messages; everything else is a JSON text message. Nothing is
// synced before the client's hello has been accepted, and credentials travel only in that hello,
// never in the URL, where logs and referrers would keep them.
import { z } from 'zod';

/** Raised when a message's shape changes; a client on another version is turned away. */
export const PROTOCOL_VERSION = 1;

/** The first byte of a binary message, as y-websocket frames them. */
export const BinaryKind = { sync: 0, awareness: 1 } as const;

export const ROLES = ['owner', 'editor', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export function canWrite(role: Role): boolean {
	return role !== 'viewer';
}

const HelloSchema = z
	.object({
		type: z.literal('hello'),
		protocol: z.number().int(),
		/** The newest document schema the client understands. */
		schema: z.number().int(),
		/** A Supabase access token, for a member. */
		token: z.string().min(1).optional(),
		/** A world's public link, for anyone who has it (PLAN D41): to view, unnamed. */
		publicToken: z.string().min(1).optional(),
	})
	.refine((hello) => (hello.token === undefined) !== (hello.publicToken === undefined), {
		message: 'A hello carries a member’s token or a public link, one of the two',
	});
export type Hello = z.infer<typeof HelloSchema>;

/** Why a connection was turned away before any sync. */
export const REFUSALS = ['update-app', 'server-behind', 'unauthorized', 'forbidden'] as const;
export type Refusal = (typeof REFUSALS)[number];

/** The most of a world its room stores (PLAN D87): every deployment's `DOC_LIMIT_BYTES`. */
export const WORLD_MAX_BYTES = 16_000_000;

/** Why an edit the client sent was not kept (PLAN D100). */
export const REJECTIONS = ['read-only', 'too-large'] as const;
export type Rejection = (typeof REJECTIONS)[number];

const ServerMessageSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('welcome'),
		role: z.enum(ROLES),
		schema: z.number().int(),
		docBytes: z.number().int(),
		limitBytes: z.number().int(),
	}),
	z.object({ type: z.literal('refused'), reason: z.enum(REFUSALS) }),
	z.object({ type: z.literal('rejected'), reason: z.enum(REJECTIONS) }),
	/**
	 * Sent for each sync step 2 or update the client sends, once the room has stored it (an
	 * empty one included), so the client knows when everything it has is kept.
	 */
	z.object({ type: z.literal('stored') }),
	/** The person's role changed while they were connected (PLAN D15). */
	z.object({ type: z.literal('role'), role: z.enum(ROLES) }),
	/**
	 * Sent to a member just before an update the room passes on from another: who made it (PLAN
	 * D151). An update that only removes carries no writer of its own, so the room, which knows
	 * each socket's account, says it. A client that does not know the message passes it by.
	 */
	z.object({ type: z.literal('from'), userId: z.string().min(1) }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/**
 * Close codes in the range WebSocket leaves to applications. A client tells from the code
 * whether reconnecting can help: `unauthorized` may after a token refresh, `tryAgain` will once
 * the room can ask who is connecting, the others not until something changes.
 */
export const CloseCode = {
	badRequest: 4400,
	unauthorized: 4401,
	forbidden: 4403,
	updateApp: 4426,
	/** The room could not ask who may be in it: no one is refused, and everyone comes back. */
	tryAgain: 4500,
	serverBehind: 4503,
} as const;

export const REFUSAL_CLOSE_CODES: Record<Refusal, number> = {
	'update-app': CloseCode.updateApp,
	'server-behind': CloseCode.serverBehind,
	unauthorized: CloseCode.unauthorized,
	forbidden: CloseCode.forbidden,
};

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export function parseHello(text: string): Hello | undefined {
	const parsed = HelloSchema.safeParse(parseJson(text));
	return parsed.success ? parsed.data : undefined;
}

export function parseServerMessage(text: string): ServerMessage | undefined {
	const parsed = ServerMessageSchema.safeParse(parseJson(text));
	return parsed.success ? parsed.data : undefined;
}

export function encodeMessage(message: Hello | ServerMessage): string {
	return JSON.stringify(message);
}

/** Path of a world's room on the realtime Worker. */
export function roomPath(worldId: string): string {
	return `/world/${worldId}`;
}
