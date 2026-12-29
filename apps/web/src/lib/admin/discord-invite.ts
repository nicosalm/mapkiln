// The Discord invite the site's /discord leads to, as an admin gives it.

/** An address of Discord's own that lets someone into a server, as Postgres holds it to (`site_settings`). */
const INVITE = /^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+$/;
const SCHEME = 'https://';

/** The invite in what was typed or pasted, `https://` or not; none where it is no invite. */
export function inviteIn(text: string): string | undefined {
	const trimmed = text.trim().replace(/\/$/, '');
	const link = trimmed.startsWith('discord.') ? `${SCHEME}${trimmed}` : trimmed;
	return INVITE.test(link) ? link : undefined;
}
