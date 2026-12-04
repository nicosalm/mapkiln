// A public world's card (PLAN D101): its picture, drawn on the server by the render page in
// Browser Run from the world's document, and shown on its card in the gallery. Read by the page
// and the server alike.
import type { ColorScheme } from '@map/scene';
import { PREVIEW, PREVIEW_SCHEMES } from './preview';

export const CARD = {
	/** The most a picture may weigh: a 640 by 320 WebP comes far under it. */
	maxBytes: 524_288,
	imageType: PREVIEW.imageType,
	/** Carries the token Postgres gave the drawing, which lets the page keep one card. */
	tokenHeader: 'x-card-token',
	/** Asks for the card drawn at that time, so an address names one picture for good. */
	versionParam: 'v',
} as const;

export const CARD_SCHEMES = PREVIEW_SCHEMES;

export function cardPath(worldId: string): string {
	return `/api/worlds/${worldId}/card`;
}

/** Where anyone reads a public world's card in one scheme. */
export function cardUrl(worldId: string, drawnAtMs: number, scheme: ColorScheme): string {
	return `${cardPath(worldId)}/${scheme}?${CARD.versionParam}=${drawnAtMs}`;
}

/** Keeps the card the render page drew, with the token its address carries. */
export async function keepCard(
	worldId: string,
	token: string,
	pictures: Record<ColorScheme, Blob>,
): Promise<void> {
	const form = new FormData();
	for (const scheme of CARD_SCHEMES) form.set(scheme, pictures[scheme]);
	const response = await fetch(cardPath(worldId), {
		method: 'POST',
		headers: { [CARD.tokenHeader]: token },
		body: form,
	});
	if (!response.ok) throw new Error(`The card was not kept (${response.status})`);
}
