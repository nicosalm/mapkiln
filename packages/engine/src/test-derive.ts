// The input tests of a whole derive start from: the fixture sheet in ink, with the fantasy pack.
import { fantasyPack, inkStyle } from '@map/packs';
import type { AreaOp } from './areas';
import type { DeriveInput } from './derive';
import { FIXTURE_EXTENT, FIXTURE_FRAME, FIXTURE_METERS_PER_MM } from './fixtures';
import { circle, op } from './test-fixtures';

export const view = { extent: FIXTURE_EXTENT, metersPerMm: FIXTURE_METERS_PER_MM };
const base = { frame: FIXTURE_FRAME, view, style: inkStyle, content: fantasyPack };
const CANDIDATE_CORRIDOR_M = 60_000;

export function input(layers: Partial<DeriveInput['layers']>): DeriveInput {
	return { ...base, layers: { surface: [], relief: [], cover: [], political: [], ...layers } };
}

export function areaOp(cx: number, cy: number, radius: number, value: string | null): AreaOp {
	return { ...op(circle(cx, cy, radius)), value, corridorM: CANDIDATE_CORRIDOR_M };
}
