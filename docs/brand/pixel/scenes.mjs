// The site's ink scenes and marks, after the black-and-white plates of old rulebooks: ink, a pale
// tone, a 4 by 4 Bayer dither between them and one spot color. The dragon is modelled as solids,
// lit and traced; the rest are drawn. Every pixel is a letter: I ink, P pale, E ember, G gold.
// Writes the rows into the app. Run from anywhere: node docs/brand/pixel/scenes.mjs
import { writeFileSync } from 'node:fs';

const OUT = new URL('../../../apps/web/src/lib/components/brand/scenes/', import.meta.url);
const BAYER = [
	[0, 8, 2, 10],
	[12, 4, 14, 6],
	[3, 11, 1, 9],
	[15, 7, 13, 5],
];
const hash = (...v) => {
	let h = 2166136261;
	for (const a of v) h = Math.imul(h ^ (a | 0), 16777619);
	h ^= h >>> 13;
	h = Math.imul(h, 0x5bd1e995);
	return ((h ^ (h >>> 15)) >>> 0) / 4294967295;
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
	add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
	dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
	len = (a) => Math.hypot(...a),
	norm = (a) => {
		const l = len(a) || 1;
		return a.map((v) => v / l);
	},
	clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const cone = (p, a, b, ra, rb) => {
	const ba = sub(b, a),
		pa = sub(p, a),
		t = clamp(dot(pa, ba) / dot(ba, ba), 0, 1);
	return len(add(pa, ba, -t)) - (ra + (rb - ra) * t);
};
const smin = (a, b, k) => {
	const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
	return b + (a - b) * h - k * h * (1 - h);
};
const tri = (p, a, b, c) => {
	const ba = sub(b, a),
		pa = sub(p, a),
		cb = sub(c, b),
		pb = sub(p, b),
		ac = sub(a, c),
		pc = sub(p, c),
		n = cross(ba, ac);
	const s =
		Math.sign(dot(cross(ba, n), pa)) +
		Math.sign(dot(cross(cb, n), pb)) +
		Math.sign(dot(cross(ac, n), pc));
	if (s < 2) {
		const e = (v, w) => {
			const t = clamp(dot(w, v) / dot(v, v), 0, 1);
			return len(add(w, v, -t));
		};
		return Math.min(e(ba, pa), e(cb, pb), e(ac, pc));
	}
	return Math.abs(dot(n, pa)) / len(n);
};
const chain = (p, pts, k) => {
	let d = 9;
	for (let i = 0; i + 1 < pts.length; i++)
		d = smin(d, cone(p, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]), k);
	return d;
};

// The dragon, each joint as x, y, z and its thickness.
const NECK = [
	[0.6, 1.5, 0.2, 0.95],
	[-0.7, 1.75, 0.5, 0.72],
	[-1.55, 2.6, 0.6, 0.55],
	[-1.5, 3.6, 0.5, 0.46],
	[-1.9, 4.45, 0.5, 0.42],
	[-2.7, 4.75, 0.6, 0.44],
];
const BACK = [
	[4.2, 1.35, -0.1, 1.15],
	[2.4, 1.65, 0, 1.1],
	[0.6, 1.5, 0.2, 0.95],
];
const TAIL = [
	[4.4, 1.25, -0.1, 1.05],
	[6.3, 1.0, 0.2, 0.68],
	[7.6, 0.7, 1.0, 0.48],
	[7.2, 0.45, 2.2, 0.36],
	[5.4, 0.55, 2.9, 0.29],
	[3.4, 0.75, 3.2, 0.22],
	[1.9, 0.95, 3.3, 0.14],
	[1.0, 1.35, 3.3, 0.03],
];
const at = (pts, t) => {
	const f = t * (pts.length - 1),
		i = Math.min(pts.length - 2, Math.floor(f)),
		u = f - i;
	return pts[i].map((v, k) => v + (pts[i + 1][k] - v) * u);
};
const SPINES = [];
for (let i = 0; i < 20; i++) {
	const u = i / 19,
		q =
			u < 0.55
				? at(NECK.slice(0, 5).reverse(), u / 0.55)
				: at([...BACK].reverse(), (u - 0.55) / 0.45);
	const q2 =
		u < 0.55
			? at(NECK.slice(0, 5).reverse(), Math.min(1, u / 0.55 + 0.05))
			: at([...BACK].reverse(), Math.min(1, (u - 0.55) / 0.45 + 0.05));
	const t = norm(sub(q2, q));
	let n = norm([-t[1], t[0], 0]);
	if (n[1] < 0 && n[0] < 0) n = n.map((v) => -v);
	if (u < 0.55 && n[0] < 0) n = n.map((v) => -v);
	const base = add(q, n, q[3] * 0.9);
	SPINES.push([base, add(add(base, n, 0.46), t, 0.16)]);
}
/** A wing's bones: shoulder, wrist and the tips of its fingers. */
const WING = (o, k) => {
	const s = [1.2, 2.2, 0],
		w = [2.0, 6.0, 0],
		T = [
			[8.6, 5.0, 0],
			[7.6, 3.4, 0],
			[6.0, 2.5, 0],
			[4.2, 2.1, 0],
		];
	const m = (a) => [a[0] * k + o[0], a[1] + o[1], a[2] + o[2] + (a[0] - 1.3) * o[3]];
	return { s: m(s), w: m(w), T: T.map(m) };
};
const WINGS = [WING([-0.1, -0.1, 0.55, 0.02], 1), WING([-1.35, 0.12, -0.8, -0.12], 0.92)];
function wing(p, W) {
	let d = Math.min(cone(p, W.s, W.w, 0.26, 0.15));
	for (const t of W.T) d = Math.min(d, cone(p, W.w, t, 0.12, 0.02));
	d = Math.min(d, cone(p, W.w, add(W.w, [-0.35, 0.4, 0]), 0.1, 0.01));
	let m = 9;
	for (let i = 0; i + 1 < W.T.length; i++) {
		const mid = add(add([0, 0, 0], W.T[i], 0.5), W.T[i + 1], 0.5);
		const dip = add(mid, sub(W.w, mid), 0.26);
		m = Math.min(m, tri(p, W.w, W.T[i], dip), tri(p, W.w, dip, W.T[i + 1]));
	}
	m = Math.min(m, tri(p, W.w, W.T[3], W.s));
	return [d, m - 0.035];
}
const HEAP = (p) => {
	const q = [(p[0] - 1.4) / 8.6, (p[1] + 1.3) / 2.0, (p[2] - 0.4) / 5];
	return (len(q) - 1) * 1.6;
};
/** The chest beside the dragon, as the chest of a redeemed code is made: where it stands and its scale. */
const HOARD_CHEST = { at: [-5.0, -0.05, 1.1], scale: 0.68 };
/** A point in that chest's own space. */
const hoardChest = (p) =>
	turn(
		sub(p, HOARD_CHEST.at).map((v) => v / HOARD_CHEST.scale),
		YAW,
	);
