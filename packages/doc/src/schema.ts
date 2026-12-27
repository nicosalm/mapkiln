// Zod schemas for document records (DATA_MODEL §4). Loose objects keep unknown fields, so
// data written by newer clients survives older code.
import { LABEL_SIZE_SCALE, PEAK_SCALE, PIECE_TONES, PLACES_ROUND_A_MARK } from '@map/engine';
import { z } from 'zod';

export const SCHEMA_VERSION = 5;
export const MAX_ROUGHNESS = 1;
/** Room for the longest setting ids, with margin. */
export const MAX_SETTING_ID_LENGTH = 64;
/** Room for the longest pack and style references, with margin. */
export const MAX_REF_LENGTH = 64;
/** Room for a long name, with margin. */
export const MAX_NAME_LENGTH = 120;
/** Room for the longest class ids packs use, with margin. */
export const MAX_CLASS_ID_LENGTH = 64;
/** Room for the ids commands are given, with margin. */
export const MAX_ID_LENGTH = 64;
/** A stroke kept as a line is thinned to no more points than this before it is kept. */
export const MAX_PATH_POINTS = 2_048;
/** At most this many bends are dragged into one route: its way is searched from each to the next. */
export const MAX_ROUTE_BENDS = 32;
/** Room for the realm colors a style may list, with margin. */
export const MAX_COLOR = 64;
/** A description holds this many characters at most, the names it mentions among them. */
export const MAX_DESCRIPTION_LENGTH = 2_000;
/** A subtitle is one line under the title on the sheet (PLAN D133). */
export const MAX_SUBTITLE_LENGTH = 80;
/** A description mentions this many things at most. */
export const MAX_MENTIONS = 100;

export const SurfaceSchema = z.looseObject({
	kind: z.literal('flat'),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	quantum: z.number().positive(),
	/** Where the world's middle lies, in quanta from the origin: none for a world never resized (PLAN D29). */
	originX: z.number().int().optional(),
	originY: z.number().int().optional(),
});
export type Surface = z.infer<typeof SurfaceSchema>;

/**
 * Names a style pack (DATA_MODEL §4.11). Which references mean something is the packs'
 * business: a world naming a style this app does not know is drawn in the default one.
 */
export const StyleRefSchema = z.string().min(1).max(MAX_REF_LENGTH);

export const WorldMetaSchema = z.looseObject({
	schemaVersion: z.number().int().positive(),
	engineVersion: z.number().int().positive(),
	seed: z.number().int(),
	surface: SurfaceSchema,
	/**
	 * Every extent the world has had, in meters, once it has been resized (PLAN D133): what its
	 * climate and rain are worked out within, so moving its edges in leaves its weather alone.
	 */
	weather: z
		.object({ minX: z.number(), minY: z.number(), maxX: z.number(), maxY: z.number() })
		.optional(),
	/** The line under the world's name on the sheet a print is laid on; none where it says nothing. */
	subtitle: z.string().max(MAX_SUBTITLE_LENGTH).optional(),
	surfaceDefault: z.enum(['water', 'land']),
	units: z.enum(['km', 'mi']),
	packs: z.array(z.string()),
	defaultStyle: z.string(),
	/** The typeface the world's names are set in: a name, which may be one this app lacks. */
	typeface: z.unknown().optional(),
	/** How the world's pieces are made: a name, which may be one this app lacks. */
	pieceLook: z.unknown().optional(),
	/** What is shown on the sheet a print is laid on, read on its own (`readSheet`). */
	sheet: z.unknown().optional(),
	/** What the world says of itself, which may mention named things, read on its own (`readDescription`). */
	description: z.unknown().optional(),
});
export type WorldMeta = z.infer<typeof WorldMetaSchema>;

export const PaintRoleSchema = z.enum(['surface', 'relief', 'cover', 'political']);
export type PaintRole = z.infer<typeof PaintRoleSchema>;

const ClassIdSchema = z.string().min(1);

