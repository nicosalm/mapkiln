// The site's way to its Discord: it leads to the server's invite, asked again each time, so a new
// invite reaches every link already printed or posted.
import { SITE } from '@map/shared';
import { MOVED_FOR_NOW, movedTo } from '#lib/server/redirect.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => movedTo(SITE.discord, MOVED_FOR_NOW);
