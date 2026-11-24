// Zod schemas for document records (DATA_MODEL §4). Loose objects keep unknown fields, so
// data written by newer clients survives older code.
import { z } from 'zod';

export const SCHEMA_VERSION = 3;
export const MAX_ROUGHNESS = 1;
/** Room for the longest setting ids, with margin. */
export const MAX_SETTING_ID_LENGTH = 64;
/** Room for the longest pack and style references, with margin. */
export const MAX_REF_LENGTH = 64;

export const SurfaceSchema = z.looseObject({
	kind: z.literal('flat'),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	quantum: z.number().positive(),
});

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
	surfaceDefault: z.enum(['water', 'land']),
	units: z.enum(['km', 'mi']),
	packs: z.array(z.string()),
	defaultStyle: z.string(),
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
