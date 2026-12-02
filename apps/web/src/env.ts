// The app's environment variables (SvelteKit's `defineEnvVars`), all public: the publishable key
// and the site key are meant for browsers. Any may be missing, where a build runs without a
// Supabase project (tests), and the app then has no accounts.
import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value || undefined;

export const variables = defineEnvVars({
	SUPABASE_URL: {
		public: true,
		schema: optional,
		description: 'The Supabase project, e.g. http://127.0.0.1:54321 for `supabase start`.',
	},
	SUPABASE_PUBLISHABLE_KEY: {
		public: true,
		schema: optional,
		description: 'The project’s publishable key (`supabase status` gives the local one).',
	},
	REALTIME_URL: {
		public: true,
		schema: optional,
		description:
			'The realtime Worker’s address, e.g. ws://127.0.0.1:8787 for `wrangler dev` in apps/realtime.',
	},
	TURNSTILE_SITE_KEY: {
		public: true,
		schema: optional,
		description:
			'Cloudflare Turnstile’s site key for the check against bots at sign-up (PLAN D95). Set it exactly where Supabase’s captcha is on.',
	},
});
