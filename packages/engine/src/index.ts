export type { AreaLayerId, AreaOp } from './areas';
export {
	createCaches,
	type Derived,
	type DeriveInput,
	deriveMap,
	type EngineCaches,
	groundY,
	previewArea,
	previewStroke,
	type SurfaceLookup,
	type WorldLayers,
} from './derive';
export { type FoldSnapshot, restoreFold, snapshotFold } from './fold-snapshot';
export { ringToPath, signedArea, type WorldFrame } from './geometry';
export { finestStrokeM } from './outline';
export { type StrokeSample, strokeOutline, strokeShape } from './stroke';
export { FoldCache, type SurfaceOp, type SurfaceValue } from './surface';
