// Pieces (PLAN D161): each drawn as two sprites, its shadow and itself, from the picture its
// material makes of it, with its name under it. Pictures are made once for each look, shape, color
// and light, and a shadow once for each look, shape and light, and shared by every piece alike. A
// piece in hand is lifted off its shadow.
import {
	artKey,
	CAMERA,
	PICTURE,
	type PieceArt,
	type PieceArtSet,
	pieceDrawing,
	piecePicture,
	pieceShadow,
} from '@map/pieces';
import {
	type ColorRole,
	type ColorScheme,
	type LabelItem,
	type PieceItem,
	pieceFoot,
	type Scene,
} from '@map/scene';
import type { FaceSet } from '@map/text';
import { Container, Sprite, Texture } from 'pixi.js';
import { LABEL_LEGIBILITY, LabelRenderer } from './labels';

/** A piece in someone's hand, or about to be put down: where it is drawn on the page, in world meters. */
export interface HeldPiece {
	/** The piece itself, or one like it that is not on the map yet. */
	item: PieceItem;
	x: number;
	y: number;
	/** How far it has been picked up, from 0 on the ground to 1 in hand. */
	lift: number;
	/** How strongly it is drawn: less than 1 for one not on the map yet. */
	alpha?: number;
}

/** How a piece moves as it is picked up, as shares of its picture's side, and in radians. */
const LIFTED = {
	up: 0.13,
	grow: 0.07,
	tilt: -0.05,
	shadowAside: 0.07,
	shadowAlpha: 0.62,
	shadowGrow: 0.1,
} as const;

interface Drawn {
	container: Container;
	shadow: Sprite;
	piece: Sprite;
	/** What its pictures were made for: another makes them anew. */
	made: string;
}

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

export class PieceRenderer {
	readonly container = new Container();
	private readonly standing = new Container();
	private readonly names = new LabelRenderer(LABEL_LEGIBILITY, true);
	private readonly inHand = new Container();
	private readonly heldNames = new LabelRenderer(LABEL_LEGIBILITY, true);
	private readonly drawn = new Map<string, Drawn>();
	/** Every picture and every shadow in use, by what it was made for. */
	private readonly pictures = new Map<string, Texture>();
	private art: PieceArtSet | undefined;
	private held: readonly HeldPiece[] = [];
	private hidden: ReadonlySet<string> = NOTHING_HIDDEN;
	private scene: Scene | undefined;
	private palette: Record<ColorRole, string> | undefined;
	private scheme: ColorScheme = 'light';
	private origin = { x: 0, y: 0 };

	constructor(private readonly unitM: number) {
		this.container.addChild(
			this.standing,
			this.names.container,
			this.inHand,
			this.heldNames.container,
		);
	}

	setArt(art: PieceArtSet): void {
		this.art = art;
		this.redraw();
	}

	setFaces(faces: FaceSet): void {
		this.names.setFaces(faces);
		this.heldNames.setFaces(faces);
		this.drawNames();
	}

	setScene(
		scene: Scene,
		palette: Record<ColorRole, string>,
		scheme: ColorScheme,
		origin: { x: number; y: number },
	): void {
		this.scene = scene;
		this.palette = palette;
		this.scheme = scheme;
		this.origin = origin;
		this.redraw();
	}

	/** The pieces in hand, drawn over the rest where they are held and not where they stand. */
	setHeld(held: readonly HeldPiece[]): void {
		// The same pieces, made the same: they have only moved. A piece about to be put down keeps its
		// id while another kind is chosen for it.
		const drawnAs = (pieces: readonly HeldPiece[]) =>
			pieces.map(({ item }) => `${item.id} ${item.key} ${this.pictureKey(item)}`).join();
		const same = drawnAs(this.held) === drawnAs(held);
		this.held = held;
		if (same) {
			for (const each of held) this.placeHeld(each);
			this.drawHeldNames();
		} else this.redraw();
	}

	/** The names left out for now, by their entities' ids: one being typed anew. */
	setHidden(ids: ReadonlySet<string>): void {
		this.hidden = ids;
		this.drawNames();
	}

	/** How many CSS pixels a local unit spans on screen: what tells a name too small to read. */
	setScale(pixelsPerLocal: number): void {
		this.names.setScale(pixelsPerLocal);
		this.heldNames.setScale(pixelsPerLocal);
	}

	/** How far the overview has taken the place of the map's names, from 0 to 1: these go with them. */
	setOverview(share: number): void {
		this.names.setOverview(share);
	}

	private redraw(): void {
		if (!this.scene || !this.palette) return;
		const { pieces = [], terrain } = this.scene;
		const heldIds = new Set(this.held.map(({ item }) => item.id));
		const wanted = new Set([...pieces.map(({ id }) => id), ...heldIds]);
		for (const [id, { container }] of this.drawn) {
			if (wanted.has(id)) continue;
			container.destroy({ children: true });
			this.drawn.delete(id);
		}
		const used = new Set<string>();
		this.standing.removeChildren();
		this.inHand.removeChildren();
		for (const item of pieces) {
			if (heldIds.has(item.id)) continue;
			const drawn = this.drawnAs(item, used);
			if (!drawn) continue;
			this.standing.addChild(drawn.container);
			const foot = pieceFoot(item, terrain.liftPerM);
			this.pose(drawn, { item, ...foot, lift: 0 });
		}
		for (const each of this.held) {
			const drawn = this.drawnAs(each.item, used);
			if (!drawn) continue;
			this.inHand.addChild(drawn.container);
			this.placeHeld(each);
		}
		for (const [key, texture] of this.pictures) {
			if (used.has(key)) continue;
			texture.destroy(true);
			this.pictures.delete(key);
		}
		this.drawNames();
	}

