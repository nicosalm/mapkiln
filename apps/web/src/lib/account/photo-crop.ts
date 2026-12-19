// The square of a picture that becomes a photo (PLAN D54), as the crop step frames it: the
// picture covers the frame at the least zoom, and the square never leaves the picture, however
// far it is dragged or zoomed. Lengths are in the picture's own pixels unless they say otherwise.

export const CROP = {
	minZoom: 1,
	maxZoom: 4,
	/** How far one press of an arrow key moves the picture, as a share of the frame. */
	keyStep: 0.05,
} as const;

export interface Crop {
	/** The picture's width and height. */
	widthPx: number;
	heightPx: number;
	/** The square's middle, in the picture. */
	centerX: number;
	centerY: number;
	zoom: number;
}

/** The square's side in the picture: the picture's shorter side at the least zoom. */
export function sideOf(crop: Crop): number {
	return Math.min(crop.widthPx, crop.heightPx) / crop.zoom;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The crop with its zoom in range and its square inside the picture. */
export function held(crop: Crop): Crop {
	const zoom = clamp(crop.zoom, CROP.minZoom, CROP.maxZoom);
	const half = Math.min(crop.widthPx, crop.heightPx) / zoom / 2;
	return {
		...crop,
		zoom,
		centerX: clamp(crop.centerX, half, crop.widthPx - half),
		centerY: clamp(crop.centerY, half, crop.heightPx - half),
	};
}

/** A picture framed whole along its shorter side, centered. */
export function cropOf(widthPx: number, heightPx: number): Crop {
	return { widthPx, heightPx, centerX: widthPx / 2, centerY: heightPx / 2, zoom: CROP.minZoom };
}

/** The crop moved by a drag across the frame, in the frame's own points: the picture follows the pointer. */
export function dragged(crop: Crop, dxPt: number, dyPt: number, framePt: number): Crop {
	const perPoint = sideOf(crop) / framePt;
	return held({
		...crop,
		centerX: crop.centerX - dxPt * perPoint,
		centerY: crop.centerY - dyPt * perPoint,
	});
}

export function zoomed(crop: Crop, zoom: number): Crop {
	return held({ ...crop, zoom });
}

/** Where in the picture the square stands: its top left corner and its side. */
export function squareOf(crop: Crop): { x: number; y: number; side: number } {
	const side = sideOf(crop);
	return { x: crop.centerX - side / 2, y: crop.centerY - side / 2, side };
}
