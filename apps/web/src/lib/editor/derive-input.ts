// What the engine is asked to derive a world's map from. The editor asks, and so does the
// worlds page ahead of it, for a world about to be opened: both ask through here, so that a
// map prepared ahead is the very map the editor would have asked for.
import { type NamedEntity, type WorldMeta, type WorldRead, worldEdges } from '@map/doc';
import type { DeriveInput, PieceFeature, Polity, WorldFrame } from '@map/engine';
import { type ContentPack, resolveContentPack, resolveStyle, type StylePack } from '@map/packs';
import type { Bounds } from '@map/scene';
import { METERS_PER_MM } from './config';
import { isSeeded } from './names';

/** The world's edges, in meters. */
export function worldBounds({ surface }: WorldMeta): Bounds {
	return worldEdges(surface);
}

export function worldFrame({ surface, seed }: WorldMeta): WorldFrame {
	return { quantumM: surface.quantum, seed };
}

/** A world as it stands, for deriving: what its document holds, with its packs resolved. */
export interface MapState {
	layers: WorldRead['layers'];
	zones: WorldRead['zones'];
	polities: WorldRead['polities'];
	points: WorldRead['points'];
	routes: WorldRead['routes'];
	pieces: WorldRead['pieces'];
	pieceLook: WorldRead['pieceLook'];
	flags: WorldRead['flags'];
	entities: WorldRead['entities'];
	labels: WorldRead['labels'];
	peaks: WorldRead['peaks'];
	settings: WorldRead['settings'];
	style: StylePack;
	typeface: WorldRead['typeface'];
	/** What is shown on the sheet a print is laid on, titled by the world's name, its scale in the world's units. */
	sheet: WorldRead['sheet'];
	title: string;
	/** The line under the title, as the world says it. */
	subtitle?: string;
	units: WorldMeta['units'];
	content: ContentPack;
	frame: WorldFrame;
	bounds: Bounds;
	/** What the weather is worked out within, once the world has been resized (PLAN D133). */
	weather?: Bounds;
}

/** A world's state as its document reads now, under the name it has. */
export function mapState(meta: WorldMeta, read: WorldRead, name: string): MapState {
	return {
		layers: read.layers,
		zones: read.zones,
		polities: read.polities,
		points: read.points,
		routes: read.routes,
		pieces: read.pieces,
		pieceLook: read.pieceLook,
		flags: read.flags,
		entities: read.entities,
		labels: read.labels,
		peaks: read.peaks,
		settings: read.settings,
		style: resolveStyle(read.style),
		typeface: read.typeface,
		sheet: read.sheet,
		title: name,
		...(meta.subtitle ? { subtitle: meta.subtitle } : {}),
		units: meta.units,
		content: resolveContentPack(meta.packs),
		frame: worldFrame(meta),
		bounds: worldBounds(meta),
		...(meta.weather ? { weather: meta.weather } : {}),
	};
}

/**
 * The polity a piece belongs to: the one its Details name in the field the content pack says it
 * belongs by. None where they name none, or one that is gone: the piece is then its own.
 */
export function pieceAllegiance(
	entity: NamedEntity | undefined,
	content: ContentPack,
	polities: readonly Polity[],
): Polity | undefined {
	const value = entity?.fields?.[content.pieces.belongsBy];
	return value && 'entity' in value ? polities.find(({ id }) => id === value.entity) : undefined;
}

/** The pieces as the engine stands them: each in the color of the polity it belongs to. */
function standingPieces({ pieces, entities, polities, content }: MapState): PieceFeature[] {
	if (pieces.length === 0) return [];
	const named = new Map(entities.map((entity) => [entity.id, entity]));
	return pieces.map((piece) => {
		const color = pieceAllegiance(named.get(piece.id), content, polities)?.color;
		return color === undefined ? piece : { ...piece, color };
	});
}

/** What the engine derives the map of a world in that state from. */
export function deriveInput(state: MapState): DeriveInput {
	return {
		layers: state.layers,
		// The engine looks a name's seed up; what the name says is nothing to it. A zone and a
		// polity have no seed: their names stand on the ground painted for them. Nor has a
		// settlement or a site: its name stands where it does.
		entities: state.entities.flatMap(({ id, type, x, y, reachM }) =>
			isSeeded(type) ? [{ id, type, x, y, ...(reachM === undefined ? {} : { reachM }) }] : [],
		),
		zones: state.zones,
		polities: state.polities,
		points: state.points,
		routes: state.routes,
		pieces: standingPieces(state),
		pieceLook: state.pieceLook,
		flagged: Object.keys(state.flags).sort(),
		// What each thing is called: the names set on the map are these.
		names: Object.fromEntries(state.entities.map(({ id, name }) => [id, name])),
		// What the world says of their labels: hidden, sized, put by hand.
		labels: state.labels,
		// What the world says of its peaks: taken away, moved, set larger or smaller.
		peaks: state.peaks,
		frame: state.frame,
		view: {
			extent: state.bounds,
			metersPerMm: METERS_PER_MM,
			...(state.weather ? { weather: state.weather } : {}),
		},
		style: state.style,
		typeface: state.typeface,
		content: state.content,
		settings: state.settings,
		...(state.sheet.length > 0
			? {
					sheet: {
						parts: state.sheet,
						title: state.title,
						...(state.subtitle ? { subtitle: state.subtitle } : {}),
						units: state.units,
					},
				}
			: {}),
	};
}
