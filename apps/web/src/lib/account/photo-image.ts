// A photo as the page prepares it (PLAN D54): the chosen square of a picture, drawn at the
// photo's one size and kept as WebP, so the server is sent a small image it can check whole.

import { PHOTO } from './photo';
import { type Crop, squareOf } from './photo-crop';

/** The picture a file holds, turned as its camera meant; none where it is no picture the browser reads. */
export async function readPicture(file: Blob): Promise<ImageBitmap | undefined> {
	return createImageBitmap(file).catch(() => undefined);
}

/** The photo the crop chooses; refused where the browser cannot write WebP. */
export async function photoBlob(picture: CanvasImageSource, crop: Crop): Promise<Blob> {
	const canvas = new OffscreenCanvas(PHOTO.sidePx, PHOTO.sidePx);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas context unavailable');
	context.imageSmoothingQuality = 'high';
	const { x, y, side } = squareOf(crop);
	context.drawImage(picture, x, y, side, side, 0, 0, PHOTO.sidePx, PHOTO.sidePx);
	const blob = await canvas.convertToBlob({ type: PHOTO.imageType, quality: PHOTO.quality });
	if (blob.type !== PHOTO.imageType) throw new Error('This browser cannot write WebP');
	return blob;
}
