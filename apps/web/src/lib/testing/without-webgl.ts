// A browser that draws nothing on the graphics card, in an end-to-end test: WebGL turned off, or missing.
import type { Page } from '@playwright/test';

/** Takes WebGL and WebGPU from every page opened from here on. */
export async function withoutWebGL(page: Page): Promise<void> {
	await page.addInitScript(() => {
		Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
		const { prototype } = HTMLCanvasElement;
		const own = prototype.getContext;
		const getContext: (this: HTMLCanvasElement, kind: string) => unknown = own;
		prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
			return kind.includes('webgl') ? null : getContext.call(this, kind);
		} as typeof own;
	});
}
