// What a world may be exported as (PLAN D48, D87): an image up to a width, and whether as SVG.
// The people in a world export it as its owner's plan allows, since only a world's owner pays; a
// guest's own world, and a world shown to someone not in it, as the free tier does. The map is
// drawn in the browser, so this holds the dialog and no server. Where no plan can be read (a copy
// of the app with no accounts, or a browser that cannot ask), nothing is held back.
import { can, type Entitlements, quota } from '../account/entitlements';
import { TIER_LABELS } from '../account/plan';
import { IMAGE_SIZES, type ImageSize } from './sizes';

export interface ExportAllowance {
	/** The widest image, in pixels; null for any width. */
	maxPngPx: number | null;
	svg: boolean;
}

export const EVERYTHING: ExportAllowance = { maxPngPx: null, svg: true };

/**
 * Who is exporting: the world's owner (a guest owns their own), someone else in it, or a visitor
 * to it. It says whose plan a limit is, in the words that say so.
 */
export type Exporter = 'owner' | 'member' | 'visitor';

export function allowanceOf(held: Entitlements | undefined): ExportAllowance {
	if (!held) return EVERYTHING;
	return { maxPngPx: quota(held, 'exportPngPx'), svg: can(held, 'exportSvg') };
}

export function sizeAllowed(allowance: ExportAllowance, size: ImageSize): boolean {
	return allowance.maxPngPx === null || size.longSidePx <= allowance.maxPngPx;
}

/** The largest size the allowance takes; none where it takes not even the smallest. */
export function largestAllowed(allowance: ExportAllowance): ImageSize | undefined {
	return IMAGE_SIZES.findLast((size) => sizeAllowed(allowance, size));
}

/** The plan that lifts a limit of the free tier, as the pricing page names it. */
const PAID_PLANS = TIER_LABELS.supporter;

/** A limit an export has met. */
export interface Limit {
	/** Why, in a sentence. */
	why: string;
	/** Whether it is one a plan would lift that the person does not have, so Pricing is worth a link. */
	upgradable: boolean;
}

/**
 * Why a size is held back from whoever is exporting. `own` is what the plan of someone in
 * another's world allows them, once it is read: whoever has it already is not offered it again.
 */
export function sizeHeldBack(
	size: ImageSize,
	allowance: ExportAllowance,
	exporter: Exporter,
	own?: ExportAllowance,
): Limit {
	const largest = largestAllowed(allowance);
	if (exporter === 'visitor') {
		const why = largest
			? `Visitors can export images up to ${largest.label}.`
			: 'Image export is not available to visitors.';
		return { why, upgradable: false };
	}
	if (exporter === 'member' && (!own || sizeAllowed(own, size))) {
		const most = largest ? `images up to ${largest.label}` : 'no images';
		return { why: `The plan of this world’s owner allows ${most}.`, upgradable: false };
	}
	const why =
		exporter === 'member'
			? `${size.label} is available when the world’s owner has ${PAID_PLANS}.`
			: `${size.label} comes with ${PAID_PLANS}.`;
	return { why, upgradable: true };
}

/** Why SVG is held back from whoever is exporting, as `sizeHeldBack` says it of a size. */
export function svgHeldBack(exporter: Exporter, own?: ExportAllowance): Limit {
	if (exporter === 'visitor') {
		return { why: 'Only members of this world can export SVG.', upgradable: false };
	}
	if (exporter === 'member' && (!own || own.svg)) {
		return {
			why: 'The plan of this world’s owner does not include SVG export.',
			upgradable: false,
		};
	}
	const why =
		exporter === 'member'
			? `SVG export is available when the world’s owner has ${PAID_PLANS}.`
			: `SVG export comes with ${PAID_PLANS}.`;
	return { why, upgradable: true };
}
