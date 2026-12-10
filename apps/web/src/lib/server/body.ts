// A request's body is read whole before anything in it is checked: who sent it, its signature,
// its fields. One longer than its route may be sent is turned away here by the length it
// declares, before a byte of it is read, so nobody makes the server read what it would refuse.

export const TOO_LARGE = 413;
/** What a form's field names and boundaries take beside what its fields hold. */
export const FORM_OVERHEAD_BYTES = 16_384;
/** A few fields of JSON, with room to spare. */
export const JSON_MAX_BYTES = 16_384;
/** An event another service signs and sends: far more than any that the routes hear holds. */
export const EVENT_MAX_BYTES = 1_048_576;

/** Whether the request declares a body of at most `maxBytes`; one that declares no length does not. */
export function declaresAtMost(request: Pick<Request, 'headers'>, maxBytes: number): boolean {
	const declared = Number(request.headers.get('content-length') ?? Number.NaN);
	return declared <= maxBytes;
}
