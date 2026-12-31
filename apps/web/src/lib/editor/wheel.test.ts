import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRISK_PX, type SwipeEvent, swipe } from '../testing/swipe';
import { ZOOM_STEP } from './config';
import { Wheel, type WheelInput, type WheelStep } from './wheel';

const PIXELS = 0;
const LINES = 1;
const RETINA = 2;
const BROWSERS = {
	chrome: { platform: 'MacIntel', vendor: 'Google Inc.', maxTouchPoints: 0 },
	safari: { platform: 'MacIntel', vendor: 'Apple Computer, Inc.', maxTouchPoints: 0 },
	firefox: { platform: 'MacIntel', vendor: '', maxTouchPoints: 0 },
	iPad: { platform: 'MacIntel', vendor: 'Apple Computer, Inc.', maxTouchPoints: 5 },
	windows: { platform: 'Win32', vendor: 'Google Inc.', maxTouchPoints: 0 },
};
/** How far Chrome zooms a page. */
const PAGE_ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
/** What `wheelDeltaY` counts for a pixel of a trackpad's on a Mac, and for a notch anywhere. */
const PER_PIXEL = 3;
const PER_NOTCH = 120;
/** A swipe with Command may move the map this far before it is told from the last one, still coasting. */
const NUDGE_PX = 30;
/** How far a Mac's slowest notch goes: a tenth of a line of 40 pixels, as it rounds one. */
const SLOW_NOTCH_PX = 4.000244140625;

function wheelIn(browser: keyof typeof BROWSERS, pageZoom = 1): Wheel {
	vi.stubGlobal('navigator', BROWSERS[browser]);
	vi.stubGlobal('devicePixelRatio', RETINA * pageZoom);
	return new Wheel();
}

const event = (init: Partial<WheelInput>): WheelInput => ({
	ctrlKey: false,
	metaKey: false,
	deltaMode: PIXELS,
	DOM_DELTA_PIXEL: PIXELS,
	deltaX: 0,
	deltaY: 0,
	timeStamp: 0,
	...init,
});

/** A swipe's event as a Mac's browsers give it. */
const onMac = ({ deltaX, deltaY, timeStamp }: SwipeEvent, more: Partial<WheelInput> = {}) =>
	event({ deltaX, deltaY, timeStamp, wheelDeltaY: -PER_PIXEL * deltaY, ...more });

/**
 * Swipes of every pace, up and down. As on record, the first event goes a few pixels, and the fingers
 * come to a steady pace before they are lifted.
 */
const swipes = fc
	.record({
		firstPx: fc.integer({ min: 1, max: 8 }),
		grows: fc.double({ min: 1.2, max: 4, noNaN: true }),
		steadyPx: fc.integer({ min: 4, max: 240 }),
		steadyFor: fc.integer({ min: 4, max: 16 }),
		strayPx: fc.integer({ min: 1, max: 30 }),
		keeps: fc.double({ min: 0.85, max: 0.97, noNaN: true }),
		direction: fc.constantFrom(1 as const, -1 as const),
	})
	.map(({ firstPx, grows, steadyPx, steadyFor, ...shape }) => {
		const fingersPx: number[] = [];
		for (let px = firstPx; px < steadyPx; px *= grows) fingersPx.push(Math.round(px));
		return { ...shape, fingersPx: [...fingersPx, ...Array(steadyFor).fill(steadyPx)] };
	});

/** The events as a busy page is given them: those of one frame as one, at the time of the last. */
function merged(events: WheelInput[], frameMs: number): WheelInput[] {
	const out: WheelInput[] = [];
	let frame = Number.NaN;
	for (const next of events) {
		const last = out.at(-1);
		const at = Math.floor(next.timeStamp / frameMs);
		const alike = last?.metaKey === next.metaKey && last?.ctrlKey === next.ctrlKey;
		if (last && at === frame && alike) {
			const deltaX = last.deltaX + next.deltaX;
			const deltaY = last.deltaY + next.deltaY;
			out[out.length - 1] = { ...next, deltaX, deltaY, wheelDeltaY: -PER_PIXEL * deltaY };
		} else out.push(next);
		frame = at;
	}
	return out;
}

const factorOf = (step: WheelStep) => (step.kind === 'zoom' ? step.factor : 1);
/** Turns the wheel by every event, and gives those that zoomed. */
const zoomed = (wheel: Wheel, events: WheelInput[]) =>
	events.filter((each) => wheel.turn(each).kind === 'zoom');

afterEach(() => vi.unstubAllGlobals());

