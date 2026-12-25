import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { TEST_TIMEOUT_MS } from '../../vitest.shared';
import { buildId } from './build-id';

/**
 * How long a poll waits for what it expects. The browser's test files share one thread, so a
 * poll in one file stands still while another file derives a map: the default second ran out
 * before the frame that would have satisfied it was drawn.
 */
const POLL_TIMEOUT_MS = 10_000;
const OBSCENITY_BUILD = fileURLToPath(
	new URL('./node_modules/obscenity/dist/index.js', import.meta.url),
);

/**
 * Draws the browser tests on the Mac's GPU. Headless Chromium otherwise draws in software and
 * compiles every shader again for each canvas a test mounts, close to a second a test.
 */
const GPU_LAUNCH =
	process.platform === 'darwin'
		? { channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
		: {};

/**
 * Names the files a worker reads as the page's are named, so that one they share, a face the map
 * is set in, is fetched once. SvelteKit names a worker's apart, and its settings win over the
 * config's own, so this comes after it.
 */
const workerFilesShared = (): Plugin => ({
	name: 'worker-files-shared',
	enforce: 'post',
	config: () => ({
		worker: {
			rolldownOptions: {
				output: { assetFileNames: '_app/immutable/assets/[name].[hash][extname]' },
			},
		},
	}),
});

export default defineConfig({
	plugins: [
		buildId(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
			},
			adapter: adapter(),
		}),
		workerFilesShared(),
	],
	resolve: {
		// `obscenity` ships a CommonJS build behind an ESM entry that reads it as a default
		// export, which the CommonJS build marks as absent: the entry then has nothing to give.
		// The build itself is read instead.
		alias: { obscenity: OBSCENITY_BUILD },
	},
	// A worker is bundled apart from the page, with plugins of its own: the engine's worker
	// reads the build's name, so it needs the plugin that gives it as much as the page does.
	worker: { plugins: () => [buildId()] },
	test: {
		expect: { requireAssertions: true, poll: { timeout: POLL_TIMEOUT_MS } },
		testTimeout: TEST_TIMEOUT_MS,
		projects: [
			{
				extends: './vite.config.ts',
				// Bundled before the first test runs: a dependency first met mid-run makes the
				// browser load every test file anew, and those then loading fail.
				optimizeDeps: { include: ['fast-check'] },
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright({ launchOptions: GPU_LAUNCH }),
						instances: [{ browser: 'chromium', headless: true }],
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}', 'src/**/*.browser.test.ts'],
					exclude: ['src/lib/server/**'],
				},
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}', 'src/**/*.browser.test.ts'],
				},
			},
		],
	},
});
