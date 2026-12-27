// What a world may tune (PLAN D61). The packs give every value; a world overrides the ones
// listed here, each within its range, and everything else stays the packs'. A setting is one
// number: where it is read from, and how the world's configuration looks with it changed.
import { type ClimateGenerator, climateGenerator } from './content/climate';
import { type EdgeGenerator, edgeGenerator } from './content/edge';
import { type PointGenerator, pointGenerator } from './content/points';
import { type PoliticalGenerator, politicalGenerator } from './content/political';
import { type RouteGenerator, routeGenerator } from './content/routes';
import { type TerrainGenerator, terrainGenerator } from './content/terrain';
import { type WatercourseGenerator, watercourseGenerator } from './content/watercourses';
import type { StylePack, TerrainStyle } from './styles/types';

/** Everything a world's settings can reach: how its ground and water are made, and how they are shown. */
export interface WorldConfig {
	terrain: TerrainGenerator;
	/** How the edges of painted relief and cover are roughened. */
	edges: EdgeGenerator;
	watercourses: WatercourseGenerator;
	climate: ClimateGenerator;
	political: PoliticalGenerator;
	points: PointGenerator;
	routes: RouteGenerator;
	style: StylePack;
}

export type SettingGroup = 'relief' | 'weather' | 'climate' | 'rivers' | 'light';

export const SETTING_GROUPS: readonly { id: SettingGroup; label: string }[] = [
	{ id: 'climate', label: 'Climate' },
	{ id: 'weather', label: 'Weather' },
	{ id: 'rivers', label: 'Rivers' },
	{ id: 'relief', label: 'Mountains' },
	{ id: 'light', label: 'Light' },
];

export interface WorldSetting {
	/** Stored in world documents: never reused for another meaning. */
	id: string;
	group: SettingGroup;
	label: string;
	/** What it does, in one short sentence under it, where its name does not say. */
	hint?: string;
	min: number;
	max: number;
	/** One without a `counts` steps by a tenth of what the packs give, so each step reads as 0.1× more. */
	step: number;
	/**
	 * What the number counts: meters of height, millimeters on paper, or degrees round the compass or
	 * from the equator. One without says how strong something is, and is shown as times what the packs give.
	 */
	counts?: 'heightM' | 'paperMm' | 'bearingDeg' | 'latitudeDeg';
	/**
	 * A setting that is only on (its `max`) or off (its `min`): shown as a switch, not a slider.
	 * It is stored as the number, like any other.
	 */
	toggle?: true;
	read(config: WorldConfig): number;
	write(config: WorldConfig, value: number): WorldConfig;
}

type Described = Pick<WorldSetting, 'id' | 'group' | 'label' | 'min' | 'max' | 'step'> &
	Partial<Pick<WorldSetting, 'hint' | 'counts' | 'toggle'>>;

/** Keys of a record whose values are numbers. */
type NumberKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];

function ofTerrain(key: NumberKey<TerrainGenerator>, described: Described): WorldSetting {
	return {
		...described,
		read: (config) => config.terrain[key],
		write: (config, value) => ({ ...config, terrain: { ...config.terrain, [key]: value } }),
	};
}

function ofWatercourses(key: NumberKey<WatercourseGenerator>, described: Described): WorldSetting {
	return {
		...described,
		read: (config) => config.watercourses[key],
		write: (config, value) => ({
			...config,
			watercourses: { ...config.watercourses, [key]: value },
		}),
	};
}

function ofClimate(key: NumberKey<ClimateGenerator>, described: Described): WorldSetting {
	return {
		...described,
		read: (config) => config.climate[key],
		write: (config, value) => ({ ...config, climate: { ...config.climate, [key]: value } }),
	};
}

function withTerrainStyle(config: WorldConfig, terrain: Partial<TerrainStyle>): WorldConfig {
	return {
		...config,
		style: { ...config.style, terrain: { ...config.style.terrain, ...terrain } },
	};
}

const FULL_TURN_DEG = 360;
const POLE_DEG = 90;

