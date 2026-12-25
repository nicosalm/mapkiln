// What a named thing's Details asks beside its name and its description (PLAN D139): the fields
// every kind of thing has, then each type's own. Types are named as the engine names them
// ('settlement', 'polity'), which this package cannot import; a test holds the keys to them.

export type DetailFieldType = 'text' | 'number' | 'entity';

export interface DetailField {
	id: string;
	label: string;
	type: DetailFieldType;
	/** For a field that names another thing: the types of thing it may name. */
	targets?: readonly string[];
	/** Shown on the thing such a field names: everything that names it so, under this heading. */
	inverse?: string;
	/** Holds another name of the thing, which a search by name finds as well. */
	isName?: true;
}

export interface DetailFields {
	common: readonly DetailField[];
	byType: Readonly<Record<string, readonly DetailField[]>>;
}
