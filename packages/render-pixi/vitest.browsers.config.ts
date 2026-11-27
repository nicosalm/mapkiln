import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { TEST_TIMEOUT_MS } from '../../vitest.shared';

export default defineConfig({
	// Bundled before the first test runs: a dependency first met mid-run makes the browser load
	// every test file anew, and those then loading fail.
	optimizeDeps: { include: ['fast-check'] },
	test: {
		include: ['src/**/*.browser.test.ts'],
		testTimeout: TEST_TIMEOUT_MS,
		browser: {
			enabled: true,
			headless: true,
			provider: playwright(),
			instances: [{ browser: 'chromium' }],
		},
	},
});
