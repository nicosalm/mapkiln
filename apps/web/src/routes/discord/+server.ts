// The site's way to its Discord: it leads to the invite set in the admin area, asked again each
// time, so a new invite reaches every link already printed or posted.
import { discordInvite } from '#lib/server/discord-invite.js';
import { MOVED_FOR_NOW, movedTo } from '#lib/server/redirect.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => movedTo(await discordInvite(), MOVED_FOR_NOW);