	/** A piece's sprites, made or kept, with the pictures it now has. */
	private drawnAs(item: PieceItem, used: Set<string>): Drawn | undefined {
		const art = this.art?.get(artKey(item.shape, item.look));
		if (!art) return undefined;
		let drawn = this.drawn.get(item.id);
		if (!drawn) {
			const [shadow, piece] = [new Sprite(), new Sprite()];
			const container = new Container({ children: [shadow, piece] });
			drawn = { container, shadow, piece, made: '' };
			this.drawn.set(item.id, drawn);
		}
		const made = this.pictureKey(item);
		const texture = this.pictureOf(item, art, made, used);
		const shadow = this.shadowOf(item, art, used);
		if (!texture || !shadow) return undefined;
		if (drawn.made !== made) {
			drawn.piece.texture = texture;
			drawn.shadow.texture = shadow;
			const anchorY = CAMERA[item.look].footY;
			drawn.piece.anchor.set(PICTURE.footX, anchorY);
			drawn.shadow.anchor.set(PICTURE.footX, anchorY);
			drawn.made = made;
		}
		return drawn;
	}

	private pictureKey({ look, shape, color }: PieceItem): string {
		const { scene, palette, scheme } = this;
		return JSON.stringify([
			look,
			shape,
			palette?.[color],
			palette?.['piece-light'],
			palette?.['piece-dark'],
			scheme,
			scene?.pieceStyle,
			scene?.terrain.light,
		]);
	}

	private pictureOf(
		item: PieceItem,
		art: PieceArt,
		key: string,
		used: Set<string>,
	): Texture | undefined {
		const { scene, palette, scheme } = this;
		if (!scene?.pieceStyle || !palette) return undefined;
		const { pieceStyle, terrain } = scene;
		return this.kept(key, used, () =>
			piecePicture(art, pieceDrawing(item, pieceStyle, palette, scheme, terrain.light)),
		);
	}

	private shadowOf({ shape, look }: PieceItem, art: PieceArt, used: Set<string>) {
		const light = this.scene?.terrain.light;
		if (!light) return undefined;
		const key = JSON.stringify(['shadow', look, shape, light]);
		return this.kept(key, used, () => pieceShadow(art, look, light));
	}

	/** The texture made for a key, made now if there is none yet. */
	private kept(
		key: string,
		used: Set<string>,
		draw: () => Uint8ClampedArray<ArrayBuffer>,
	): Texture {
		used.add(key);
		const texture = this.pictures.get(key) ?? textureOf(draw());
		this.pictures.set(key, texture);
		return texture;
	}

	private placeHeld(held: HeldPiece): void {
		const drawn = this.drawn.get(held.item.id);
		if (drawn) this.pose(drawn, held);
	}

	private pose(
		{ container, shadow, piece }: Drawn,
		{ item, x, y, lift, alpha = 1 }: HeldPiece,
	): void {
		const side = item.sizeM / this.unitM;
		container.position.set((x - this.origin.x) / this.unitM, (y - this.origin.y) / this.unitM);
		container.alpha = alpha;
		piece.scale.set((side / PICTURE.sidePx) * (1 + LIFTED.grow * lift));
		piece.position.set(0, -LIFTED.up * lift * side);
		piece.rotation = LIFTED.tilt * lift;
		shadow.scale.set((side / PICTURE.sidePx) * (1 + LIFTED.shadowGrow * lift));
		shadow.position.set(LIFTED.shadowAside * lift * side, 0);
		shadow.alpha = 1 - (1 - LIFTED.shadowAlpha) * lift;
	}

	private drawNames(): void {
		if (!this.scene || !this.palette) return;
		const { pieces = [], terrain } = this.scene;
		const heldIds = new Set(this.held.map(({ item }) => item.id));
		const labels = pieces.flatMap(({ id, label }) => (label && !heldIds.has(id) ? [label] : []));
		const { origin, unitM, palette } = this;
		this.names.draw(labels, terrain.liftPerM, origin, unitM, palette, this.hidden);
		this.drawHeldNames();
	}

	private drawHeldNames(): void {
		if (!this.palette) return;
		const labels = this.held.flatMap(({ item: { label }, x, y }): LabelItem[] =>
			label ? [{ ...label, key: `${label.key}@${x},${y}`, x, y, heightM: 0 }] : [],
		);
		const { origin, unitM, palette } = this;
		this.heldNames.draw(labels, 0, origin, unitM, palette, this.hidden);
	}

	destroy(): void {
		for (const texture of this.pictures.values()) texture.destroy(true);
		this.pictures.clear();
		this.names.destroy();
		this.heldNames.destroy();
		this.container.destroy({ children: true });
	}
}

/** A picture as the GPU holds it, with smaller copies for a piece drawn small. */
function textureOf(pixels: Uint8ClampedArray<ArrayBuffer>): Texture {
	const canvas = document.createElement('canvas');
	canvas.width = PICTURE.sidePx;
	canvas.height = PICTURE.sidePx;
	canvas
		.getContext('2d')
		?.putImageData(new ImageData(pixels, PICTURE.sidePx, PICTURE.sidePx), 0, 0);
	const texture = Texture.from(canvas, true);
	texture.source.autoGenerateMipmaps = true;
	texture.source.scaleMode = 'linear';
	return texture;
}
