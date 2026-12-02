import { defineConfig } from '@playwright/test';

/**
 * CI's runner has two cores and no GPU, so the map is drawn in software there: a test that
 * paints three strokes takes three seconds on a laptop and has run past Playwright's default
 * half minute on the runner.
 */
const TEST_TIMEOUT_MS = 120_000;
/** One wait for the map to catch up with a stroke: seconds there, against a default of five. */
const EXPECT_TIMEOUT_MS = 30_000;

/** The realtime Worker's port under `wrangler dev`, which the accounts tests' cloud worlds connect to. */
const REALTIME_PORT = 8787;
/** The production build under `wrangler dev`, which every test opens. */
const APP_PORT = 4173;

export default defineConfig({
	webServer: [
		{ command: 'pnpm build && pnpm preview', port: APP_PORT },
		// Accounts need the local Supabase (`supabase start`) and the realtime Worker.
		...(process.env.ACCOUNTS
			? [{ command: 'pnpm --filter realtime dev', port: REALTIME_PORT }]
			: []),
	],
	use: { baseURL: `http://localhost:${APP_PORT}` },
	testMatch: '**/*.e2e.{ts,js}',
	timeout: TEST_TIMEOUT_MS,
	expect: { timeout: EXPECT_TIMEOUT_MS },
});
