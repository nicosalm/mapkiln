import { type DeriveInput, deriveInkMap } from '@map/engine';
import { expose } from 'comlink';

const api = {
	derive(input: DeriveInput) {
		return deriveInkMap(input);
	},
};

export type EngineApi = typeof api;

expose(api);
