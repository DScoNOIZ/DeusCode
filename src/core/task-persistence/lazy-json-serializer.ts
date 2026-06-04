/**
 * Lazy JSON serializer with caching.
 *
 * JSON.stringify is expensive (~0.08ms for 100 messages, ~1.3ms for 1000 messages).
 * With frequent saveClineMessages calls, serializing the same data repeatedly
 * adds unnecessary overhead. This utility caches the JSON.stringify result
 * and returns it until the data is marked as dirty.
 */
export class LazyJsonSerializer<T extends object> {
	private _cache: string | null = null
	private _isDirty = true

	/**
	 * Returns the cached JSON string, or re-serializes if dirty.
	 */
	serialize(obj: T): string {
		if (this._cache === null || this._isDirty) {
			this._cache = JSON.stringify(obj)
			this._isDirty = false
		}
		return this._cache
	}

	/**
	 * Marks the cache as stale — next serialize() will recreate the string.
	 */
	markDirty(): void {
		this._isDirty = true
	}

	/**
	 * Forces cache cleanup.
	 */
	clear(): void {
		this._cache = null
		this._isDirty = true
	}

	/**
	 * Pre-warms the cache without returning a value.
	 */
	prewarm(obj: T): void {
		this._cache = JSON.stringify(obj)
		this._isDirty = false
	}

	/**
	 * Returns whether the cache is currently stale.
	 */
	get isDirty(): boolean {
		return this._isDirty
	}
}
