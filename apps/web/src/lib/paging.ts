// Lists shown a page at a time: which page an address asks for, counted from one as people read
// it, and the address of another page of the same list.

/** The page an address asks for, from nought; the first for anything not a page number. */
export function pageIndexOf(value: string | null): number {
	const page = Number(value);
	return Number.isInteger(page) && page >= 1 ? page - 1 : 0;
}

/** An address as a page reads it, or as SvelteKit gives it, read-only. */
export interface Address {
	pathname: string;
	searchParams: { toString(): string };
}

/** The address of a page, keeping the rest of the query; the first page leaves its number out. */
export function pageHref(url: Address, param: string, pageIndex: number): string {
	const params = new URLSearchParams(url.searchParams.toString());
	if (pageIndex > 0) params.set(param, String(pageIndex + 1));
	else params.delete(param);
	const query = params.toString();
	return query ? `${url.pathname}?${query}` : url.pathname;
}

/** A page of a list, and how many the whole list holds. */
export interface Page<T> {
	total: number;
	items: T[];
}