function dragonMap(p) {
	let b = smin(chain(p, BACK, 0.4), chain(p, NECK, 0.3), 0.3);
	b = smin(b, chain(p, TAIL, 0.25), 0.3);
	b = smin(
		b,
		chain(
			p,
			[
				[-2.65, 4.8, 0.6, 0.46],
				[-3.4, 4.6, 0.7, 0.36],
				[-4.35, 4.22, 0.8, 0.25],
			],
			0.15,
		),
		0.14,
	);
	b = smin(
		b,
		chain(
			p,
			[
				[-2.5, 4.5, 0.6, 0.34],
				[-3.2, 4.0, 0.7, 0.2],
				[-3.95, 3.6, 0.78, 0.12],
			],
			0.1,
		),
		0.08,
	);
	b = smin(b, cone(p, [-2.8, 5.15, 0.85], [-3.35, 4.98, 0.95], 0.14, 0.07), 0.08);
	b = smin(b, cone(p, [-4.25, 4.42, 0.8], [-4.4, 4.36, 0.8], 0.12, 0.08), 0.08);
	b = smin(
		b,
		chain(
			p,
			[
				[0.5, 1.4, 1.0, 0.6],
				[0.7, 0.95, 1.9, 0.4],
				[-0.6, 0.75, 2.3, 0.3],
				[-1.6, 0.72, 2.4, 0.24],
			],
			0.15,
		),
		0.2,
	);
	b = smin(
		b,
		chain(
			p,
			[
				[4.2, 1.5, 0.8, 1.05],
				[3.0, 1.35, 1.7, 0.62],
				[3.6, 0.7, 2.3, 0.34],
				[2.5, 0.62, 2.6, 0.24],
			],
			0.25,
		),
		0.2,
	);
	let h = Math.min(
		chain(
			p,
			[
				[-2.45, 5.1, 0.85, 0.18],
				[-1.6, 5.4, 1.0, 0.13],
				[-0.7, 5.35, 1.1, 0.02],
			],
			0.05,
		),
		chain(
			p,
			[
				[-2.5, 5.12, 0.35, 0.17],
				[-1.7, 5.7, 0.25, 0.12],
				[-0.8, 5.95, 0.2, 0.02],
			],
			0.05,
		),
		cone(p, [-2.3, 4.55, 0.95], [-1.75, 4.35, 1.1], 0.12, 0.01),
	);
	for (const [a, c] of SPINES) h = Math.min(h, cone(p, a, c, 0.15, 0.01));
	for (const z of [-0.12, 0.12, 0.3]) {
		h = Math.min(
			h,
			cone(p, [-1.6, 0.74, 2.4 + z * 1.6], [-2.15, 0.5, 2.45 + z * 1.6], 0.11, 0.01),
			cone(p, [2.4, 0.6, 2.6 + z * 1.6], [1.9, 0.42, 2.7 + z * 1.6], 0.11, 0.01),
		);
	}
	for (const x of [-3.5, -3.85, -4.2])
		h = Math.min(
			h,
			cone(p, [x, 4.35 + (x + 3.5) * 0.35, 0.95], [x, 4.08 + (x + 3.5) * 0.35, 0.95], 0.07, 0.02),
		);
	let r = [b, 1];
	if (h < r[0]) r = [h, 2];
	for (const W of WINGS) {
		const [d, m] = wing(p, W);
		if (d < r[0]) r = [d, 3];
		if (m < r[0]) r = [m, 4];
	}
	const g = HEAP(p);
	if (g < r[0]) r = [g, 5];
	const chestAt = hoardChest(p);
	const c =
		Math.min(boxAt(chestAt, [0, 0.72, 0], [1.6, 0.72, 0.95]), lidSolid(chestAt)) *
		HOARD_CHEST.scale;
	if (c < r[0]) r = [c, 6];
	const s = Math.min(
		cone(p, [-3.1, 0.3, 2.2], [-3.45, 2.75, 2.0], 0.07, 0.07),
		cone(p, [-3.78, 2.08, 2.05], [-2.92, 2.2, 2.05], 0.07, 0.07),
	);
	if (s < r[0]) r = [s, 7];
	return r;
}
function march(map, W, H, view, light, tilt = 0.2) {
	const px = [];
	const dir = norm([0, -tilt, -1]),
		up = norm([0, 1, -tilt]);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const o = add(
				add([view.x + (x + 0.5) * view.u, 0, 0], up, view.y - (y + 0.5) * view.u),
				dir,
				-12,
			);
			let t = 0,
				r;
			for (let i = 0; i < 160; i++) {
				r = map(add(o, dir, t));
				if (r[0] < 0.004 || t > 24) break;
				t += r[0] * 0.75;
			}
			if (t > 24 || r[0] > 0.03) {
				px.push(null);
				continue;
			}
			const p = add(o, dir, t),
				e = 0.02,
				d = (v) => map(add(p, v))[0] - map(add(p, v, -1))[0];
			const n = norm([d([e, 0, 0]), d([0, e, 0]), d([0, 0, e])]);
			let sh = 1;
			for (let s = 0.12; s < 6; ) {
				const q = map(add(p, light, s))[0];
				if (q < 0.01) {
					sh = 0;
					break;
				}
				sh = Math.min(sh, (5 * q) / s);
				s += clamp(q, 0.05, 0.5);
			}
			let ao = 0;
			for (let k = 1; k <= 4; k++) ao += (k * 0.12 - map(add(p, n, k * 0.12))[0]) / k;
			ao = clamp(1 - ao * 1.3, 0, 1);
			px.push({ t, n, p, id: r[1], lum: Math.max(0, dot(n, light)) * sh * 0.95 + 0.12 * ao });
		}
	return px;
}
/** Its straps and rim inked, its lock gold, its lid lighter than its front and its end in shade. */
function hoardChestTone(c, x, y) {
	const [a, b] = hoardChest(c.p);
	const end = Math.abs(c.n[0] * Math.cos(YAW) + c.n[2] * Math.sin(YAW)) > 0.8;
	if (!end && Math.abs(a) < 0.24 && b > 1.05 && b < 1.6) return 'G';
	if (!end && (Math.abs(Math.abs(a) - 0.95) < 0.13 || Math.abs(b - LID_Y) < 0.09)) return 'I';
	return pale(end ? 0.2 : b > LID_Y ? 1 : 0.6, x, y) ? 'P' : 'I';
}

