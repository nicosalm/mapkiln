// Treatment renderers by kind. A style names a kind per class; adding a look means adding a
// renderer here and its parameters in the style pack, nothing else.
import type { AreaTreatment, TreatmentKind } from '@map/packs';
import { reeds } from './reeds';
import { trees } from './trees';
import { legible, type MarksRenderer, type Site } from './types';

const RENDERERS: { [K in TreatmentKind]: MarksRenderer<Extract<AreaTreatment, { kind: K }>> } = {
	trees,
	reeds,
};

export function rendererFor(treatment: AreaTreatment): MarksRenderer<AreaTreatment> {
	return RENDERERS[treatment.kind] as MarksRenderer<AreaTreatment>;
}

export type { Glyph, MarksRenderer, Site } from './types';

/** A renderer's glyph for a site, keeping only strokes long enough to read as lines. */
export function legibleMark(
	renderer: MarksRenderer<AreaTreatment>,
	treatment: AreaTreatment,
	site: Site,
	metersPerMm: number,
) {
	return legible(
		renderer.mark(site, treatment, metersPerMm),
		renderer.lineWidthMm(treatment) * metersPerMm,
	);
}