/** What a stroke paints, per layer role. Area layers also accept null: clear the area. */
export const PaintValueSchemas = {
	surface: z.looseObject({ surface: z.enum(['land', 'water']) }),
	relief: z.looseObject({ relief: ClassIdSchema }).nullable(),
	cover: z.looseObject({ cover: ClassIdSchema }).nullable(),
	political: z.looseObject({ entityId: z.string().min(1).max(MAX_ID_LENGTH) }).nullable(),
} as const;
export type PaintLayerRole = keyof typeof PaintValueSchemas;

export const PaintOpSchema = z.looseObject({
	id: z.string().min(1),
	value: z.unknown(),
	geom: z.custom<Uint8Array>((value) => value instanceof Uint8Array, 'Expected binary geometry'),
	/** Stroke precision in coordinate units. */
	corridor: z.number().int().nonnegative(),
	roughness: z.number().min(0).max(MAX_ROUGHNESS),
	at: z.number().optional(),
	by: z.string(),
	editedAt: z.number(),
});
export type PaintOpRecord = z.infer<typeof PaintOpSchema>;

/**
 * One of a world's own settings (PLAN D61): a number under the id of what it tunes. Which ids
 * mean something, and within what range, is the packs' business: a value for an id this app
 * does not know is kept and ignored.
 */
export const SettingIdSchema = z.string().min(1).max(MAX_SETTING_ID_LENGTH);
export const SettingValueSchema = z.number().refine(Number.isFinite, 'Expected a finite number');

const BinarySchema = z.custom<Uint8Array>(
	(value) => value instanceof Uint8Array,
	'Expected binary geometry',
);
export const NameTextSchema = z.string().min(1).max(MAX_NAME_LENGTH);

/**
 * A name, or one that changes over world time (DATA_MODEL §2.5). Nothing writes the second
 * form until there is a time UI; it reads as its base.
 */
export const NameSchema = z.union([
	NameTextSchema,
	z.looseObject({
		base: NameTextSchema,
		keys: z.array(z.looseObject({ at: z.number(), value: NameTextSchema })),
	}),
]);

/**
 * A run of a named thing's description: its own words, or a mention of another named thing by
 * its id, with the name that thing had when it was mentioned, which stands in once it is gone.
 */
export type DescriptionPart = { text: string } | { mention: string; name: string };

/** Read with the fields this app knows of each run: any others a newer app wrote are passed by. */
export const DescriptionPartSchema = z.union([
	z.object({ text: z.string().min(1) }),
	z.object({ mention: z.string().min(1).max(MAX_ID_LENGTH), name: NameTextSchema }),
]);

/**
 * Where a named thing's geometry comes from (DATA_MODEL §4.4): the region of a paint layer
 * that holds a seed point, the watercourse a seed lies on, the features that point at the
 * entity, or whatever the political layer was painted with for it.
 */
export const LocatorSchema = z.union([
	z.looseObject({ kind: z.literal('region'), layerId: z.string().min(1), seed: BinarySchema }),
	z.looseObject({ kind: z.literal('course'), seed: BinarySchema }),
	z.looseObject({ kind: z.literal('features') }),
	z.looseObject({ kind: z.literal('territory') }),
]);
export type LocatorRecord = z.infer<typeof LocatorSchema>;

/**
 * What a zone's stroke does with its ground (DATA_MODEL §4.3): takes it in, or lets it go.
 */
export const ZoneValueSchema = z.looseObject({ in: z.literal(true) }).nullable();

/**
 * A feature, less its strokes (DATA_MODEL §4.3). Which kinds mean something is the reader's
 * business: a feature of a kind this app does not know is kept and passed by.
 */
export const FeatureSchema = z.looseObject({
	kind: z.string().min(1),
	class: z.string().min(1).max(MAX_CLASS_ID_LENGTH),
	entityId: z.string().min(1).max(MAX_ID_LENGTH).optional(),
});

