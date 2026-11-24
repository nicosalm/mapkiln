export type { AreaLayerId, AreaOp } from './areas';
export {
	createCaches,
	type Derived,
	type DeriveInput,
	deriveMap,
	type EngineCaches,
	type WorldLayers,
} from './derive';
export { type FoldSnapshot, restoreFold, snapshotFold } from './fold-snapshot';
export { ringToPath, type WorldFrame } from './geometry';
export { finestStrokeM } from './outline';
export { type StrokeSample, strokeShape } from './stroke';
export { FoldCache, type SurfaceOp, type SurfaceValue } from './surface';
