import { expect, it } from 'vitest';
import { initialsOf } from './initials';

it('takes the first letter of the first two words, in capitals', () => {
	expect(initialsOf('Ada Lane')).toBe('AL');
	expect(initialsOf('ada mary lane')).toBe('AM');
	expect(initialsOf('Nico')).toBe('N');
	expect(initialsOf('nico@salm.dev')).toBe('N');
});