/**
 * What a point feature holds on to (DATA_MODEL §4.5): `to` says what kind of thing. Which
 * kinds mean something is the reader's business: an anchor to a kind this app does not know
 * is kept, and its feature stands where it was put.
 */
export const AnchorSchema = z.looseObject({ to: z.string().min(1).max(MAX_ID_LENGTH) });

/**
 * A feature put on the map at a point (DATA_MODEL §4.3): a settlement, a site. It has a name
 * from the start, so it always names its entity. Its anchor is read on its own, so that an
 * anchor gone wrong costs it nothing but its hold.
 */
export const PointFeatureSchema = z.looseObject({
	kind: z.string().min(1),
	class: z.string().min(1).max(MAX_CLASS_ID_LENGTH),
	entityId: z.string().min(1).max(MAX_ID_LENGTH),
	pos: BinarySchema,
	anchor: z.unknown().optional(),
});

/**
 * The stroke a line was drawn with (DATA_MODEL §4.3): the points it was drawn through, and
 * how far from them, in coordinate units, what is made of it may run.
 */
export const StrokeIntentSchema = z.looseObject({
	points: BinarySchema,
	corridor: z.number().int().min(0),
});

/**
 * A route (DATA_MODEL §4.3): a line drawn from one place to another. It needs no name, so it
 * names no entity. What its ends hold on to is read on its own, so that an anchor gone wrong
 * costs an end nothing but its hold.
 */
export const RouteFeatureSchema = z.looseObject({
	kind: z.literal('route'),
	class: z.string().min(1).max(MAX_CLASS_ID_LENGTH),
	path: StrokeIntentSchema,
	start: z.unknown().optional(),
	end: z.unknown().optional(),
});

/** The entity a route is named by (DATA_MODEL §4.3): read on its own, so a link gone wrong costs the route nothing but its name. */
export const RouteNameSchema = z.string().min(1).max(MAX_ID_LENGTH);

/** An anchor to another feature (DATA_MODEL §4.5): the end of a route at a settlement. */
export const FeatureAnchorSchema = z.looseObject({
	to: z.literal('feature'),
	featureId: z.string().min(1).max(MAX_ID_LENGTH),
});

/**
 * How a name's label is set (DATA_MODEL §4.7), beside what its style says. Read on its own, so
 * that a label gone wrong costs a name nothing but its label; each part is read on its own too,
 * so that one gone wrong costs the label nothing but that part.
 */
export const LabelSchema = z.looseObject({
	placement: z.unknown().optional(),
	hidden: z.unknown().optional(),
	sizeScale: z.unknown().optional(),
});

/**
 * Where a name's label stands: by itself, or where it was put by hand. A zone's or a polity's
 * name stands nearest a point of its ground, a river's or a road's on the point of its line
 * nearest a point, both kept as points of the world; a settlement's or a site's in a place
 * round its mark, or as far from its mark on paper as it was put.
 */
export const PlacedAtSchema = z.looseObject({ manual: z.looseObject({ pos: BinarySchema }) });
export const PlacedRoundSchema = z.looseObject({
	manual: z.looseObject({
		place: z
			.number()
			.int()
			.min(0)
			.max(PLACES_ROUND_A_MARK - 1),
	}),
});
export const PlacedOffSchema = z.looseObject({
	manual: z.looseObject({ offsetMm: z.looseObject({ x: z.number(), y: z.number() }) }),
});
export const LabelPlacementSchema = z.union([
	z.literal('auto'),
	PlacedAtSchema,
	PlacedRoundSchema,
	PlacedOffSchema,
]);

/** A label that is hidden says so; one that is shown says nothing. */
export const LabelHiddenSchema = z.literal(true);

/** How much larger or smaller a name is set than its style says. */
export const LabelSizeScaleSchema = z
	.number()
	.min(LABEL_SIZE_SCALE.least)
	.max(LABEL_SIZE_SCALE.most);

