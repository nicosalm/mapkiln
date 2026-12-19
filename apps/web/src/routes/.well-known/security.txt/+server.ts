import { securityTxt } from '#lib/server/security-txt.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	new Response(securityTxt(Date.now()), {
		headers: { 'content-type': 'text/plain; charset=utf-8' },
	});
