import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILD_ID_MODULE, buildId } from '../../build-id';

/** Files read as other than they are on disk, by path. */
const edited = vi.hoisted(() => new Map<string, string>());

vi.mock('node:fs', async (actual) => {
	const fs = await actual<typeof import('node:fs')>();
	return {
		...fs,
		readFileSync: (path: string, ...rest: never[]) =>
			edited.get(path) ?? fs.readFileSync(path, ...rest),
	};
});

type Hook = (...parameters: never[]) => unknown;
const plugin = buildId();
const call = (hook: unknown, ...parameters: unknown[]) =>
	(hook as Hook)(...(parameters as never[]));
const resolved = call(plugin.resolveId, BUILD_ID_MODULE) as string;
const loaded = () => call(plugin.load, resolved) as string;
const packages = new URL('../../../../packages/', import.meta.url).pathname;

afterEach(() => {
	vi.unstubAllEnvs();
	edited.clear();
});

describe('build id', () => {
	it('names a build by a digest of the source a scene is derived by, the same each time', () => {
		vi.stubEnv('GITHUB_SHA', undefined);
		expect(loaded()).toMatch(/^export const BUILD_ID = "source-[0-9a-f]{16}";$/);
		expect(loaded()).toBe(loaded());
	});

	it.each([
		['the engine', 'engine/src/derive.ts'],
		['the scene types', 'scene/src/index.ts'],
		['the packs', 'packs/src/index.ts'],
		['the shared code', 'shared/src/index.ts'],
		['what the engine depends on', 'engine/package.json'],
	])('names a build anew when %s changes', (_, file) => {
		vi.stubEnv('GITHUB_SHA', undefined);
		const before = loaded();
		edited.set(`${packages}${file}`, '// edited');
		expect(loaded()).not.toBe(before);
	});

	it.each([
		['a test of the engine', 'engine/src/derive.test.ts'],
		['code no scene is derived by', 'render-pixi/src/index.ts'],
	])('keeps a build’s name when %s changes', (_, file) => {
		vi.stubEnv('GITHUB_SHA', undefined);
		const before = loaded();
		edited.set(`${packages}${file}`, '// edited');
		expect(loaded()).toBe(before);
	});

	it('names a build in CI by its commit', () => {
		vi.stubEnv('GITHUB_SHA', 'abc123');
		expect(loaded()).toBe('export const BUILD_ID = "abc123";');
	});

	it('is a module of its own, and nothing else is', () => {
		expect(resolved).not.toBe(BUILD_ID_MODULE);
		expect(call(plugin.resolveId, './engine.worker.ts')).toBeUndefined();
		expect(call(plugin.load, '/src/app.css')).toBeUndefined();
	});

	it('is worked out again when deriving code changes under the dev server, and only then', () => {
		const module = { id: resolved };
		const invalidated: unknown[] = [];
		const server = {
			moduleGraph: {
				getModuleById: (id: string) => (id === resolved ? module : undefined),
				invalidateModule: (changed: unknown) => invalidated.push(changed),
			},
		};
		const changed = (file: string) => call(plugin.handleHotUpdate, { file, server });
		changed(`${packages}render-pixi/src/surface.ts`);
		changed(new URL('./editor/editor.svelte.ts', import.meta.url).pathname);
		expect(invalidated).toEqual([]);
		for (const name of ['engine', 'scene', 'packs', 'shared']) {
			changed(`${packages}${name}/src/index.ts`);
		}
		expect(invalidated).toEqual([module, module, module, module]);
	});
});
