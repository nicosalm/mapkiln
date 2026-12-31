// The app's environment variables (SvelteKit's `defineEnvVars`): public ones for the browser (the
// publishable key and the site key are meant for it) and the hook's secret, for the server only.
// Any may be missing, where a build runs without a Supabase project (tests), and the app then has
// no accounts.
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
	ERROR_REPORTS_DSN: {
		public: true,
		schema: optional,
		description:
			'Where errors are told to (PLAN D153): a project’s DSN on MapKiln’s own GlitchTip, `https://<key>@<host>/<project>`. It only lets a report be sent, so it is public. Unset, nothing is read or sent.',
	},
	SEND_EMAIL_HOOK_SECRET: {
		schema: optional,
		description:
			'The secret Supabase signs its send-email hook with (`v1,whsec_...`, from its Auth Hooks settings). Unset, the hook route answers nothing.',
	},
	ADMIN_USER_IDS: {
		schema: optional,
		description:
			'The accounts that are admins (PLAN D44): their ids, separated by commas or spaces. Unset or holding anything else, no one is.',
	},
	MODERATION_EMAIL: {
		schema: optional,
		description:
			'Where staff are told of a world’s first flag in the gallery (PLAN D130), until an address is set in the admin area. Unset, no one is emailed; flags still wait in the admin area.',
	},
	SUPABASE_SECRET_KEY: {
		schema: optional,
		description:
			'The project’s secret key, which acts as the service role: read by the admin area’s server code alone (docs/architecture.md). Unset, there is no admin area.',
	},
	STRIPE_SECRET_KEY: {
		schema: optional,
		description:
			'Stripe’s secret key (PLAN D87), for Supporter’s checkout, the customer portal and the webhook’s reads. Unset, nothing is sold.',
	},
	STRIPE_WEBHOOK_SECRET: {
		schema: optional,
		description:
			'The secret Stripe signs the events it sends /api/stripe/webhook with (`whsec_...`, from the webhook’s settings or `stripe listen`).',
	},
	STRIPE_SUPPORTER_MONTHLY_PRICE: {
		schema: optional,
		description:
			'Supporter’s monthly price in Stripe (`price_...`): its amount lives in Stripe alone.',
	},
	STRIPE_SUPPORTER_YEARLY_PRICE: {
		schema: optional,
		description: 'Supporter’s yearly price in Stripe (`price_...`).',
	},
	STRIPE_MANAGED_PAYMENTS: {
		schema: optional,
		description:
			'Set to `false` where the Stripe account is not eligible for Managed Payments: Checkout then collects tax with Stripe Tax (PLAN D87).',
	},
	TURNSTILE_SITE_KEY: {
		public: true,
		schema: optional,
		description:
			'Cloudflare Turnstile’s site key for the check against bots at sign-up (PLAN D95). Set it exactly where Supabase’s captcha is on.',
	},
	TURNSTILE_SECRET_KEY: {
		schema: optional,
		description:
			'The secret paired with TURNSTILE_SITE_KEY, by which a message to support from someone signed out is checked (PLAN D93). Unset, such messages are held to a few a minute alone.',
	},
});
