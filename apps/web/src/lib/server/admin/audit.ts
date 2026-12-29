// The admin audit log (PLAN D47): each request of the admin area writes its row before it runs,
// so nothing an admin sees or changes goes unrecorded. A row that cannot be written stops it.
import type { Json } from '../../supabase/database.types';
import type { Supabase } from '../../supabase/types';

export type AdminAction =
	| 'account.search'
	| 'account.view'
	| 'account.suspend'
	| 'account.unsuspend'
	| 'account.delete'
	| 'account.remove_photo'
	| 'account.clear_bio'
	| 'account.clear_website'
	| 'account.reset_display_name'
	| 'account.reset_username'
	| 'entitlement.grant'
	| 'entitlement.end'
	| 'world.transfer'
	| 'world.restore'
	| 'world.view_content'
	| 'world.take_down'
	| 'world.lift_takedown'
	| 'flags.view'
	| 'flags.dismiss'
	| 'reports.dismiss'
	| 'codes.view'
	| 'codes.make'
	| 'codes.delete'
	| 'stats.view'
	| 'stats.signups'
	| 'settings.view'
	| 'settings.discord'
	| 'settings.notice'
	| 'settings.signups'
	| 'settings.report_email';

export interface AuditEntry {
	action: AdminAction;
	targetType: 'query' | 'account' | 'world' | 'stats' | 'flags' | 'codes' | 'settings';
	targetId: string;
	reason?: string;
	metadata?: { [key: string]: Json | undefined };
}

/** Writes the request's row, then runs it. */
export async function audited<T>(
	service: Supabase,
	adminId: string,
	entry: AuditEntry,
	run: () => Promise<T>,
): Promise<T> {
	const { error } = await service.from('admin_audit_log').insert({
		actor_id: adminId,
		action: entry.action,
		target_type: entry.targetType,
		target_id: entry.targetId,
		reason: entry.reason ?? null,
		metadata: entry.metadata ?? null,
	});
	if (error) throw new Error(`The audit log took no row, so nothing ran: ${error.message}`);
	return run();
}
