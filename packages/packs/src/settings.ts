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
	{ id: 'relief', label: 'Mountains' },
	{ id: 'weather', label: 'Weather' },
	{ id: 'climate', label: 'Climate' },
	{ id: 'rivers', label: 'Rivers' },
	{ id: 'light', label: 'Light' },
];

export interface WorldSetting {
	/** Stored in world documents: never reused for another meaning. */
	id: string;
	group: SettingGroup;
	label: string;
	/** What it changes, in a sentence. */
	hint: string;
	min: number;
	max: number;
	step: number;
	/** What follows the number where it is shown, such as a unit. */
	suffix?: string;
	/**
	 * A setting that is only on (its `max`) or off (its `min`): shown as a switch, not a slider.
	 * It is stored as the number, like any other.
	 */
	toggle?: true;
	read(config: WorldConfig): number;
	write(config: WorldConfig, value: number): WorldConfig;
}

type Described = Pick<WorldSetting, 'id' | 'group' | 'label' | 'hint' | 'min' | 'max' | 'step'> &
	Partial<Pick<WorldSetting, 'suffix' | 'toggle'>>;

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
		hint: 'How high the tallest mountains stand.',
		min: 2_000,
		max: 8_000,
		step: 100,
		suffix: ' m',
	}),
	ofTerrain('peakSpacingMm', {
		id: 'relief.peakSize',
		group: 'relief',
		label: 'Peak size',
		hint: 'How large the biggest peaks are across. Wide ranges get the biggest.',
		min: 3,
		max: 10,
		step: 0.2,
		suffix: ' mm',
	}),
	ofTerrain('peakHollow', {
		id: 'relief.sharpness',
		group: 'relief',
		label: 'Sharpness',
		hint: 'How pointed peaks are: straight slopes at one end, steep summits with long skirts at the other.',
		min: 0,
		max: 1,
		step: 0.05,
	}),
	ofTerrain('peakFacet', {
		id: 'relief.ruggedness',
		group: 'relief',
		label: 'Ruggedness',
		hint: 'How cut into flat faces and ridges peaks are, from round to faceted.',
		min: 0,
		max: 1,
		step: 0.05,
	}),
	ofTerrain('foldOfSpacing', {
		id: 'relief.folds',
		group: 'relief',
		label: 'Folds',
		hint: 'How far slopes bend out of true, so no peak is a perfect cone.',
		min: 0,
		max: 0.3,
		step: 0.01,
	}),
	ofTerrain('foothillWay', {
		id: 'relief.foothills',
		group: 'relief',
		label: 'Foothills',
		hint: 'How far into a range its low outer belt reaches before peaks stand at full height.',
		min: 0,
		max: 1,
		step: 0.05,
	}),
	ofTerrain('hillM', {
		id: 'relief.hillHeight',
		group: 'relief',
		label: 'Hill height',
		hint: 'How high rolling ground swells where hills are painted.',
		min: 0,
		max: 800,
		step: 20,
		suffix: ' m',
	}),
	{
		id: 'relief.tilt',
		group: 'relief',
		label: 'Tilt',
		hint: 'How far high ground is drawn up the page. At zero the map is seen from straight above.',
		min: 0,
		max: 3,
		step: 0.1,
		read: (config) => config.style.terrain.liftMmPerKm,
		write: (config, value) => withTerrainStyle(config, { liftMmPerKm: value }),
	},
	ofWatercourses('windFromDeg', {
		id: 'weather.windFrom',
		group: 'weather',
		label: 'Wind from',
		hint: 'The bearing the wind blows from. Rain falls on the side of the land and the mountains it reaches first.',
		min: 0,
		max: FULL_TURN_DEG,
		step: 5,
		suffix: '°',
	}),
	ofWatercourses('raininess', {
		id: 'weather.rain',
		group: 'weather',
		label: 'Rain',
		hint: 'How much of the air’s moisture falls as rain. More rain, more and larger rivers.',
		min: 0,
		max: 2,
		step: 0.05,
	}),
	ofWatercourses('rainShadow', {
		id: 'weather.rainShadow',
		group: 'weather',
		label: 'Rain shadow',
		hint: 'How much high ground wrings out of the air, leaving the land beyond it drier.',
		min: 0,
		max: 2,
		step: 0.05,
	}),
	ofWatercourses('evaporation', {
		id: 'weather.evaporation',
		group: 'weather',
		label: 'Evaporation',
		hint: 'How much moisture the air takes up over the sea and lakes.',
		min: 0,
		max: 1,
		step: 0.05,
	}),
	ofClimate('latitudeDeg', {
		id: 'climate.latitude',
		group: 'climate',
		label: 'Latitude',
		hint: 'Where on its planet the middle of the map lies: 0 at the equator, 90 at the north pole, below zero in the south, where the cold lies southward. Between two climates the map holds some of each.',
		min: -POLE_DEG,
		max: POLE_DEG,
		step: 1,
		suffix: '°',
	}),
	ofClimate('seaIce', {
		id: 'climate.seaIce',
		group: 'climate',
		label: 'Sea ice',
		hint: 'Whether cold seas, lakes and rivers freeze over. Off leaves all water open, however far north or south.',
		min: 0,
		max: 1,
		step: 1,
		toggle: true,
	}),
	ofWatercourses('sourceFlow', {
		id: 'rivers.threshold',
		group: 'rivers',
		label: 'River threshold',
		hint: 'How much water must gather before a river shows. Lower gives more rivers, reaching farther upstream.',
		min: 3,
		max: 60,
		step: 1,
	}),
	ofWatercourses('widthOfRootFlow', {
		id: 'rivers.width',
		group: 'rivers',
		label: 'River width',
		hint: 'How wide rivers are drawn for the water they carry.',
		min: 0.01,
		max: 0.08,
		step: 0.005,
	}),
	ofWatercourses('wiggleMm', {
		id: 'rivers.meander',
		group: 'rivers',
		label: 'Meander',
		hint: 'How far rivers turn aside along their way on open ground.',
		min: 0,
		max: 1,
		step: 0.05,
		suffix: ' mm',
	}),
	ofWatercourses('valleyDropM', {
		id: 'rivers.valleyDepth',
		group: 'rivers',
		label: 'Valley depth',
		hint: 'How far the land falls toward rivers and along dry valleys.',
		min: 0,
		max: 200,
		step: 10,
		suffix: ' m',
	}),
	{
		id: 'light.from',
		group: 'light',
		label: 'Light from',
		hint: 'The bearing the light comes from. Slopes facing it are lit, slopes facing away are shaded.',
		min: 0,
		max: FULL_TURN_DEG,
		step: 5,
		suffix: '°',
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
