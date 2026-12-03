import { describe, expect, it } from 'vitest';
import { fileNameOf } from './download';

describe('fileNameOf', () => {
	it('keeps the letters, digits, spaces, underscores and dashes of a name, in any script', () => {
		expect(fileNameOf('Kestria: the 2nd Age!', 'Untitled', '.png')).toBe('Kestria the 2nd Age.png');
		expect(fileNameOf('Ærøskøbing_west-coast', 'Untitled', '.svg')).toBe(
			'Ærøskøbing_west-coast.svg',
		);
	});

	it('takes the fallback where nothing of the name is left', () => {
		expect(fileNameOf(' ?!/ ', 'Untitled world', '.world')).toBe('Untitled world.world');
	});
});