export const WORLD_SETTINGS: readonly WorldSetting[] = [
	ofTerrain('peakM', {
		id: 'relief.peakHeight',
		group: 'relief',
		label: 'Peak height',
		min: 2_000,
		max: 8_000,
		step: 100,
		counts: 'heightM',
	}),
	ofTerrain('peakSpacingMm', {
		id: 'relief.peakSize',
		group: 'relief',
		label: 'Peak width',
		min: 3,
		max: 10,
		step: 0.2,
		counts: 'paperMm',
	}),
	ofTerrain('peakHollow', {
		id: 'relief.sharpness',
		group: 'relief',
		label: 'Sharpness',
		hint: 'How pointed the summits are.',
		min: 0,
		max: 1,
		step: 0.07,
	}),
	ofTerrain('peakFacet', {
		id: 'relief.ruggedness',
		group: 'relief',
		label: 'Ruggedness',
		hint: 'How angular the peaks are.',
		min: 0,
		max: 1,
		step: 0.075,
	}),
	ofTerrain('foldOfSpacing', {
		id: 'relief.folds',
		group: 'relief',
		label: 'Irregularity',
		hint: 'How uneven the slopes are.',
		min: 0,
		max: 0.3,
		step: 0.01,
	}),
	ofTerrain('foothillWay', {
		id: 'relief.foothills',
		group: 'relief',
		label: 'Foothills',
		hint: 'How far foothills reach into each range.',
		min: 0,
		max: 1,
		step: 0.055,
	}),
	ofTerrain('hillM', {
		id: 'relief.hillHeight',
		group: 'relief',
		label: 'Hill height',
		min: 0,
		max: 800,
		step: 20,
		counts: 'heightM',
	}),
	{
		id: 'relief.tilt',
		group: 'relief',
		label: 'Tilt',
		hint: 'How tall high ground is drawn.',
		min: 0,
		max: 3,
		step: 0.14,
		read: (config) => config.style.terrain.liftMmPerKm,
		write: (config, value) => withTerrainStyle(config, { liftMmPerKm: value }),
	},
	ofWatercourses('windFromDeg', {
		id: 'weather.windFrom',
		group: 'weather',
		label: 'Wind direction',
		hint: 'The direction the wind and rain come from.',
		min: 0,
		max: FULL_TURN_DEG,
		step: 5,
		counts: 'bearingDeg',
	}),
	ofWatercourses('raininess', {
		id: 'weather.rain',
		group: 'weather',
		label: 'Rain',
		hint: 'More rain makes more and larger rivers.',
		min: 0,
		max: 2,
		step: 0.09,
	}),
	ofWatercourses('rainShadow', {
		id: 'weather.rainShadow',
		group: 'weather',
		label: 'Rain shadow',
		hint: 'How dry the land is downwind of mountains.',
		min: 0,
		max: 2,
		step: 0.05,
	}),
	ofWatercourses('evaporation', {
		id: 'weather.evaporation',
		group: 'weather',
		label: 'Evaporation',
		hint: 'How much rain seas add to the land downwind.',
		min: 0,
		max: 1,
		step: 0.05,
	}),
	ofClimate('latitudeDeg', {
		id: 'climate.latitude',
		group: 'climate',
		label: 'Latitude',
		min: -POLE_DEG,
		max: POLE_DEG,
		step: 1,
		counts: 'latitudeDeg',
	}),
	ofClimate('seaIce', {
		id: 'climate.seaIce',
		group: 'climate',
		label: 'Sea ice',
		hint: 'Whether cold seas, lakes and rivers freeze.',
		min: 0,
		max: 1,
		step: 1,
		toggle: true,
	}),
	ofWatercourses('sourceFlow', {
		id: 'rivers.threshold',
		group: 'rivers',
		label: 'Smallest river',
		hint: 'Raise this to hide smaller rivers.',
		min: 3,
		max: 60,
		step: 1.2,
	}),
	ofWatercourses('widthOfRootFlow', {
		id: 'rivers.width',
		group: 'rivers',
		label: 'River width',
		min: 0.01,
		max: 0.08,
		step: 0.003,
	}),
	ofWatercourses('wiggleMm', {
		id: 'rivers.meander',
		group: 'rivers',
		label: 'River bends',
		min: 0,
		max: 1,
		step: 0.05,
		counts: 'paperMm',
	}),
	ofWatercourses('valleyDropM', {
		id: 'rivers.valleyDepth',
		group: 'rivers',
		label: 'Valley depth',
		min: 0,
		max: 200,
		step: 10,
		counts: 'heightM',
	}),
	{
		id: 'light.from',
		group: 'light',
		label: 'Light direction',
		min: 0,
		max: FULL_TURN_DEG,
		step: 5,
		counts: 'bearingDeg',
		read: (config) => config.style.terrain.light.fromDeg,
		write: (config, value) =>
			withTerrainStyle(config, { light: { ...config.style.terrain.light, fromDeg: value } }),
	},
];

/** A world's overrides: setting id to value. Ids no setting has, and values out of range, are tolerated. */
export type SettingValues = Readonly<Record<string, number>>;

/**
 * The configuration a world is derived with: the packs' values, with the world's own where it
 * has set them. A value is kept within its setting's range; an id no setting has is ignored,
 * so a world tuned by a newer app still opens.
 */
export function worldConfig(style: StylePack, values: SettingValues = {}): WorldConfig {
	let config: WorldConfig = {
		terrain: terrainGenerator,
		edges: edgeGenerator,
		watercourses: watercourseGenerator,
		climate: climateGenerator,
		political: politicalGenerator,
		points: pointGenerator,
		routes: routeGenerator,
		style,
	};
	for (const setting of WORLD_SETTINGS) {
		const value = values[setting.id];
		if (value === undefined || !Number.isFinite(value)) continue;
		config = setting.write(config, Math.min(setting.max, Math.max(setting.min, value)));
	}
	return config;
}
