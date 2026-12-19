// Figures the admin area shows: a world's size, and a quota, where null is no limit.

/** Sizes are decimal, as the world size limit is (16 MB, PLAN D87). */
const KILOBYTE = 1000;
const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000_000_000;

export function formatBytes(bytes: number | null): string {
	if (bytes === null) return 'Nothing stored yet';
	if (bytes >= GIGABYTE) return `${(bytes / GIGABYTE).toFixed(1)} GB`;
	if (bytes >= MEGABYTE) return `${(bytes / MEGABYTE).toFixed(1)} MB`;
	return `${Math.max(1, Math.round(bytes / KILOBYTE))} KB`;
}

export function formatQuota(value: number | null): string {
	return value === null ? 'No limit' : value.toLocaleString('en-US');
}
