// In a file of its own, for Pixi asks the browser what it draws with only once.
import { expect, it, onTestFinished } from 'vitest';
import { MapRenderer } from './index';

// Regression: Pixi drew the map by other means, which leave its terrain out: an open sea with a few
// marks on it, and nothing to say why.
it('does not start in a browser without WebGL', async () => {
	const { prototype } = HTMLCanvasElement;
	const own = prototype.getContext;
	const getContext: (this: HTMLCanvasElement, kind: string) => unknown = own;
	prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
		return kind.includes('webgl') ? null : getContext.call(this, kind);
	} as typeof own;
	const host = document.body.appendChild(document.createElement('div'));
	onTestFinished(() => {
		prototype.getContext = own;
		host.remove();
	});
	const started = await MapRenderer.create(host, 0).then(
		() => true,
		() => false,
	);
	expect(started).toBe(false);
	expect(host.children).toHaveLength(0);
});
