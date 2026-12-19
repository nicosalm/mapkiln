// The site's security.txt (RFC 9116, PLAN D98): where to report a vulnerability, which is the
// repository's private vulnerability reporting, so a report reaches the code's own advisories.
// Its expiry is always a year out from the request, as the contact stands until this file changes.
import { SITE } from '@map/shared';

export const SECURITY_TXT_PATH = '/.well-known/security.txt';
/** How far ahead the file says it holds; RFC 9116 asks for less than a year. */
const VALID_FOR_DAYS = 360;
const DAY_MS = 86_400_000;

export function securityTxt(nowMs: number): string {
	const expires = new Date(nowMs + VALID_FOR_DAYS * DAY_MS).toISOString();
	return [
		`Contact: ${SITE.repository}/security/advisories/new`,
		`Expires: ${expires}`,
		'Preferred-Languages: en',
		`Canonical: ${SITE.url}${SECURITY_TXT_PATH}`,
		'',
	].join('\n');
}
