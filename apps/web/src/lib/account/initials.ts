/** What stands for the name of an account that has none. */
export const UNNAMED_USER = 'Unnamed user';

/** Letters an avatar shows in place of a photo: the first of each of a name's first two words. */
const INITIALS_LENGTH = 2;

export function initialsOf(name: string): string {
	return name
		.split(/\s+/)
		.map((part) => part[0] ?? '')
		.join('')
		.slice(0, INITIALS_LENGTH)
		.toUpperCase();
}
