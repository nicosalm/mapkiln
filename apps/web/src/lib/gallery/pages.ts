// The gallery's address: which order it is in, and which page, counted from one as people read it.
import { DEFAULT_GALLERY_ORDER, type GalleryOrder } from './gallery';

export const GALLERY_PATH = '/gallery';
export const GALLERY_PARAMS = { order: 'order', page: 'page' } as const;

/** The page an address asks for, from nought; the first for anything not a page number. */
export function pageIndexOf(value: string | null): number {
	const page = Number(value);
	return Number.isInteger(page) && page >= 1 ? page - 1 : 0;
}

/** The address of a page of the gallery, leaving out what is as the gallery opens. */
export function galleryHref(order: GalleryOrder, pageIndex = 0): string {
	const params = new URLSearchParams();
	if (order !== DEFAULT_GALLERY_ORDER) params.set(GALLERY_PARAMS.order, order);
	if (pageIndex > 0) params.set(GALLERY_PARAMS.page, String(pageIndex + 1));
	const query = params.toString();
	return query ? `${GALLERY_PATH}?${query}` : GALLERY_PATH;
}
