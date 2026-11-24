import { configDefaults, defineConfig } from 'vitest/config';
import { TEST_TIMEOUT_MS } from '../../vitest.shared';

export default defineConfig({
	test: {
		exclude: [...configDefaults.exclude, 'src/**/*.browser.test.ts'],
		testTimeout: TEST_TIMEOUT_MS,
	},
});
