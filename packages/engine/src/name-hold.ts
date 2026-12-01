// A name taken in hand (PLAN D85): where it would stand if it were let go at a point of the
// page, as the last derive set it. The very functions a derive sets names put by hand with
// work it out, so what is shown while a name is dragged is what letting it go gives.
import type { LabelItem } from '@map/scene';
import { DEFAULT_TYPEFACE } from '@map/text';
import type { DeriveInput, EngineCaches } from './derive';
import { LABEL_OFFSET, type NameHeld } from './label-overrides';
import { labelHeld } from './labels';
import { heldAlongAt, lineMiddle } from './line-labels';
import { type GroundPoint, STANDING } from './named-area';
import { poleOf } from './pole';

/** Where a name is taken to: the middle of what it covers, on the page, in world meters. */
export interface NameTaken {
	/** The entity whose name it is. */
	id: string;
	x: number;
	y: number;
	/** A mark's name taken off its places, to stand right there. */
	free?: boolean;
}

/** A name taken in hand: where it would be put, to keep, and its labels as they would be set. */
export interface NameHold {
	held: NameHeld;
	labels: LabelItem[];
}

/** A length on paper as a whole number of offset steps. */
function stepped(mm: number): number {
	return Math.round(mm / LABEL_OFFSET.stepMm) * LABEL_OFFSET.stepMm + 0;
}

/**
 * Where a name would stand if it were let go with the middle of what it covers at a point of the
 * page: a settlement's or a site's in the place round its mark whose middle lies nearest, or
 * taken `free` right there, within reach of its mark; a river's or a road's on its line, as
 * near as its line lets it. Nothing for a name the last derive did not set, or of another kind.
 */
export function nameHeldAt(
	input: DeriveInput,
	caches: EngineCaches,
	taken: NameTaken,
): NameHold | undefined {
	const { faces, typeface = DEFAULT_TYPEFACE } = input;
	const view = caches.labels.view;
	const beside = caches.labels.beside;
	if (!faces || !view) return undefined;
	const name = beside?.named.find(({ id }) => id === taken.id);
	if (beside && name) {
		const { metersPerMm } = view;
		let held: NameHeld;
		if (taken.free) {
			const dx = (taken.x - name.mark.x) / metersPerMm;
			const dy = (taken.y - name.mark.y) / metersPerMm;
			const far = Math.hypot(dx, dy);
			const within = far > LABEL_OFFSET.mostMm ? LABEL_OFFSET.mostMm / far : 1;
			held = { offsetMm: { x: stepped(dx * within), y: stepped(dy * within) } };
		} else {
			let nearest = Number.POSITIVE_INFINITY;
			let place = 0;
			name.spots.spots.forEach(({ box, outside }, rank) => {
				if (outside) return;
				const dx = (box.minX + box.maxX) / 2 - taken.x;
				const dy = (box.minY + box.maxY) / 2 - taken.y;
				const apart = dx * dx + dy * dy;
				if (apart < nearest) {
					nearest = apart;
					place = rank;
				}
			});
			held = { place };
		}
		const label = labelHeld(beside, taken.id, held, metersPerMm);
		return label && { held, labels: [label] };
	}
	const along = heldAlongAt(
		taken.id,
		taken,
		input.style.labels,
		faces,
		view,
		caches.lineLabels,
		input.frame.quantumM,
		typeface,
	);
	return along && { held: { at: along.at }, labels: [along.laid.item] };
}

/**
 * Where a name the map has no room for would stand put by hand where it stands best by itself:
 * a settlement's or a site's in the first of its places round its mark, a river's or a road's
 * at the middle of its line, whatever else is there. Nothing for a name of another kind.
 */
export function nameCrowdedOut(
	input: DeriveInput,
	caches: EngineCaches,
	id: string,
): NameHold | undefined {
	const { faces, typeface = DEFAULT_TYPEFACE } = input;
	const view = caches.labels.view;
	if (!faces || !view) return undefined;
	const beside = caches.labels.beside;
	const name = beside?.named.find((each) => each.id === id);
	if (beside && name) {
		const place = name.spots.spots.findIndex(({ outside }) => !outside);
		if (place < 0) return undefined;
		const held = { place };
		const label = labelHeld(beside, id, held, view.metersPerMm);
		return label && { held, labels: [label] };
	}
	const middle = lineMiddle(id, caches.lineLabels);
	const along =
		middle &&
		heldAlongAt(
			id,
			middle,
			input.style.labels,
			faces,
			view,
			caches.lineLabels,
			input.frame.quantumM,
			typeface,
		);
	return along && { held: { at: along.at }, labels: [along.laid.item] };
}

/**
 * Where an area's name would stand by itself: the roomiest point of the ground the last derive
 * set it across, as a zone's or a polity's name stands. Nothing for a name set across no ground,
 * or one on open water, which reaches over it from its seed.
 */
export function roomiestOf(
	input: DeriveInput,
	caches: EngineCaches,
	id: string,
): GroundPoint | undefined {
	const shape = caches.labels.areas.get(id);
	if (!shape || shape.round) return undefined;
	const { quantumM } = input.frame;
	const pole = poleOf([...shape.rings], (STANDING.withinMm * input.view.metersPerMm) / quantumM);
	return pole && { x: pole.x * quantumM, y: pole.y * quantumM };
}
