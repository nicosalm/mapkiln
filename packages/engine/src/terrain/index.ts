export { ClimateCache, climateField, warmthOf } from './climate';
export {
	type Cover,
	CoverCache,
	type CoverClass,
	type CoverKind,
	type CoverOptions,
	coverTiles,
} from './cover';
export {
	groundReader,
	HeightCache,
	heightfield,
	heightReachM,
	maxHeightM,
	peakAt,
	plainFloorM,
	type Summit,
	summitOf,
	tileReadFor,
} from './heightfield';
export {
	LONE_PEAK_OF_LARGEST,
	NO_PEAK_PATCHES,
	PEAK_SCALE,
	type PeakPatch,
	type PeakPatches,
	peakOffsetOf,
	peakScaleOf,
} from './peak-patches';
export { carved, RiverCache } from './rivers';
export {
	SurfaceCache,
	surfaceItems,
	type TerrainSource,
	type TerrainSources,
} from './surface';
export { WatercourseCache, watercourses } from './watercourses';
