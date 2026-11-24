import { defineConfig } from 'vitest/config';
import { TEST_TIMEOUT_MS } from '../../vitest.shared';

export default defineConfig({ test: { testTimeout: TEST_TIMEOUT_MS } });
