// Files the page makes, handed to the browser to save.

/** Saves `blob` under `fileName`, as a download the browser asks nothing more about. */
export function downloadBlob(blob: Blob, fileName: string): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = fileName;
	link.click();
	URL.revokeObjectURL(url);
}

/** A file's name made of a world's: its letters, digits, spaces, underscores and dashes, or `fallback`. */
export function fileNameOf(name: string, fallback: string, extension: string): string {
	return `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || fallback}${extension}`;
}
