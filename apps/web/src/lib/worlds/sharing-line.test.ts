import { expect, it } from 'vitest';
import { sharingLine } from './sharing-line';

it('says who else can see a world and who is in it', () => {
	expect(sharingLine({ visibility: 'private', memberCount: 1 })).toBe('Private, only you');
	expect(sharingLine({ visibility: 'link', memberCount: 3 })).toBe(
		'Anyone with the link, 3 people',
	);
});
