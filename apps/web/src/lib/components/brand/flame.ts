import type { Attachment } from 'svelte/attachments';
import {
	blow,
	FOCUS_PUSH_PER_S,
	flameShape,
	isSettled,
	isUpright,
	PRESSED,
	parseFlame,
	restingFlame,
	stepFlame,
} from './flame-motion';

/**
 * How the kiln in a brand mark answers the link or button around it, which names itself
 * `group/brand`: while it is pointed at or focused, light rises inside the arch, shows through
 * the brick joints where they are drawn, and the flame's heart turns gold, quickly; all of it
 * cools slowly once it is left.
 */
export const FLAME_CLASS = 'fill-brand-flame';
export const GLOW_CLASS =
	'origin-bottom scale-y-50 opacity-0 transition-[opacity,scale] duration-(--duration-cool) [transform-box:fill-box] group-hover/brand:scale-y-100 group-hover/brand:opacity-100 group-hover/brand:duration-(--duration-warm) group-focus-visible/brand:scale-y-100 group-focus-visible/brand:opacity-100 group-focus-visible/brand:duration-(--duration-warm)';
export const JOINT_LIGHT_CLASS =
	'opacity-0 transition-opacity duration-(--duration-cool) group-hover/brand:opacity-100 group-hover/brand:duration-(--duration-warm) group-focus-visible/brand:opacity-100 group-focus-visible/brand:duration-(--duration-warm)';
export const CORE_CLASS = `fill-brand-flame-core ${JOINT_LIGHT_CLASS}`;

const MS_PER_S = 1000;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * Makes the flames drawn in `group` (every path in it, all the same shape) answer the pointer
 * over the link or button the mark stands in (`flame-motion.ts`). Nothing moves where motion
 * is unwanted.
 */
export const flameDraft: Attachment<SVGGElement> = (group) => {
	const control = group.closest('a, button');
	const paths = [...group.querySelectorAll('path')];
	const rest = paths[0]?.getAttribute('d');
	if (!(control instanceof HTMLElement) || !rest) return;
	const flame = parseFlame(rest);
	const motion = restingFlame();
	const reduced = window.matchMedia(REDUCED_MOTION);
	let frame = 0;
	let steppedAt = 0;
	let pointer: { x: number; at: number } | undefined;

	function draw() {
		const d = isUpright(motion) ? rest : flameShape(flame, motion.lean, motion.press);
		for (const path of paths) path.setAttribute('d', d ?? '');
	}

	function step(now: number) {
		stepFlame(motion, (now - steppedAt) / MS_PER_S);
		steppedAt = now;
		draw();
		frame = isSettled(motion) ? 0 : requestAnimationFrame(step);
	}

	function wake() {
		if (reduced.matches || frame) return;
		steppedAt = performance.now();
		frame = requestAnimationFrame(step);
	}

	const listeners: Partial<Record<keyof HTMLElementEventMap, (event: Event) => void>> = {
		pointerenter: (event) => {
			const { clientX, timeStamp } = event as PointerEvent;
			pointer = { x: clientX, at: timeStamp };
		},
		pointermove: (event) => {
			const { clientX, timeStamp } = event as PointerEvent;
			if (pointer) {
				const ms = Math.max(1, timeStamp - pointer.at);
				blow(motion, (clientX - pointer.x) / ms, ms);
			}
			pointer = { x: clientX, at: timeStamp };
			wake();
		},
		pointerleave: () => {
			pointer = undefined;
			motion.pressTarget = 0;
			wake();
		},
		pointerdown: () => {
			motion.pressTarget = PRESSED;
			wake();
		},
		pointerup: () => {
			motion.pressTarget = 0;
			wake();
		},
		pointercancel: () => {
			motion.pressTarget = 0;
			wake();
		},
		focus: () => {
			if (!control.matches(':focus-visible')) return;
			motion.leanPerS += FOCUS_PUSH_PER_S;
			wake();
		},
	};
	for (const [type, listener] of Object.entries(listeners))
		control.addEventListener(type, listener);

	return () => {
		for (const [type, listener] of Object.entries(listeners))
			control.removeEventListener(type, listener);
		cancelAnimationFrame(frame);
		for (const path of paths) path.setAttribute('d', rest);
	};
};
