import nico from '../assets/about/nico-480.webp';
import type { Mark } from './marks';

export interface MockAccount {
	name: string;
	photo: string;
	marks: readonly Mark[];
}

/**
 * The person the version history mock (M6) names first among those who made versions: Nico, with
 * both marks, so the mock shows them where they will stand.
 */
export const MOCK_ACCOUNT: MockAccount = {
	name: 'Nico Salm',
	photo: nico,
	marks: ['staff', 'founder'],
};
