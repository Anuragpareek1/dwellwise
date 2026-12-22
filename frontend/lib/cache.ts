// A tiny in-memory cache so pages that share data (the vehicle list, the summary) don't
// fetch it again on every navigation.

const store = new Map<string, { at: number; value: Promise<unknown> }>();
const TTL_MS = 60_000;

/** Forget everything, for example after a new inventory is imported. */
export function clearCache(): void {
  store.clear();
}

export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = load().catch((err: unknown) => {
    store.delete(key);
    throw err;
  });
  store.set(key, { at: Date.now(), value });
  return value;
}
