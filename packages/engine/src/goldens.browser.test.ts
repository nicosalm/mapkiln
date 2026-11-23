// Cross-browser determinism (PLAN §1): Chromium, Firefox and WebKit must derive exactly the
// scene the golden records. Run with `pnpm test:browsers`.
import { describe, expect, it } from 'vitest';
import golden from '../goldens/archipelago.json';
import { archipelagoGolden } from './goldens';

describe('scene goldens in this browser', () => {
	it('archipelago matches its golden', () => {
		expect(archipelagoGolden()).toEqual(golden);
	});
});
