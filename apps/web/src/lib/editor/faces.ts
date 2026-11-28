// The faces names are set in on the map: the text package's files, served with the app. The
// page reads them to draw labels and the engine worker to set them, each once.
import { type FaceId, type FaceSet, loadFaces } from '@map/text';
import italic from '@map/text/fonts/KilnSans-Italic.ttf?url';
import medium from '@map/text/fonts/KilnSans-Medium.ttf?url';
import regular from '@map/text/fonts/KilnSans-Regular.ttf?url';
import semibold from '@map/text/fonts/KilnSans-SemiBold.ttf?url';

const URLS: Record<FaceId, string> = {
	'kiln-sans-regular': regular,
	'kiln-sans-medium': medium,
	'kiln-sans-semibold': semibold,
	'kiln-sans-italic': italic,
};

let loading: Promise<FaceSet> | undefined;

/** Every face, read once wherever this runs. A read that fails is tried again at the next call. */
export function faces(): Promise<FaceSet> {
	loading ??= loadFaces(async (id) => {
		const response = await fetch(URLS[id]);
		if (!response.ok) throw new Error(`The face ${id} could not be read: ${response.status}`);
		return response.arrayBuffer();
	}).catch((error: unknown) => {
		loading = undefined;
		throw error;
	});
	return loading;
}
