// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { AdminAccess } from '#lib/server/admin/access.js';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** For a request to the admin area, whose it is (`hooks.server.ts`). */
			admin?: AdminAccess;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}