/** A peak, by the id of the scatter point it stands at: its level and cell. */
export const PeakIdSchema = z
	.string()
	.max(MAX_ID_LENGTH)
	.regex(/^\d+:-?\d+:-?\d+$/);

/**
 * One part of a patch (DATA_MODEL §4.6): what it targets, what it does, and with what. Read on
 * its own, so that a part gone wrong costs its patch nothing but that part.
 */
export const PatchSchema = z.looseObject({
	target: z
		.string()
		.min(1)
		.max(MAX_ID_LENGTH * 2),
	action: z.string().min(1),
	value: z.unknown().optional(),
	by: z.string(),
	editedAt: z.number(),
});
export type PatchRecord = z.infer<typeof PatchSchema>;

/** How far a peak was moved, in world meters. */
export const PeakOffsetSchema = z.looseObject({ x: z.number().finite(), y: z.number().finite() });

/** The shape a peak is made in instead of its own, by the id it is registered under. */
export const PeakShapeSchema = z.string().min(1).max(MAX_CLASS_ID_LENGTH);

/** How much larger or smaller a peak is made than its place makes it. */
export const PeakScaleSchema = z.number().min(PEAK_SCALE.least).max(PEAK_SCALE.most);

/**
 * The class of a named thing that has one of its own (DATA_MODEL §4.4): a polity's, as its
 * world's content pack lists it. Which classes mean something is the pack's business.
 */
export const SubtypeSchema = z.string().min(1).max(MAX_CLASS_ID_LENGTH);

/**
 * The color a polity's land is shown in: its number among the realm colors a style has,
 * counted from 1. How many a style has is the style's business. Read on its own, so that a
 * color gone wrong costs a polity nothing but its color.
 */
export const ColorSchema = z.number().int().min(1).max(MAX_COLOR);

/** A piece put on the map (PLAN D161): it has a name from the start, so it always names its entity. */
export const PieceFeatureSchema = z.looseObject({
	kind: z.string().min(1),
	class: z.string().min(1).max(MAX_CLASS_ID_LENGTH),
	entityId: z.string().min(1).max(MAX_ID_LENGTH),
	pos: BinarySchema,
});

/** What a piece that belongs to no polity is made in, where it was given one: read on its own. */
export const PieceToneSchema = z.enum(PIECE_TONES);

/** The colors a flag may take beside the realm colors: every style draws them alike. */
export const FLAG_NEUTRALS = ['white', 'black'] as const;
const HEX_COLOR = /^#[0-9a-f]{6}$/;
/** A color of a flag: a realm color a style lists, by its number, white or black, or any other as `#rrggbb`. */
export const FlagColorSchema = z.union([
	ColorSchema,
	z.enum(FLAG_NEUTRALS),
	z.custom<`#${string}`>((value) => typeof value === 'string' && HEX_COLOR.test(value)),
]);
export type FlagColor = z.infer<typeof FlagColorSchema>;

const FlagPartSchema = z.string().min(1).max(MAX_CLASS_ID_LENGTH);

/**
 * A polity's flag (PLAN D160). Its first color is the polity's own, kept once, unless the flag is
 * given another here. Which layouts, symbols and arrangements there are is the app's business: one it does
 * not know is kept, and drawn as the plainest.
 */
export const FlagSchema = z.object({
	layout: FlagPartSchema,
	first: FlagColorSchema.optional(),
	second: FlagColorSchema,
	third: FlagColorSchema,
	symbol: z
		.object({ id: FlagPartSchema, color: FlagColorSchema, arrangement: FlagPartSchema })
		.optional(),
});
export type Flag = z.infer<typeof FlagSchema>;

/**
 * A named thing. Which types mean something is the engine's business: an entity of a type
 * this app does not know is kept and passed by.
 */
export const EntitySchema = z.looseObject({
	type: z.string().min(1),
	name: NameSchema,
	locator: LocatorSchema,
	label: z.unknown().optional(),
	subtype: z.unknown().optional(),
	color: z.unknown().optional(),
});