describe('Wheel', () => {
	it.each(['chrome', 'safari', 'firefox', 'iPad'] as const)(
		'pans just as far as a trackpad is swiped, however fast, in %s',
		(browser) => {
			fc.assert(
				fc.property(swipes, (shape) => {
					const wheel = wheelIn(browser);
					const events = swipe(shape);
					const by = { x: 0, y: 0 };
					for (const sent of events) {
						const step = wheel.turn(onMac(sent));
						if (step.kind !== 'pan') continue;
						by.x += step.byPx.x;
						by.y += step.byPx.y;
					}
					expect(by.x).toBeCloseTo(-events.reduce((sum, { deltaX }) => sum + deltaX, 0));
					expect(by.y).toBeCloseTo(-events.reduce((sum, { deltaY }) => sum + deltaY, 0));
				}),
			);
		},
	);

	it('pans as a trackpad is swiped over a page zoomed in the browser', () => {
		fc.assert(
			fc.property(swipes, fc.constantFrom(...PAGE_ZOOMS), (shape, pageZoom) => {
				const events = swipe(shape).map(({ deltaX, deltaY, timeStamp, coasting }) =>
					event({
						deltaX: deltaX / pageZoom,
						deltaY: deltaY / pageZoom,
						timeStamp,
						wheelDeltaY: Math.trunc((-PER_PIXEL * deltaY) / pageZoom),
						momentum: coasting,
					}),
				);
				expect(zoomed(wheelIn('chrome', pageZoom), events)).toEqual([]);
			}),
		);
	});

	it('pans as a Windows touchpad is swiped', () => {
		fc.assert(
			fc.property(swipes, (shape) => {
				const events = swipe(shape).map((sent) => onMac(sent, { wheelDeltaY: -sent.deltaY }));
				expect(zoomed(wheelIn('windows'), events)).toEqual([]);
			}),
		);
	});

	it.each([
		['Chrome', 'chrome', { deltaY: -SLOW_NOTCH_PX, wheelDeltaY: PER_NOTCH }],
		['Safari', 'safari', { deltaY: -SLOW_NOTCH_PX, wheelDeltaY: 12 }],
		['Firefox', 'firefox', { deltaY: -1, deltaMode: LINES, wheelDeltaY: 48 }],
		['Chrome on Windows', 'windows', { deltaY: -100, wheelDeltaY: PER_NOTCH }],
	] as const)(
		'comes closer at every notch of a mouse’s wheel, slow or fast, in %s',
		(_, browser, notch) => {
			const wheel = wheelIn(browser);
			// Two slow notches, then a spin, whose distances a Mac makes up as it goes.
			for (const [timeStamp, faster] of [
				[0, 1],
				[900, 1],
				[1000, 4.25],
				[1100, 14.5],
				[1200, 56],
			] as const) {
				const step = wheel.turn(event({ ...notch, deltaY: notch.deltaY * faster, timeStamp }));
				expect(step).toMatchObject({ kind: 'zoom', asked: false });
				expect(factorOf(step)).toBeGreaterThan(1);
				expect(factorOf(step)).toBeLessThanOrEqual(ZOOM_STEP);
			}
		},
	);

	it('goes farther away as a mouse’s wheel turns the other way, by a step at most', () => {
		const step = wheelIn('firefox').turn(event({ deltaY: 6, deltaMode: LINES }));
		expect(factorOf(step)).toBeCloseTo(1 / ZOOM_STEP);
	});

	it('knows a notch over a page zoomed in the browser', () => {
		for (const pageZoom of PAGE_ZOOMS) {
			const notch = event({
				deltaY: -SLOW_NOTCH_PX / pageZoom,
				wheelDeltaY: Math.trunc(PER_NOTCH / pageZoom),
			});
			expect(wheelIn('chrome', pageZoom).turn(notch).kind).toBe('zoom');
		}
	});

	it('pans sideways by a mouse’s wheel that turns sideways, as it does with Shift', () => {
		const step = wheelIn('firefox').turn(event({ deltaX: 2, deltaMode: LINES }));
		expect(step).toMatchObject({ kind: 'pan', byPx: { x: -80 } });
	});

	it('takes no fraction of a pixel an iPad’s trackpad gives for a mouse’s wheel', () => {
		expect(wheelIn('iPad').turn(event({ deltaY: 2.5, wheelDeltaY: -7 })).kind).toBe('pan');
		expect(wheelIn('safari').turn(event({ deltaY: 2.5, wheelDeltaY: -7 })).kind).toBe('zoom');
	});

	// A page that stood still as a swipe began is told its first events as one, of any distance.
	it.each([
		['chrome', 40],
		['windows', 63],
	] as const)(
		'takes a swipe for a mouse’s wheel no longer than it looks like one, in %s',
		(browser, firstPx) => {
			const wheel = wheelIn(browser);
			const [first, ...rest] = swipe({ fingersPx: [firstPx, 47, 52, 58, 61], strayPx: 0 });
			if (!first) throw new Error('The swipe has no events');
			const perPixel = browser === 'windows' ? 1 : PER_PIXEL;
			const sent = (each: SwipeEvent) => onMac(each, { wheelDeltaY: -perPixel * each.deltaY });
			expect(factorOf(wheel.turn(sent(first)))).toBeGreaterThanOrEqual(1 / ZOOM_STEP);
			expect(zoomed(wheel, rest.map(sent))).toEqual([]);
		},
	);

	// Firefox gives pixels, and calls them that, once a distance is read before its unit.
	it('asks Firefox for the unit before the distances', () => {
		let asked = false;
		let unread = true;
		const notch = {
			...event({}),
			get deltaMode() {
				if (unread) asked = true;
				return asked ? LINES : PIXELS;
			},
			get deltaY() {
				unread = false;
				return asked ? -1 : -19.2;
			},
		};
		expect(wheelIn('firefox').turn(notch).kind).toBe('zoom');
	});

	it.each([
		['as they are made', 1],
		['a frame’s as one', 17],
		['two frames’ as one', 33],
	])(
		'goes on panning when Command or Ctrl is pressed while a swipe coasts, its events told %s',
		(_, frameMs) => {
			fc.assert(
				fc.property(swipes, fc.nat(), fc.constantFrom('metaKey', 'ctrlKey'), (shape, at, key) => {
					const events = swipe(shape);
					// Nobody presses a key in the very frame the fingers are lifted.
					const lifted = events.findIndex(({ coasting }) => coasting) + 2;
					const pressed = lifted + (at % (events.length - lifted));
					const sent = events.map((each, i) => onMac(each, { [key]: i >= pressed }));
					const wheel = wheelIn('firefox');
					const zooms = merged(sent, frameMs).filter((each) => {
						wheel.ctrlDown = each.ctrlKey;
						return wheel.turn(each).kind === 'zoom';
					});
					expect(zooms).toEqual([]);
				}),
			);
		},
	);

	// As a busy page was seen to be told of a swipe: an event late, and the next right after it.
	it.each([
		['fast', [187, 176, 170, 164, 159, 153, 148, 144, 138], [17, 19, 24, 6, 36, 23, 8, 16, 17]],
		['slow', [31, 28, 26, 24, 22, 20, 19, 17, 16], [17, 23, 10, 17, 21, 18, 0, 18, 25]],
	])(
		'goes on panning as Command is pressed, though the events of a %s one are told unevenly',
		(_, px, gapsMs) => {
			let timeStamp = 0;
			const events = px.map((deltaY, i) => {
				timeStamp += gapsMs[i] ?? 0;
				return event({ deltaY, timeStamp, wheelDeltaY: -PER_PIXEL * deltaY, metaKey: i > 1 });
			});
			expect(zoomed(wheelIn('safari'), events)).toEqual([]);
		},
	);

	it('zooms a swipe begun with Command to its end, though the key is let go as it coasts', () => {
		const wheel = wheelIn('firefox');
		for (const sent of swipe({ fingersPx: BRISK_PX }))
			expect(wheel.turn(onMac(sent, { metaKey: !sent.coasting }))).toMatchObject({
				kind: 'zoom',
				asked: true,
			});
	});

	it('zooms by a new swipe with Command, though the last one still coasted', () => {
		fc.assert(
			fc.property(
				swipes,
				swipes,
				fc.nat(),
				fc.integer({ min: 40, max: 390 }),
				(last, next, at, gapMs) => {
					const coasted = swipe(last);
					const lifted = coasted.findIndex(({ coasting }) => coasting);
					const until = coasted.slice(0, lifted + 1 + (at % (coasted.length - lifted)));
					const wheel = wheelIn('firefox');
					for (const sent of until) wheel.turn(onMac(sent));
					const startMs = (until.at(-1)?.timeStamp ?? 0) + gapMs;
					const events = swipe({ ...next, startMs }).map((sent) => onMac(sent, { metaKey: true }));
					const kinds = events.map((each) => wheel.turn(each).kind);
					const told = kinds.indexOf('zoom');
					expect(told).toBeGreaterThanOrEqual(0);
					expect(kinds.slice(told)).not.toContain('pan');
					const panned = events
						.slice(0, told)
						.reduce((sum, { deltaY }) => sum + Math.abs(deltaY), 0);
					expect(panned).toBeLessThanOrEqual(NUDGE_PX);
				},
			),
		);
	});

	it('believes a browser that says whether a swipe coasts, whatever its pace', () => {
		const wheel = wheelIn('chrome');
		const kind = (deltaY: number, timeStamp: number, momentum: boolean) =>
			wheel.turn(event({ deltaY, timeStamp, momentum, metaKey: true })).kind;
		wheel.turn(event({ deltaY: 40, timeStamp: 0, momentum: false }));
		expect(kind(38, 17, true)).toBe('pan');
		expect(kind(400, 34, true)).toBe('pan');
		expect(kind(400, 51, false)).toBe('zoom');
		expect(kind(380, 68, true)).toBe('zoom');
	});

	it('takes a swipe that coasts in from elsewhere on the page for one that pans, whatever was held before', () => {
		const wheel = wheelIn('chrome');
		wheel.turn(event({ deltaY: 40, metaKey: true, momentum: false }));
		const later = event({
			deltaY: 40,
			wheelDeltaY: -PER_NOTCH,
			metaKey: true,
			momentum: true,
			timeStamp: 1000,
		});
		expect(wheel.turn(later).kind).toBe('pan');
	});

	it('zooms by a swipe or a turn with Ctrl held, and pans again once it is let go', () => {
		const wheel = wheelIn('windows');
		wheel.ctrlDown = true;
		const held = { ctrlKey: true, momentum: false };
		expect(wheel.turn(event({ deltaY: 7, ...held }))).toMatchObject({ kind: 'zoom', asked: true });
		expect(wheel.turn(event({ deltaY: 30, timeStamp: 8, ...held })).kind).toBe('zoom');
		// It coasts on as it was begun, with the key still down or not.
		expect(wheel.turn(event({ deltaY: 28, timeStamp: 25, momentum: true })).kind).toBe('zoom');
		expect(wheel.turn(event({ deltaY: 5, timeStamp: 60, momentum: false })).kind).toBe('pan');
	});

	it('zooms by a pinch while a swipe coasts, though the page never heard that Ctrl was let go', () => {
		const wheel = wheelIn('firefox');
		wheel.ctrlDown = true;
		const coasting = swipe({ fingersPx: [1, 3, 5, 5, 5, 5] }).slice(0, 8);
		for (const sent of coasting) wheel.turn(onMac(sent));
		// It goes on at the pace of the swipe, which tells the two apart by nothing but the key.
		const timeStamp = (coasting.at(-1)?.timeStamp ?? 0) + 17;
		const pinch = event({ ctrlKey: true, deltaY: -9, timeStamp });
		expect(wheel.turn(pinch)).toMatchObject({ kind: 'zoom', asked: true });
	});

	it('zooms by every swipe up or down where a mouse is chosen, by a step at most', () => {
		fc.assert(
			fc.property(swipes, (shape) => {
				const wheel = wheelIn('firefox');
				for (const sent of swipe(shape)) {
					const step = wheel.turn(onMac(sent), 'mouse');
					expect(step).toMatchObject({ kind: 'zoom', asked: false });
					expect(factorOf(step)).toBeLessThanOrEqual(ZOOM_STEP);
				}
			}),
		);
	});

	it('pans by a mouse’s wheel where a trackpad is chosen, and zooms with Command or a pinch still', () => {
		const wheel = wheelIn('windows');
		expect(wheel.turn(event({ deltaY: 100 }), 'trackpad')).toMatchObject({
			kind: 'pan',
			byPx: { y: -100 },
		});
		const held = event({ deltaY: 100, metaKey: true, timeStamp: 1000 });
		expect(wheel.turn(held, 'trackpad').kind).toBe('zoom');
		const pinch = event({ deltaY: -3, ctrlKey: true, timeStamp: 2000 });
		expect(wheel.turn(pinch, 'trackpad').kind).toBe('zoom');
	});

	it('zooms by a pinch while a swipe coasts, and pans on after it', () => {
		const wheel = wheelIn('firefox');
		const coasting = swipe({ fingersPx: BRISK_PX }).slice(0, 14);
		for (const sent of coasting) wheel.turn(onMac(sent));
		const ms = coasting.at(-1)?.timeStamp ?? 0;
		const pinch = event({ ctrlKey: true, deltaY: -2.5, timeStamp: ms + 17 });
		expect(wheel.turn(pinch)).toMatchObject({ kind: 'zoom', asked: true });
		expect(factorOf(wheel.turn(pinch))).toBeCloseTo(1.01);
		expect(wheel.turn(event({ deltaY: 9, timeStamp: ms + 60 })).kind).toBe('pan');
	});
});
