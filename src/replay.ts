/**
 * Remembers which initData signatures were already exchanged for a session.
 *
 * initData stays valid for `maxAgeSeconds`. Without this guard anyone who captures the string
 * (a shared screen, a proxy log, a browser extension) can sign in as the user for that window.
 */
export interface ReplayGuard {
  /** Returns true the first time a key is seen and false on every later call until it expires. */
  claim(key: string, ttlSeconds: number): Promise<boolean>;
}

/** In-memory guard for a single process. For several instances, back the same interface with Redis `SET key 1 NX EX ttl`. */
export class MemoryReplayGuard implements ReplayGuard {
  private readonly seen = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  async claim(key: string, ttlSeconds: number): Promise<boolean> {
    const t = this.now();
    this.sweep(t);
    const expiresAt = this.seen.get(key);
    if (expiresAt !== undefined && expiresAt > t) return false;
    this.seen.set(key, t + ttlSeconds * 1000);
    return true;
  }

  get size(): number {
    return this.seen.size;
  }

  private sweep(t: number): void {
    for (const [key, expiresAt] of this.seen) if (expiresAt <= t) this.seen.delete(key);
  }
}
