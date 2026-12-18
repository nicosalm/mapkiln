// The cookies a project's session is kept in (`name`, or `name.0`, `name.1`… once it is long), the
// name every cookie of a sign-in under way begins with as well (a code's verifier). It is
// Supabase's own default for the project, given to every client outright, so the browser can tell
// from its cookies alone, before Supabase has answered, that no one is signed in (PLAN D124).

/** The name the project's session cookies go by. */
export function authCookieName(supabaseUrl: string): string {
	return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
}

/** Whether cookies, as `document.cookie` gives them, hold a session or a sign-in under way. */
export function holdsAuthCookie(cookies: string, name: string): boolean {
	return cookies.split(';').some((cookie) => cookie.trimStart().startsWith(name));
}
