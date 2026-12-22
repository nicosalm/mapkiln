// A public world's card (PLAN D101): its picture, drawn on the server by the render page in
// Browser Run from the world's document, and shown on its card in the gallery. Read by the page
// and the server alike.
import type { ColorScheme } from '@map/scene';
import { PICTURE_FORMAT, PREVIEW_SCHEMES } from './picture-format';

export const CARD = {
	maxBytes: PICTURE_FORMAT.maxBytes,
	imageType: PICTURE_FORMAT.imageType,
	/** Carries the token Postgres gave the drawing, which lets the page keep one card. */
	tokenHeader: 'x-card-token',
	/** Asks for the card drawn at that time, so an address names one picture for good. */
	versionParam: 'v',
	/**
	 * The form field the world's names travel in beside its pictures, as a JSON list, for the
	 * server's word check on a listed world (PLAN D130), and the most it may weigh.
	 */
	namesField: 'names',
	namesMaxBytes: 262_144,
} as const;

export const CARD_SCHEMES = PREVIEW_SCHEMES;

export function cardPath(worldId: string): string {
	return `/api/worlds/${worldId}/card`;
}

/** Where anyone reads a public world's card in one scheme. */
export function cardUrl(worldId: string, drawnAtMs: number, scheme: ColorScheme): string {
	return `${cardPath(worldId)}/${scheme}?${CARD.versionParam}=${drawnAtMs}`;
}

/** A listed world's card in a scheme; none until the server has drawn one. */
export function cardPicture(
	world: { id: string; cardDrawnAtMs?: number },
	scheme: ColorScheme,
): string | undefined {
	return world.cardDrawnAtMs === undefined
		? undefined
		: cardUrl(world.id, world.cardDrawnAtMs, scheme);
}

/**
 * Keeps the card the render page drew, with the token its address carries. The world's names go
 * with it: the server reads those of a listed world for words the gallery should not show.
 */
export async function keepCard(
	worldId: string,
	token: string,
	pictures: Record<ColorScheme, Blob>,
	names: readonly string[],
): Promise<void> {
	const form = new FormData();
	for (const scheme of CARD_SCHEMES) form.set(scheme, pictures[scheme]);
	form.set(CARD.namesField, JSON.stringify(names));
	const response = await fetch(cardPath(worldId), {
		method: 'POST',
		headers: { [CARD.tokenHeader]: token },
		body: form,
	});
	if (!response.ok) throw new Error(`The card was not kept (${response.status})`);
}
