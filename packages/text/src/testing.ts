// Every face, read from this package's files: for tests that run in Node.
import { readFile } from 'node:fs/promises';
import { type FaceSet, loadFaces } from './face';
import { FACE_FILES } from './faces';

let loaded: Promise<FaceSet> | undefined;

export function testFaces(): Promise<FaceSet> {
	loaded ??= loadFaces(async (id) => {
		const bytes = await readFile(new URL(`../fonts/${FACE_FILES[id]}`, import.meta.url));
		return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
	});
	return loaded;
}
