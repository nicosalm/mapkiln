// Business days, as the wait after a counter-notice is counted (17 U.S.C. § 512(g)): Saturdays and
// Sundays are passed over. Public holidays are not known here, so a wait that spans one ends a
// day later than this says.

const DAY_MS = 24 * 60 * 60 * 1000;
const SUNDAY = 0;
const SATURDAY = 6;

const isBusinessDay = (dayMs: number) => {
	const weekday = new Date(dayMs).getUTCDay();
	return weekday !== SATURDAY && weekday !== SUNDAY;
};

/** The start of the day, in UTC, that is `count` business days after the day of `fromMs`. */
export function addBusinessDays(fromMs: number, count: number): number {
	let dayMs = Math.floor(fromMs / DAY_MS) * DAY_MS;
	for (let left = count; left > 0; ) {
		dayMs += DAY_MS;
		if (isBusinessDay(dayMs)) left--;
	}
	return dayMs;
}
