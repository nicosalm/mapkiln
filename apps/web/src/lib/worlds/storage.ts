// Guest worlds live only in this browser, which may evict site data under storage pressure
// (Safari especially). Asking for persistent storage makes eviction much less likely.

export type PersistenceResult = 'persisted' | 'best-effort' | 'unsupported';

export async function requestPersistentStorage(): Promise<PersistenceResult> {
	if (!navigator.storage?.persist) return 'unsupported';
	try {
		if (await navigator.storage.persisted()) return 'persisted';
		return (await navigator.storage.persist()) ? 'persisted' : 'best-effort';
	} catch {
		return 'unsupported';
	}
}
