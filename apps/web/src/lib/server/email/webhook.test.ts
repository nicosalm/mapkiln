import { describe, expect, it } from 'vitest';
import { SIGNATURE_TOLERANCE_S, signWebhook, verifyWebhook } from './webhook';

const SECRET = `v1,whsec_${btoa('a secret of thirty-two bytes long')}`;
const OTHER = `v1,whsec_${btoa('another secret, also quite long!')}`;
const NOW_MS = 1_796_000_000_000;
const NOW_S = NOW_MS / 1000;
const BODY = '{"user":{"email":"ada@example.com"}}';

async function headers(secret: string, timestampS = NOW_S, body = BODY, id = 'msg_1') {
	return new Headers({
		'webhook-id': id,
		'webhook-timestamp': String(timestampS),
		'webhook-signature': `v1,${await signWebhook(secret, id, timestampS, body)}`,
	});
}

describe('Standard Webhooks', () => {
	it('takes a call signed with the secret', async () => {
		expect(await verifyWebhook(SECRET, await headers(SECRET), BODY, NOW_MS)).toBe(true);
	});

	it('refuses another secret, another body, a missing header, and a call too old or from the future', async () => {
		expect(await verifyWebhook(SECRET, await headers(OTHER), BODY, NOW_MS)).toBe(false);
		expect(await verifyWebhook(SECRET, await headers(SECRET), `${BODY} `, NOW_MS)).toBe(false);
		const unsigned = await headers(SECRET);
		unsigned.delete('webhook-signature');
		expect(await verifyWebhook(SECRET, unsigned, BODY, NOW_MS)).toBe(false);
		expect(
			await verifyWebhook(
				SECRET,
				await headers(SECRET, NOW_S - SIGNATURE_TOLERANCE_S - 1),
				BODY,
				NOW_MS,
			),
		).toBe(false);
		expect(
			await verifyWebhook(
				SECRET,
				await headers(SECRET, NOW_S + SIGNATURE_TOLERANCE_S + 1),
				BODY,
				NOW_MS,
			),
		).toBe(false);
	});

	it('takes any one of several signatures, as during a change of secret', async () => {
		const both = await headers(SECRET);
		const old = await signWebhook(OTHER, 'msg_1', NOW_S, BODY);
		both.set('webhook-signature', `v1,${old} ${both.get('webhook-signature')}`);
		expect(await verifyWebhook(SECRET, both, BODY, NOW_MS)).toBe(true);
	});

	it('takes the secret with or without its v1 prefix', async () => {
		const bare = SECRET.replace(/^v1,/, '');
		expect(await verifyWebhook(bare, await headers(SECRET), BODY, NOW_MS)).toBe(true);
	});
});