function dragon() {
	const W = 164,
		H = 66,
		view = { x: -7.6, y: 6.75, u: 0.107 },
		px = march(dragonMap, W, H, view, norm([-0.75, 0.75, 0.22]));
	const g = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : px[y * W + x]);
	const rows = [];
	for (let y = 0; y < H; y++) {
		let row = '';
		for (let x = 0; x < W; x++) {
			const c = g(x, y);
			if (!c) {
				row += '.';
				continue;
			}
			const nb = [g(x + 1, y), g(x - 1, y), g(x, y + 1), g(x, y - 1)];
			const line = nb.some((q) => !q) || nb.some((q) => q && q.t - c.t > 0.55);
			let l = c.lum;
			if (c.id === 1) {
				const sc =
					(Math.floor(c.p[0] * 6 + (Math.floor(c.p[1] * 7) % 2) * 0.5) + Math.floor(c.p[1] * 7)) %
					2;
				l += sc ? 0.02 : -0.16;
			}
			if (c.id === 4) l = l * 0.42;
			if (c.id === 5) {
				l = l * 0.75 + (hash(Math.floor(x / 2), y, 3) - 0.45) * 0.55;
			}
			if (c.id === 2) l += 0.25;
			if (c.id === 3) l += 0.4;
			const lit = l * 1.02 > ((BAYER[y & 3][x & 3] + 0.5) / 16) * 0.85 + 0.06;
			if (c.id === 6) {
				row += line ? 'I' : hoardChestTone(c, x, y);
				continue;
			}
			row += line && c.id !== 5 && c.id !== 3 ? 'I' : lit ? (c.id === 5 ? 'G' : 'P') : 'I';
		}
		rows.push(row);
	}
	return rows;
}
function vista() {
	// Two-tone ranges under a low sun, a keep on a crag, and a traveller at the edge of the near one.
	const W = 160,
		H = 62,
		c = Array.from({ length: H }, () => Array(W).fill('.'));
	const put = (x, y, k) => {
		if (x >= 0 && y >= 0 && x < W && y < H) c[y][x] = k;
	};
	const stamp = (rows, x0, y0, colour) => {
		for (const [j, row] of rows.entries())
			for (const [i, key] of [...row].entries())
				if (key !== '.') put(x0 + i, y0 + j, colour(key, j));
	};
	const sx = 83.5,
		sy = 21.5,
		R = 16;
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const d = Math.hypot(x - sx, y - sy);
			if (d < R) put(x, y, 'E');
		}
	const layer = (peaks, tone, seed) => {
		for (let x = 0; x < W; x++) {
			let best = null;
			for (const [px, top, slope, base] of peaks) {
				const jag = (hash(seed, Math.floor(x / 2), px) - 0.5) * 2.2 + Math.sin(x * 0.7 + px) * 0.8;
				const y = top + Math.abs(x - px) * slope + (Math.abs(x - px) > 1 ? jag : 0);
				if (y < base && (!best || y < best.y)) best = { y, px, top };
			}
			if (!best) continue;
			const y0 = Math.round(best.y);
			for (let y = y0; y < H; y++) {
				const fall = y - best.top;
				const ridge =
					best.px +
					Math.sin(fall * 0.55 + best.px) * (1 + fall * 0.09) +
					(hash(seed, y >> 1, best.px) - 0.5) * 3;
				const west = x < ridge;
				let l = west ? tone[0] - fall * tone[2] : tone[1];
				const gully = Math.sin(
					(x - best.px) * 0.9 + fall * (west ? 0.5 : -0.5) + hash(seed, best.px) * 6,
				);
				l += gully > 0.5 ? -0.28 : 0.05;
				put(x, y, y === y0 ? 'I' : l > (BAYER[y & 3][x & 3] + 0.5) / 16 ? 'P' : 'I');
			}
		}
	};
	layer(
		[
			[60, 30, 0.72, 62],
			[73, 35, 0.7, 62],
			[106, 19, 0.85, 62],
			[121, 29, 0.8, 62],
			[47, 42, 0.7, 62],
			[133, 40, 0.8, 62],
			[142, 49, 0.75, 62],
		],
		[1.15, 0.42, 0.012],
		5,
	);
	layer(
		[
			[68, 45, 0.6, 62],
			[90, 42, 0.58, 62],
			[124, 44, 0.62, 62],
			[109, 47, 0.6, 62],
			[52, 51, 0.6, 62],
			[140, 54, 0.5, 62],
		],
		[0.7, 0.0, 0.02],
		9,
	);
	const keep = [
		'..I..I..I......',
		'..II.III.I.....',
		'...IIIII.......',
		'...IPPII.......',
		'...IPIII..I.I.I',
		'...IPPII..IIIII',
		'I.IIPIII..IPPII',
		'IIIIPPIIIIIPIII',
		'IPPIPIIPPPIPPII',
		'IPIIPPIPIPIPIII',
		'IPPPPIPPPPPPPII',
		'IPPPPPPPIPPPIII',
	];
	stamp(keep, 80, 30, (k, j) => (j < 8 ? 'I' : k));
	for (let x = 0; x < 48; x++) {
		const y0 = Math.round(
			43 +
				(x < 17 ? (17 - x) ** 1.35 * 0.42 : 0) +
				Math.max(0, x - 33) ** 1.5 * 0.42 +
				(hash(3, x >> 1) - 0.5) * 1.6,
		);
		for (let y = y0; y < H; y++) {
			const l =
				0.42 -
				(y - y0) * 0.05 +
				(Math.sin(x * 0.55 - y * 0.6 + hash(8, x >> 2) * 3) > 0.45 ? 0.3 : -0.22);
			put(x, y, y - y0 < 1 ? 'I' : l > (BAYER[y & 3][x & 3] + 0.5) / 16 ? 'P' : 'I');
		}
	}
	const who = [
		'.....II.......',
		'....IIII.....I',
		'...IIIPII....I',
		'...IIIIPI....I',
		'...IIIIII....I',
		'..IIIIIII....I',
		'.IIIIIIIPI..II',
		'IIIIIIIIPIIIPI',
		'IIIIIIIIIPII.I',
		'IIPIIIIIIP...I',
		'IIPIIIIIIP...I',
		'.IIIIIIIIPI..I',
		'..IIIIIIIPI..I',
		'..IIIIIIIIP..I',
		'..IIIIIIIIP..I',
		'.IIIIIIIIIPI.I',
		'.IIIIIIIIIPI.I',
		'IIIIIIIIIIIP.I',
		'IIIIIIIIIIIP.I',
		'...III..III..I',
		'...III..III..I',
		'...IIII.IIII.I',
	];
	stamp(who, 17, 22, (k) => k);
	return c.map((r) => r.join(''));
}

