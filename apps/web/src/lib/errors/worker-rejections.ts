/**
 * Throws what a worker's promises reject with and nothing catches, once: the page hears of a
 * worker's errors and never of its rejections.
 */
export function throwRejections(): void {
	addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
		event.preventDefault();
		setTimeout(() => {
			throw event.reason;
		});
	});
}
