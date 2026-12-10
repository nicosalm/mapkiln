import { describe, expect, it } from 'vitest';
import { withSecurityHeaders } from './headers';

describe('the headers every answer carries', () => {
	it('keeps the app out of other sites’ frames, its types as said and its paths to itself', () => {
		const answer = withSecurityHeaders(
			new Response('ok', { headers: { 'content-type': 'text/plain' } }),
		);
		expect(answer.headers.get('content-security-policy')).toBe("frame-ancestors 'self'");
		expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
		expect(answer.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
		expect(answer.headers.get('content-type')).toBe('text/plain');
	});

	it('leaves an answer free to be framed where that is asked, as while developing', () => {
		const answer = withSecurityHeaders(new Response('ok'), { framed: true });
		expect(answer.headers.has('content-security-policy')).toBe(false);
		expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
	});

	it('gives its headers to an answer whose own are shut, keeping its status and where it leads', () => {
		const answer = withSecurityHeaders(Response.redirect('https://mapkiln.test/worlds', 303));
		expect(answer.status).toBe(303);
		expect(answer.headers.get('location')).toBe('https://mapkiln.test/worlds');
		expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
	});
});