/** Whether a tone from 0 to 1 is pale at a pixel, dithered. */
const pale = (tone, x, y) => tone > (BAYER[y & 3][x & 3] + 0.5) / 16;

/** An island in its water lines, the sun behind its peak. */
function island() {
	const W = 76,
		H = 34,
		SHORE = 25,
		c = Array.from({ length: H }, () => Array(W).fill('.'));
	const put = (x, y, k) => {
		if (x >= 0 && y >= 0 && x < W && y < H) c[y][x] = k;
	};
	for (let y = 0; y < SHORE; y++)
		for (let x = 0; x < W; x++) if (Math.hypot(x - 45.5, y - 11.5) < 9) put(x, y, 'E');
	for (const [px, top, slope] of [
		[48, 13, 0.95],
		[23, 15, 0.9],
		[34, 4, 1.05],
	])
		for (let x = 12; x < 64; x++) {
			const away = Math.abs(x - px),
				y0 = Math.round(top + away * slope + (away > 1 ? (hash(4, x >> 1, px) - 0.5) * 2 : 0));
			for (let y = y0; y < SHORE; y++) {
				const fall = y - top,
					ridge = px + Math.sin(fall * 0.6 + px) * (1 + fall * 0.08);
				const gully =
					Math.sin((x - px) * 0.95 + fall * (x < ridge ? 0.5 : -0.5)) > 0.55 ? -0.3 : 0.05;
				put(
					x,
					y,
					y === y0 ? 'I' : pale((x < ridge ? 1.05 - fall * 0.02 : 0.25) + gully, x, y) ? 'P' : 'I',
				);
			}
		}
	for (let x = 9; x < 67; x++) {
		const edge = Math.min(x - 9, 66 - x),
			low = SHORE + Math.min(2, Math.floor(edge / 5));
		for (let y = SHORE - Math.min(2, Math.floor(edge / 3)); y <= low; y++)
			put(x, y, y === low || edge < 2 ? 'I' : pale(0.75 - x / 160, x, y) ? 'P' : 'I');
	}
	for (const [x, tall] of [
		[14, 6],
		[18, 8],
		[22, 6],
		[53, 7],
		[57, 9],
		[61, 6],
	])
		for (let j = 0; j < tall; j++)
			for (let i = -((j + 1) >> 1); i <= (j + 1) >> 1; i++)
				if (Math.abs(i) < 3) put(x + i, SHORE - tall + j + 1, i === -1 && j % 2 ? 'P' : 'I');
	for (const [y, from, to, gap] of [
		[29, 4, 71, 9],
		[31, 11, 63, 7],
		[33, 22, 53, 6],
	])
		for (let x = from; x <= to; x++) if ((x + y * 3) % gap > 1) put(x, y, 'I');
	return c.map((r) => r.join(''));
}

/** A compass rose: each point pale on one side and inked on the other, its north in ember. */
function compass() {
	const R = 21,
		SIZE = 2 * R + 1,
		c = Array.from({ length: SIZE }, () => Array(SIZE).fill('.'));
	const put = (x, y, k) => {
		c[y + R][x + R] = k;
	};
	for (let y = -R; y <= R; y++)
		for (let x = -R; x <= R; x++) {
			const d = Math.hypot(x, y),
				turn = Math.round((Math.atan2(y, x) / Math.PI) * 32);
			if (Math.abs(d - 16) < 0.5 || (Math.abs(d - 13) < 0.5 && turn & 1)) put(x, y, 'I');
			if (d > 13 && d < 16 && turn % 4 === 0) put(x, y, 'I');
		}
	const point = (long, wide, diagonal) => {
		for (let y = -R; y <= R; y++)
			for (let x = -R; x <= R; x++) {
				const u = diagonal ? (x + y) / Math.SQRT2 : x,
					v = diagonal ? (y - x) / Math.SQRT2 : y;
				const along = Math.max(Math.abs(u), Math.abs(v)),
					across = Math.min(Math.abs(u), Math.abs(v)),
					half = wide * (1 - along / (long + 0.5));
				if (across > half + 0.25) continue;
				const upright = Math.abs(v) >= Math.abs(u),
					lit = upright ? u * Math.sign(v) > 0 : v * Math.sign(u) < 0,
					north = !diagonal && upright && v < 0;
				const rim = across > half - 0.75;
				put(
					x,
					y,
					north
						? lit || rim
							? 'I'
							: 'E'
						: lit && !rim && pale(1.1 - along / (long * 1.5), x + R, y + R)
							? 'P'
							: 'I',
				);
			}
	};
	point(14, 3.4, true);
	point(R, 5, false);
	put(0, 0, 'P');
	return c.map((r) => r.join(''));
}

