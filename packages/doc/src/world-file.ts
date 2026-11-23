// The portable `.world` file: a zip with a JSON header and the Yjs state.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as Y from 'yjs';
import { z } from 'zod';

export const WORLD_FILE_FORMAT = 'mapkiln-world';
export const WORLD_FILE_VERSION = 1;
export const WORLD_FILE_EXTENSION = '.world';

const HEADER_ENTRY = 'world.json';
const STATE_ENTRY = 'state.yjs';

const HeaderSchema = z.looseObject({
	format: z.literal(WORLD_FILE_FORMAT),
	version: z.number().int().positive(),
	name: z.string(),
	exportedAt: z.number(),
});
export type WorldFileHeader = z.infer<typeof HeaderSchema>;

export class WorldFileError extends Error {}

export function exportWorldFile(doc: Y.Doc, name: string, now: number): Uint8Array {
	const header: WorldFileHeader = {
		format: WORLD_FILE_FORMAT,
		version: WORLD_FILE_VERSION,
		name,
		exportedAt: now,
	};
	return zipSync({
		[HEADER_ENTRY]: strToU8(JSON.stringify(header)),
		[STATE_ENTRY]: Y.encodeStateAsUpdate(doc),
	});
}

export interface ImportedWorld {
	header: WorldFileHeader;
	doc: Y.Doc;
}

export function importWorldFile(bytes: Uint8Array): ImportedWorld {
	let entries: Record<string, Uint8Array>;
	try {
		entries = unzipSync(bytes);
	} catch {
		throw new WorldFileError('This file is not a world file.');
	}
	const headerBytes = entries[HEADER_ENTRY];
	const state = entries[STATE_ENTRY];
	if (!headerBytes || !state) throw new WorldFileError('This world file is incomplete.');
	let json: unknown;
	try {
		json = JSON.parse(strFromU8(headerBytes));
	} catch {
		throw new WorldFileError('This world file is damaged.');
	}
	const header = HeaderSchema.safeParse(json);
	if (!header.success) throw new WorldFileError('This file is not a world file.');
	if (header.data.version > WORLD_FILE_VERSION) {
		throw new WorldFileError(
			'This world was saved by a newer version. Reload to update, then try again.',
		);
	}
	const doc = new Y.Doc();
	Y.applyUpdate(doc, state);
	return { header: header.data, doc };
}
