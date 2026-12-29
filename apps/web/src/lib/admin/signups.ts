// Who signed up over some days, as the server gives it and the admin area's dialog shows it.
import { z } from 'zod';

export const SignupsSchema = z.object({
	total: z.number(),
	/** Those seen again a day or more after signing up, and those who own a world. */
	returned: z.number(),
	withWorlds: z.number(),
	methods: z.array(z.object({ method: z.string(), count: z.number() })),
	items: z.array(
		z.object({
			id: z.uuid(),
			email: z.string().nullable(),
			displayName: z.string().nullable(),
			username: z.string().nullable(),
			photo: z.string().nullable(),
			createdAt: z.string(),
			method: z.string(),
			worlds: z.number(),
		}),
	),
});
export type Signups = z.infer<typeof SignupsSchema>;
