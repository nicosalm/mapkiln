// The changelog's address, which the preview served as a page: it leads for good to the
// repository's releases, where the changelog is kept.
import { CHANGELOG_URL } from '#lib/components/site/site.js';
import { MOVED_PERMANENTLY, movedTo } from '#lib/server/redirect.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => movedTo(CHANGELOG_URL, MOVED_PERMANENTLY);
