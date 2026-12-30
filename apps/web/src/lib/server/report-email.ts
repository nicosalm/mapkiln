// Where staff are told of reports, set in the admin area. It is kept in R2 and not beside the other
// settings in Postgres: it is a person's address, which a report's own request must read, and there
// only the service role could, which no route but the admin area's may use (docs/architecture.md). No route
// serves the object.
import { z } from 'zod';

export const REPORT_EMAIL_OBJECT = 'settings/report-email';

const EmailSchema = z.email();
type Blobs = Pick<R2Bucket, 'get' | 'put'>;

/** The address in what was typed; none where it is no address. */
export function emailIn(text: string): string | undefined {
	return EmailSchema.safeParse(text.trim()).data;
}

/** The address set, or `otherwise`, the deployment's own, where none is or R2 cannot say. */
export async function reportEmail(
	blobs: Blobs | undefined,
	otherwise: string | undefined,
): Promise<string | undefined> {
	try {
		const set = await (await blobs?.get(REPORT_EMAIL_OBJECT))?.text();
		return emailIn(set ?? '') ?? otherwise;
	} catch {
		return otherwise;
	}
}

export async function setReportEmail(blobs: Blobs, email: string): Promise<void> {
	await blobs.put(REPORT_EMAIL_OBJECT, email);
}
