import { describe, expect, it } from 'vitest';
import { emailIn, reportEmail, setReportEmail } from './report-email';

function bucket() {
	const held = new Map<string, string>();
	return {
		get: async (key: string) => (held.has(key) ? { text: async () => held.get(key) } : null),
		put: async (key: string, value: string) => void held.set(key, value),
	} as unknown as Pick<R2Bucket, 'get' | 'put'>;
}

describe('where staff are told of reports', () => {
	it('is the address set, and the deployment’s own until one is', async () => {
		const blobs = bucket();
		expect(await reportEmail(blobs, 'own@example.com')).toBe('own@example.com');
		await setReportEmail(blobs, 'staff@example.com');
		expect(await reportEmail(blobs, 'own@example.com')).toBe('staff@example.com');
	});

	it('is the deployment’s own where the bucket cannot be read, or there is none', async () => {
		const broken = {
			get: async () => {
				throw new Error('unreachable');
			},
		} as unknown as Pick<R2Bucket, 'get' | 'put'>;
		expect(await reportEmail(broken, 'own@example.com')).toBe('own@example.com');
		expect(await reportEmail(undefined, undefined)).toBeUndefined();
	});

	it('takes only an address', () => {
		expect(emailIn(' staff@example.com ')).toBe('staff@example.com');
		for (const text of ['', 'staff', 'a@b', 'a@example.com, b@example.com'])
			expect(emailIn(text)).toBeUndefined();
	});
});