const grid = (W, H) => {
	const c = Array.from({ length: H }, () => Array(W).fill('.'));
	return {
		c,
		W,
		H,
		put: (x, y, k) => {
			x = Math.round(x);
			y = Math.round(y);
			if (x >= 0 && y >= 0 && x < W && y < H) c[y][x] = k;
		},
		get: (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? c[y][x] : '.'),
		rows: () => c.map((r) => r.join('')),
	};
};
/** Traced solids to ink: `tone` turns a lit point into a tone or a letter. */
function inked(map, W, H, view, light, tilt, tone) {
	const px = march(map, W, H, view, norm(light), tilt),
		g = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : px[y * W + x]);
	const out = grid(W, H);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < W; x++) {
			const c = g(x, y);
			if (!c) continue;
			const nb = [g(x + 1, y), g(x - 1, y), g(x, y + 1), g(x, y - 1)];
			const line = nb.some((q) => !q) || nb.some((q) => q && q.t - c.t > 0.35);
			const l = tone(c, x, y);
			if (typeof l === 'string') {
				out.put(x, y, l);
				continue;
			}
			out.put(x, y, line && !l.soft ? 'I' : pale(l.v ?? l, x, y) ? (l.key ?? 'P') : 'I');
		}
	return out;
}
const smooth = (a, b, v) => {
	const t = clamp((v - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

// A ship under sail on open water, the sun going down behind it and no land in sight.
function ship() {
	const g = grid(168, 70),
		HZ = 49,
		sun = [112.5, 40.5, 20];
	for (let y = 0; y < HZ; y++)
		for (let x = 0; x < g.W; x++) if (Math.hypot(x - sun[0], y - sun[1]) < sun[2]) g.put(x, y, 'E');
	// The sea narrows to nothing at both ends and toward the viewer, in broken strokes.
	for (let y = HZ; y < g.H; y++) {
		const d = y - HZ,
			half = 80 - d * 1.2 - (d > 12 ? (d - 12) ** 1.7 : 0);
		for (let x = 0; x < g.W; x++) {
			const off = Math.abs(x - 84) / half;
			if (off > 1) continue;
			const swell =
				Math.sin(x * (0.42 - d * 0.009) + Math.sin(d * 1.7) * 3 + d * 2.2) +
				0.45 * Math.sin(x * 0.17 + d * 1.1);
			const keep = 1 - smooth(0.62, 1, off);
			if (!pale(keep * 1.15, x + ((d * 5) % 4), y)) continue;
			const glint = Math.abs(x - sun[0]) < 15 - d * 0.35 && swell > 0.25 && d > 0;
			g.put(x, y, glint ? 'E' : swell > 0.95 - d * 0.012 ? 'P' : 'I');
		}
	}
	// Hull: a carrack's sheer, high at the stern, planked.
	const deck = (u) =>
		45 -
		9 * Math.max(0, (0.2 - u) / 0.2) ** 0.8 -
		5.5 * Math.max(0, (u - 0.8) / 0.2) ** 1.1 +
		Math.sin(u * Math.PI) * 1.2;
	const L = 34,
		R = 92;
	for (let x = L; x <= R; x++) {
		const u = (x - L) / (R - L),
			top = deck(u);
		const bottom =
			55 - Math.max(0, (u - 0.82) / 0.18) ** 1.6 * 13 - Math.max(0, (0.07 - u) / 0.07) * 6;
		for (let y = Math.round(top); y <= bottom; y++) {
			const v = y - top;
			const wale = Math.round(v) % 4 === 3;
			let l = 0.55 - v * 0.035 - u * 0.12;
			if (wale) l = -1;
			if (v < 1.2) l = 1;
			g.put(x, y, y >= bottom - 1 ? 'I' : pale(l, x, y) ? 'P' : 'I');
		}
	}
	for (const x of [48, 54, 60, 66, 72, 78]) {
		g.put(x, 48, 'I');
		g.put(x + 1, 48, 'I');
		g.put(x, 49, 'I');
		g.put(x + 1, 49, 'I');
		g.put(x, 47, 'P');
		g.put(x + 1, 47, 'P');
	}
	for (let x = 38; x < 45; x += 3) g.put(x, 40, 'E');
	const seg = (x0, y0, x1, y1, k = 'I', step = 1) => {
		const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
		for (let i = 0; i <= n; i += step) g.put(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, k);
	};
	// Rigging behind the sails.
	for (const [mx, top] of [
		[45, 14],
		[62, 3],
		[79, 10],
	]) {
		for (const dx of [-10, -7, 7]) seg(mx, top + 3, mx + dx, deck((mx + dx - L) / (R - L)), 'I', 2);
		seg(mx, top, mx, 44);
		seg(mx + 1, top + 6, mx + 1, 44);
	}
	seg(90, 41, 108, 30);
	seg(90, 42, 107, 32);
	seg(79, 12, 107, 31, 'I', 2);
	seg(62, 5, 79, 12, 'I', 2);
	seg(45, 15, 62, 6, 'I', 2);
	// A sail swells to the right: lit on the windward side, dark in the belly's lee, a curved foot.
	const sail = (cx, y0, y1, w0, w1, belly) => {
		for (let y = y0; y <= y1; y++) {
			const v = (y - y0) / (y1 - y0),
				w = w0 + (w1 - w0) * v,
				push = Math.sin(v * Math.PI * 0.85) * belly;
			const a = Math.round(cx - w + push),
				b = Math.round(cx + w + push);
			for (let x = a; x <= b; x++) {
				const u = (x - a) / (b - a);
				const foot = Math.sin(u * Math.PI) * 2.4;
				if (y > y1 - foot + 0.4) continue;
				const edge = x === a || x === b || y === y0 || y + 1 > y1 - foot + 0.4;
				const seam = Math.abs(u - 0.34) < 0.02 || Math.abs(u - 0.67) < 0.02;
				let l = 1.25 - u * 1.05 - v * 0.25 + Math.sin(v * Math.PI) * 0.12;
				if (seam) l -= 0.35;
				if (Math.abs(v - 0.3) < 0.04) l -= 0.3;
				g.put(x, y, edge ? 'I' : pale(l, x, y) ? 'P' : 'I');
			}
		}
		seg(cx - w0 - 2, y0, cx + w0 + 2, y0);
	};
	sail(45, 26, 39, 7, 8.5, 3);
	sail(45, 17, 25, 5, 6.5, 2.4);
	sail(79, 25, 40, 8, 9.5, 3.6);
	sail(79, 13, 24, 5.5, 7.5, 3);
	sail(62, 22, 41, 10, 12, 4.4);
	sail(62, 9, 21, 6.5, 9.5, 3.6);
	for (const [mx, top, len2] of [
		[45, 12, 6],
		[62, 1, 9],
		[79, 8, 6],
	])
		for (let i = 1; i <= len2; i++) {
			const h = Math.round(Math.sin(i * 0.9));
			g.put(mx + i, top + 1 + h, 'E');
			if (i < len2 - 2) g.put(mx + i, top + 2 + h, 'E');
		}
	// Foam at the bow and a wake.
	for (const [x, y] of [
		[86, 53],
		[88, 52],
		[89, 54],
		[91, 53],
		[92, 55],
		[85, 55],
		[82, 55],
		[32, 55],
		[29, 56],
		[25, 55],
		[21, 57],
		[36, 56],
	]) {
		g.put(x, y, 'P');
		g.put(x + 1, y, 'P');
	}
	for (const [x, y] of [
		[20, 20],
		[27, 15],
		[140, 24],
	])
		for (const [i, j] of [
			[-3, -1],
			[-2, -1],
			[-1, 0],
			[0, 1],
			[1, 0],
			[2, -1],
			[3, -1],
		])
			g.put(x + i, y + j, 'I');
	return g.rows();
}

// A keep on its crag, the gate shut and two torches lit.
const boxAt = (p, c, h) => {
	const q = [
		Math.abs(p[0] - c[0]) - h[0],
		Math.abs(p[1] - c[1]) - h[1],
		Math.abs(p[2] - c[2]) - h[2],
	];
	return len(q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0);
};
const tower = (p, x, z, r, top) => {
	const a = Math.atan2(p[2] - z, p[0] - x),
		d = Math.hypot(p[0] - x, p[2] - z);
	let s = Math.max(d - r, p[1] - top, -3 - p[1]);
	const crown = Math.max(d - r - 0.14, p[1] - top - 0.45, top - 0.35 - p[1], r - 0.18 - d);
	const notch = Math.cos(a * 6) * 0.28;
	s = Math.min(s, Math.max(crown, p[1] > top + 0.02 ? -notch - 0.02 : -9));
	return s;
};
const cap = (p, x, z, r, y0, h) => {
	const d = Math.hypot(p[0] - x, p[2] - z),
		v = (p[1] - y0) / h;
	return v < 0 ? Math.max(d - r, y0 - p[1]) : (d - r * (1 - v)) * 0.75;
};
function gateMap(p) {
	let r = [Math.min(tower(p, -2.0, 0.9, 1.0, 4.1), tower(p, 2.0, 0.9, 1.0, 4.1)), 1];
	const merlon = (x) => (((x * 1.25) % 1) + 1) % 1 < 0.55;
	let wall = boxAt(p, [0, 1.3, 0.6], [1.4, 1.95, 0.55]);
	if (merlon(p[0] + 0.2)) wall = Math.min(wall, boxAt(p, [0, 3.4, 0.95], [1.3, 0.24, 0.18]));
	const arch = Math.max(
		p[1] < 1.45 ? Math.abs(p[0]) - 0.82 : Math.hypot(p[0], p[1] - 1.45) - 0.82,
		-p[1] - 0.4,
		Math.abs(p[2] - 1.1) - 0.36,
	);
	wall = Math.max(wall, -arch);
	if (wall < r[0]) r = [wall, 1];
	const door = boxAt(p, [0, 1.0, 0.72], [0.95, 1.5, 0.06]);
	if (door < r[0]) r = [door, 2];
	let keep = boxAt(p, [0.35, 3.2, -1.9], [1.35, 2.9, 1.0]);
	if (merlon(p[0] * 1.1)) keep = Math.min(keep, boxAt(p, [0.35, 6.25, -1.0], [1.4, 0.24, 0.14]));
	if (keep < r[0]) r = [keep, 1];
	const spire = Math.max(Math.hypot(p[0] + 1.75, p[2] + 2.2) - 0.62, p[1] - 6.4);
	if (spire < r[0]) r = [spire, 1];
	const roof = Math.min(
		cap(p, -1.75, -2.2, 0.85, 6.4, 1.9),
		cap(p, 4.15, -0.9, 0.78, 3.6, 1.6),
		cap(p, -4.35, -0.2, 0.66, 2.0, 1.25),
		cap(p, 1.6, -1.1, 0.56, 6.9, 1.15),
	);
	if (roof < r[0]) r = [roof, 3];
	const turret = Math.min(
		Math.max(Math.hypot(p[0] - 1.6, p[2] + 1.1) - 0.42, p[1] - 6.9, 4.4 - p[1]),
		(len([p[0] - 1.6, (p[1] - 4.5) * 0.8, p[2] + 1.1]) - 0.42) * 0.9,
	);
	if (turret < r[0]) r = [turret, 1];
	const side = Math.min(
		Math.max(Math.hypot(p[0] - 4.15, p[2] + 0.9) - 0.6, p[1] - 3.6),
		boxAt(p, [3.3, -0.1, -0.4], [1.0, 2.2, 0.3]),
		boxAt(p, [-3.5, -0.4, -0.3], [0.9, 2.0, 0.3]),
		Math.max(Math.hypot(p[0] + 4.35, p[2] + 0.2) - 0.5, p[1] - 2.0),
	);
	if (side < r[0]) r = [side, 1];
	const lump =
		Math.sin(p[0] * 1.3 + 0.6) * 0.22 +
		Math.abs(Math.sin(p[0] * 2.3 + p[1] * 0.9)) * 0.3 +
		Math.abs(Math.sin(p[0] * 5.1 - p[1] * 1.7 + p[2])) * 0.13 +
		Math.sin(p[1] * 7 + p[0] * 1.3) * 0.05;
	const crag =
		(len([p[0] / 7.0, (p[1] + 3.3) / 3.35, (p[2] - 0.2) / 3.3]) - 1) * 2.6 +
		lump * smooth(0.4, 1.6, Math.abs(p[0]) + Math.max(0, -p[1]));
	if (crag * 0.6 < r[0]) r = [crag * 0.6, 4];
	return r;
}
function gate() {
	const W = 176,
		H = 118,
		view = { x: -8.55, y: 8.6, u: 0.0975 };
	const g = inked(gateMap, W, H, view, [-0.75, 0.62, 0.5], 0.16, (c, _x, _y) => {
		let l = c.lum * 1.05;
		const [px, py, pz] = c.p;
		if (c.id === 1) {
			const course = Math.floor(py * 3),
				joint = ((((px + pz * 0.8 + (course & 1) * 0.35) * 1.45) % 1) + 1) % 1;
			if ((((py * 3) % 1) + 1) % 1 < 0.2 || joint < 0.1) l -= 0.24;
			l += (hash(course, Math.floor((px + pz * 0.8 + (course & 1) * 0.35) * 1.45), 5) - 0.5) * 0.22;
			if (
				l < 0.2 &&
				hash(course, Math.floor((px + pz * 0.8) * 2.2), 8) > 0.62 &&
				(((py * 3) % 1) + 1) % 1 > 0.62
			)
				l = 0.75;
		}
		if (c.id === 2) {
			const bar = (((px * 3.6 + 0.25) % 1) + 1) % 1 < 0.42 || (((py * 3.1) % 1) + 1) % 1 < 0.3;
			return bar ? 'P' : 'I';
		}
		if (c.id === 3) l = l * 0.6 - ((((py * 5) % 1) + 1) % 1 < 0.35 ? 0.2 : 0);
		if (c.id === 4) l = l * 0.85 - 0.04 - Math.max(0, -py - 0.6) * 0.13;
		return { v: l, soft: c.id === 4 && false };
	});
	const at = (x, y, z) => [
		(x - view.x) / view.u,
		(view.y - (y - 0.16 * z) / Math.hypot(1, 0.16)) / view.u,
	];
	const slit = (x, y, z, lit) => {
		const [a, b] = at(x, y, z).map(Math.round);
		for (let j = 0; j < 4; j++) {
			g.put(a, b + j, lit ? 'E' : 'I');
			if (lit) g.put(a + 1, b + j, 'E');
		}
	};
	slit(-2.1, 3.0, 1.9, false);
	slit(1.95, 3.0, 1.9, false);
	slit(0.1, 5.5, -0.9, true);
	slit(0.75, 5.5, -0.9, true);
	slit(-1.85, 6.0, -1.6, false);
	slit(4.1, 2.7, -0.3, true);
	slit(-4.4, 1.3, 0.3, false);
	const flame = ['..E..', '..E..', '.EE..', '.EEE.', 'EEPE.', '.EPE.', '..I..', '..I..', '..I..'];
	for (const x of [-1.12, 1.02]) {
		const [a, b] = at(x, 2.15, 1.3).map(Math.round);
		flame.forEach((r, j) => {
			[...r].forEach((k, i) => {
				if (k !== '.') g.put(a - 2 + i, b - 3 + j, k);
			});
		});
	}
	// The rock it stands on: buttresses lit from the west, a path up to the gate, worn away below.
	const cx = 88,
		foot = 83;
	const top = (x) => {
		const o = Math.abs(x - cx - 1),
			out = Math.max(0, o - 47);
		return (
			foot +
			1.5 +
			out * 0.78 +
			(o > 9 ? (hash(6, x >> 1) - 0.5) * 3 + Math.sin(x * 0.55) * 1.6 + (o > 30 ? 2 : 0) : 0)
		);
	};
	const path = (y) => {
		const d = y - foot;
		return [cx + 1 + Math.sin(d * 0.24) * (2 + d * 0.42), 8 - d * 0.02 + d * 0.09];
	};
	for (let x = 0; x < W; x++)
		for (let y = Math.max(0, Math.round(top(x))); y < H; y++) {
			const d = y - foot,
				half = 84 - Math.max(0, d - 14) ** 1.55 * 0.62,
				off = Math.abs(x - cx) / Math.max(1, half);
			if (off >= 1) {
				g.put(x, y, '.');
				continue;
			}
			const keep = 1 - smooth(0.74, 1, off) - smooth(24, 36, d) * 0.55;
			if (!pale(keep * 1.1, x, y)) {
				g.put(x, y, '.');
				continue;
			}
			const [pc, pw] = path(y);
			if (Math.abs(x - pc) < pw / 2) {
				g.put(x, y, d % 4 === 3 ? 'I' : 'P');
				continue;
			}
			if (Math.abs(x - pc) < pw / 2 + 1.2) {
				g.put(x, y, 'I');
				continue;
			}
			const spur = x * 0.36 + (x < cx ? -1 : 1) * d * 0.13 + Math.sin(d * 0.4 + x * 0.07) * 0.7,
				u = (((spur % 1.9) + 1.9) % 1.9) / 1.9;
			let l = u < 0.42 ? 0.95 - d * 0.013 : u < 0.55 ? 0.35 : 0.02;
			l -= x > cx ? 0.22 : 0;
			if (hash(x >> 1, y >> 1, 4) > 0.86) l -= 0.4;
			g.put(x, y, y - top(x) < 1 ? 'I' : pale(l, x, y) ? 'P' : 'I');
		}
	return g.rows();
}

// The dragon's chest, shut and then open on its gold.
const turn = (p, a) => [
	p[0] * Math.cos(a) + p[2] * Math.sin(a),
	p[1],
	-p[0] * Math.sin(a) + p[2] * Math.cos(a),
];
const LID_Y = 1.45,
	HINGE = -0.95,
	YAW = 0.42;
const lidSolid = (q, hollow) => {
	const rad = Math.hypot((q[1] - LID_Y) * 1.15, q[2]);
	let d = Math.max(rad - 0.98, LID_Y - q[1], Math.abs(q[0]) - 1.62);
	if (hollow) d = Math.max(d, -Math.max(rad - 0.84, Math.abs(q[0]) - 1.48));
	return d * 0.85;
};
const chestMap = (open) => (w) => {
	const p = turn(w, YAW);
	let body = boxAt(p, [0, 0.72, 0], [1.6, 0.72, 0.95]);
	if (open) body = Math.max(body, -boxAt(p, [0, 1.1, 0], [1.46, 0.9, 0.81]));
	let r = [body, 1, p];
	let q = p;
	if (open) {
		const a = 1.75,
			y = p[1] - LID_Y,
			z = p[2] - HINGE;
		q = [
			p[0],
			LID_Y + y * Math.cos(a) - z * Math.sin(a),
			HINGE + z * Math.cos(a) + y * Math.sin(a),
		];
	}
	const lid = lidSolid(q, open);
	if (lid < r[0]) r = [lid, 2, q];
	if (!open) {
		const lock = boxAt(p, [0, 1.36, 1.0], [0.24, 0.28, 0.08]);
		if (lock < r[0]) r = [lock, 4, p];
	} else {
		const lock = boxAt(p, [0, 1.2, 1.0], [0.2, 0.18, 0.06]);
		if (lock < r[0]) r = [lock, 4, p];
	}
	if (open) {
		const heap = (len([p[0] / 1.75, (p[1] - 1.0) / 1.0, p[2] / 1.0]) - 1) * 0.75;
		const inside = Math.max(heap, Math.abs(p[0]) - 1.46, Math.abs(p[2]) - 0.81);
		if (inside < r[0]) r = [inside, 5, p];
		for (const [a, z, h, k] of [
			[-0.75, 0.15, 1.95, 0.24],
			[0.6, 0.25, 1.9, 0.2],
		]) {
			const o = len([p[0] - a, p[1] - h, p[2] - z]) - k;
			if (o < r[0]) r = [o, 6, p];
		}
	}
	const ground = p[1] + 0.0;
	if (ground < r[0]) r = [ground, 7, w];
	return r;
};
const COINS = [
	[-2.5, 1.0],
	[-2.1, 1.7],
	[-1.2, 1.9],
	[0.1, 2.0],
	[0.9, 1.75],
	[2.2, 1.2],
	[2.7, 0.4],
	[-2.9, 0.3],
	[1.7, 1.75],
	[-0.5, 1.6],
];
function chest(open) {
	const W = 132,
		H = 97,
		view = { x: -3.55, y: 4.35, u: 0.0538 },
		map = chestMap(open);
	const g = inked(map, W, H, view, [-0.45, 0.8, 0.62], 0.42, (c, x, y) => {
		const q = map(c.p)[2],
			[a, b, z] = q,
			l = c.lum;
		if (c.id === 7) {
			const far = Math.hypot(c.p[0] / 3.2, (c.p[2] - 0.45) / 1.9);
			if (open)
				for (const [cx, cz] of COINS) {
					const d = Math.hypot(c.p[0] - cx, (c.p[2] - cz) * 0.95);
					if (d < 0.2) return d > 0.13 && c.p[2] > cz ? 'I' : 'G';
				}
			return (1 - smooth(0.5, 1, far)) * (l < 0.35 ? 1.1 : 0.42) > (BAYER[y & 3][x & 3] + 0.5) / 16
				? 'I'
				: '.';
		}
		if (c.id === 5) {
			const row = Math.floor(b * 8),
				col = Math.floor(a * 5.5 + (row & 1) * 0.5),
				u = (((a * 5.5 + (row & 1) * 0.5) % 1) + 1) % 1,
				v = (((b * 8) % 1) + 1) % 1;
			return u < 0.16 || v < 0.24
				? { v: l * 0.5, key: 'G', soft: true }
				: {
						v: l * 1.3 + (hash(row, col, 3) - 0.3) * 0.5,
						key: hash(row, col, 9) > 0.86 ? 'P' : 'G',
						soft: true,
					};
		}
		if (c.id === 6) return { v: l * 1.5, key: 'E' };
		if (c.id === 4)
			return Math.abs(a) < 0.05 && Math.abs(b - (open ? 1.2 : 1.34)) < 0.1
				? 'I'
				: { v: 1, key: 'G' };
		const inner = open && c.id === 2 && Math.hypot((b - LID_Y) * 1.15, z) < 0.9;
		const end = Math.abs(c.n[0] * Math.cos(YAW) + c.n[2] * Math.sin(YAW)) > 0.8;
		const face = end ? 0.24 : c.id === 2 ? clamp(l * 1.25, 0, 1) : clamp(l * 1.05, 0, 0.86);
		if (inner) return { v: l * 0.55 };
		const s = end ? b * 2.6 : c.id === 1 ? b * 2.9 + 0.05 : Math.atan2(b - LID_Y, z) * 2.3,
			cut = ((s % 1) + 1) % 1 < 0.13;
		const strap = !end && (Math.abs(Math.abs(a) - 0.95) < 0.15 || Math.abs(a) > 1.46),
			rail = c.id === 1 && (b < 0.16 || b > 1.3);
		if (strap || rail) {
			const along = strap ? (c.id === 1 ? b * 3.2 : Math.atan2(b - LID_Y, z) * 3) : a * 2.4;
			const mid = strap ? Math.abs(Math.abs(a) - 0.95) < 0.06 : true;
			return mid && ((along % 1) + 1) % 1 < 0.22 ? 'P' : end ? { v: 0.1 } : 'I';
		}
		return cut ? 'I' : { v: face };
	});
	return g.rows();
}

/** Rows without the clear margin round what they draw. Rows given together, as a thing's states, are cut to one frame. */
function trimmed(...states) {
	const inkAt = (row) => /[^.]/.test(row);
	const tops = states.map((rows) => rows.findIndex(inkAt)),
		ends = states.map((rows) => rows.length - [...rows].reverse().findIndex(inkAt));
	const top = Math.min(...tops),
		end = Math.max(...ends);
	const drawn = states.flat().filter(inkAt);
	const left = Math.min(...drawn.map((row) => row.search(/[^.]/))),
		right = Math.max(...drawn.map((row) => row.replace(/\.+$/, '').length));
	return states.map((rows) => rows.slice(top, end).map((row) => row.slice(left, right)));
}

const [chestShut, chestOpen] = trimmed(chest(false), chest(true));
const SCENES = {
	dragon: trimmed(dragon())[0],
	vista: trimmed(vista())[0],
	island: trimmed(island())[0],
	compass: trimmed(compass())[0],
	ship: trimmed(ship())[0],
	keep: trimmed(gate())[0],
	'chest-shut': chestShut,
	'chest-open': chestOpen,
};
for (const [name, rows] of Object.entries(SCENES))
	writeFileSync(
		new URL(`${name}.ts`, OUT),
		`// Drawn by \`docs/brand/pixel/scenes.mjs\`.\nexport const ${name.toUpperCase().replace('-', '_')}: readonly string[] = [\n${rows.map((row) => `\t'${row}',\n`).join('')}];\n`,
	);
