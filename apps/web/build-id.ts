// Names the code a derived scene comes from. The app keeps each world's scene in the browser
// and shows it again only if this very code derived it (PLAN §2), so the name must change
// whenever that code does: in CI it is the commit; anywhere else it is a digest of the source
// a scene is derived by. Development keeps scenes that way too, and drops them the moment
// the engine is edited, where a name fixed when the dev server started would have shown a
// scene derived by older code.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** The packages a scene is derived by, and whose types it is made of. */
export const DERIVING = ['engine', 'scene', 'packs', 'shared', 'text'];
const PACKAGES = resolve(import.meta.dirname, '../../packages');
/** The faces names are set and measured in lie beside their package's source. */
const FACES = 'fonts';
const SOURCE = /\.(ts|ttf)$/;
const TEST = /\.test\.ts$/;
const DIGEST_LENGTH = 16;

export const BUILD_ID_MODULE = 'virtual:build-id';
const RESOLVED = `\0${BUILD_ID_MODULE}`;

function sourceFiles(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true })
		.flatMap((entry) => {
			const path = join(directory, entry.name);
			if (entry.isDirectory()) return sourceFiles(path);
			return SOURCE.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
		})
		.sort();
}

/** A digest of every source file and face a scene is derived by, and of what those packages depend on. */
export function sourceDigest(): string {
	const hash = createHash('sha256');
	for (const name of DERIVING) {
		const root = join(PACKAGES, name);
		const directories = [join(root, 'src'), join(root, FACES)].filter((at) => existsSync(at));
		for (const path of [join(root, 'package.json'), ...directories.flatMap(sourceFiles)]) {
			hash.update(path.slice(PACKAGES.length)).update(readFileSync(path));
		}
	}
	return hash.digest('hex').slice(0, DIGEST_LENGTH);
}

export function buildId(): Plugin {
	return {
		name: 'mapkiln:build-id',
		resolveId: (source) => (source === BUILD_ID_MODULE ? RESOLVED : undefined),
		load: (id) =>
			id === RESOLVED
				? `export const BUILD_ID = ${JSON.stringify(process.env.GITHUB_SHA ?? `source-${sourceDigest()}`)};`
				: undefined,
		// The dev server serves a module as it last loaded it: when deriving code changes, the
		// name is worked out again, so the engine that runs the new code also bears the new name.
		handleHotUpdate({ file, server }) {
			if (!DERIVING.some((name) => file.startsWith(join(PACKAGES, name, 'src')))) return;
			const module = server.moduleGraph.getModuleById(RESOLVED);
			if (module) server.moduleGraph.invalidateModule(module);
		},
	};
}
