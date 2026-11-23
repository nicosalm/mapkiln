// Zod schemas for document records (DATA_MODEL §4). Loose objects keep unknown fields, so
// data written by newer clients survives older code.
import { z } from 'zod';

export const SCHEMA_VERSION = 1;
export const MAX_ROUGHNESS = 1;

export const SurfaceSchema = z.looseObject({
	kind: z.literal('flat'),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	quantum: z.number().positive(),
});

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

export const SurfaceValueSchema = z.looseObject({ surface: z.enum(['land', 'water']) });

export const PaintOpSchema = z.looseObject({
	id: z.string().min(1),
	value: SurfaceValueSchema,
	geom: z.custom<Uint8Array>((value) => value instanceof Uint8Array, 'Expected binary geometry'),
	/** Stroke precision in coordinate units. */
	corridor: z.number().int().nonnegative(),
	roughness: z.number().min(0).max(MAX_ROUGHNESS),
	at: z.number().optional(),
	by: z.string(),
	editedAt: z.number(),
});
export type PaintOpRecord = z.infer<typeof PaintOpSchema>;
