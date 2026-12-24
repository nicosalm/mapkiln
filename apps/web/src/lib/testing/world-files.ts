// A fixture world of the engine's as a world file, for a test that opens one in the built app.
// The document is made by the commands the editor itself uses.
import {
	createSession,
	createWorldDoc,
	drawRoute,
	exportWorldFile,
	type Flag,
	nameRoute,
	nameThing,
	paintPolity,
	paintStroke,
	paintTerritory,
	paintZone,
	placePiece,
	placePoint,
	type Session,
	writeDetails,
} from '@map/doc';
import type { PieceFeature, Polity } from '@map/engine';
import type { TimedWorld } from '@map/engine/fixtures';
import { fantasyPack } from '@map/packs';
import { NEW_WORLD_INIT } from '../worlds/worlds';

/** What a world file is made from: a fixture world's layers, with whatever else stands on it. */
export type FileWorld = Pick<TimedWorld, 'layers' | 'names'> &
	Partial<
		Pick<TimedWorld, 'polities' | 'entities' | 'zones' | 'points' | 'routes' | 'pieces' | 'flagged'>
	>;

const AREA_LAYERS = ['relief', 'cover'] as const;
/** Fixtures have no clock: everything in a file of one was made at the same moment. */
const NOW = 0;
/** The flag of every realm that has one: it bears a symbol, whose pixels a page has to read. */
const FIXTURE_FLAG: Flag = {
	layout: 'quarters',
	second: 'white',
	third: 'black',
	symbol: { id: 'lion', color: 'black', arrangement: 'one' },
};

/** Gives a realm of a world being made its flag. */
export function flyFlag(session: Session, polityId: string): void {
	writeDetails(session, { id: polityId, flag: FIXTURE_FLAG });
}

/** Stands a fixture's piece on a world being made, for the realm whose color it has. */
export function standPiece(
	session: Session,
	{ id, classId, x, y, color }: PieceFeature,
	name: string,
	polities: readonly Polity[],
): void {
	const own = polities.find((polity) => polity.color === color);
	placePiece(session, {
		entityId: id,
		featureId: `f_${id}`,
		classId,
		name,
		at: { x, y },
		...(own ? { belongs: { field: fantasyPack.pieces.belongsBy, polity: own.id } } : {}),
	});
}

/**
 * The world as a file the worlds page imports, under a title. A zone's strokes are all taken
 * as adding ground, as the fixtures paint them.
 */
export function worldFile(title: string, world: FileWorld): Uint8Array {
	const { layers, polities = [], entities = [], zones = [], points = [], routes = [] } = world;
	const { pieces = [], flagged = [] } = world;
	const doc = createWorldDoc(NEW_WORLD_INIT);
	const session = createSession(doc, 'fixture');
	const nameOf = (id: string) => world.names[id] ?? id;
	for (const op of layers.surface) {
		paintStroke(session, { ...op, target: { layer: 'surface', value: op.value }, now: NOW });
	}
	for (const layer of AREA_LAYERS) {
		for (const op of layers[layer]) {
			paintStroke(session, { ...op, target: { layer, value: op.value }, now: NOW });
		}
	}
	// A polity is founded by the first stroke painted for it: the strokes keep their order, so
	// land painted over another's is whose the fixture says.
	const founded = new Set<string>();
	for (const { id, shape, value } of layers.political) {
		const polity = polities.find((each) => each.id === value);
		if (polity && !founded.has(polity.id)) {
			founded.add(polity.id);
			paintPolity(session, {
				entityId: polity.id,
				classId: polity.classId,
				name: nameOf(polity.id),
				color: polity.color,
				strokes: [{ id, shape }],
				now: NOW,
			});
		} else {
			paintTerritory(session, { entityId: value, stroke: { id, shape }, now: NOW });
		}
	}
	for (const [index, { id, classId, ops }] of zones.entries()) {
		paintZone(session, {
			entityId: id,
			featureId: `zone_${index}`,
			classId,
			name: nameOf(id),
			strokes: ops.map((op) => ({ id: op.id, shape: op.shape })),
			now: NOW,
		});
	}
	for (const [index, { id, kind, classId, x, y, anchor }] of points.entries()) {
		placePoint(session, {
			entityId: id,
			featureId: `f_${index}`,
			kind,
			classId,
			name: nameOf(id),
			at: { x, y },
			...(anchor ? { anchor } : {}),
		});
	}
	// A route that joins another comes after it in the list: it is drawn once that one is.
	for (const { id, classId, path, corridorM, from, to, entityId } of routes) {
		drawRoute(session, {
			featureId: id,
			classId,
			path,
			corridorM,
			...(from ? { from } : {}),
			...(to ? { to } : {}),
		});
		if (entityId) nameRoute(session, { featureId: id, entityId, name: nameOf(entityId) });
	}
	for (const id of flagged) flyFlag(session, id);
	for (const piece of pieces) standPiece(session, piece, nameOf(piece.id), polities);
	for (const { id, type, x, y } of entities) {
		nameThing(session, { id, type, seed: { x, y }, name: nameOf(id) });
	}
	return exportWorldFile(doc, title, NOW);
}
