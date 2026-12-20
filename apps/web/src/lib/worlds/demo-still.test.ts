import { climateGenerator } from '@map/packs';
import { describe, expect, it } from 'vitest';
import rendered from '../assets/landing/hero-still.json';
import { OPENING_LATITUDE } from '../components/landing/landing-editor';
import { demoStillOf } from './demo-still';

describe('the landing page’s still', () => {
	it('was rendered from the world, style and view the editor opens on', () => {
		// When this fails, render it again: RENDER_STILLS=1 pnpm --filter web test:e2e hero-still
		expect(rendered.of).toBe(demoStillOf());
	});

	it('shows the latitude the world opens at', () => {
		expect(OPENING_LATITUDE).toBe(climateGenerator.latitudeDeg);
	});
});
