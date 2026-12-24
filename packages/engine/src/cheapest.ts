/** A min-heap of lattice points by cost. Ties go to the point with the lower number, so the order is fixed. */
export class Cheapest {
	readonly #points: number[] = [];
	readonly #costs: number[] = [];

	get size(): number {
		return this.#points.length;
	}

	#before(a: number, b: number): boolean {
		const costA = this.#costs[a] ?? 0;
		const costB = this.#costs[b] ?? 0;
		return costA < costB || (costA === costB && (this.#points[a] ?? 0) < (this.#points[b] ?? 0));
	}

	#swap(a: number, b: number): void {
		const point = this.#points[a] ?? 0;
		const cost = this.#costs[a] ?? 0;
		this.#points[a] = this.#points[b] ?? 0;
		this.#costs[a] = this.#costs[b] ?? 0;
		this.#points[b] = point;
		this.#costs[b] = cost;
	}

	push(point: number, cost: number): void {
		let at = this.#points.length;
		this.#points.push(point);
		this.#costs.push(cost);
		while (at > 0) {
			const parent = (at - 1) >> 1;
			if (!this.#before(at, parent)) break;
			this.#swap(at, parent);
			at = parent;
		}
	}

	pop(): number {
		const top = this.#points[0] ?? -1;
		const last = this.#points.length - 1;
		this.#swap(0, last);
		this.#points.pop();
		this.#costs.pop();
		let at = 0;
		for (;;) {
			const left = at * 2 + 1;
			const right = left + 1;
			let least = at;
			if (left < last && this.#before(left, least)) least = left;
			if (right < last && this.#before(right, least)) least = right;
			if (least === at) break;
			this.#swap(at, least);
			at = least;
		}
		return top;
	}
}
