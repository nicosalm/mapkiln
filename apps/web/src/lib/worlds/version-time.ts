// When a version was kept, as the history lists it: by the day, then the time of day.

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dayOfYear = new Intl.DateTimeFormat(undefined, {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
});

function startOfDay(atMs: number): number {
	const at = new Date(atMs);
	return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

/** "Today, 9:40", "Yesterday, 23:00", "28 Nov, 23:00", with the year where it is not this one. */
export function versionTime(atMs: number, nowMs: number): string {
	const today = startOfDay(nowMs);
	const kept = startOfDay(atMs);
	const yesterday = startOfDay(today - 1);
	const when =
		kept === today
			? 'Today'
			: kept === yesterday
				? 'Yesterday'
				: new Date(atMs).getFullYear() === new Date(nowMs).getFullYear()
					? day.format(atMs)
					: dayOfYear.format(atMs);
	return `${when}, ${time.format(atMs)}`;
}
