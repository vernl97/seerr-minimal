import { LRUCache } from 'lru-cache';

export type AvailableCacheIds = 'tmdb' | 'radarr' | 'plextv' | 'letterboxd';

const DEFAULT_TTL = 300;

// Limits key count, not memory, since TMDB never caps the credits rosters.
const TMDB_MAX_KEYS = 1000;

// Only the rolling quality profile and root folder lookups reach this tier, and
// keys are prefixed by server url, so this is a few keys.
const RADARR_MAX_KEYS = 64;

// plex.tv lookups, shared between users as the token is not part of the key.
const PLEX_TV_MAX_KEYS = 5000;

// Letterboxd film slug -> TMDB id (never changes), plus recently parsed lists.
const LETTERBOXD_MAX_KEYS = 20000;

export interface CacheStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttl?: number): boolean;
  del(key: string): number;
  getTtl(key: string): number | undefined;
}

class LruCacheStore implements CacheStore {
  private cache: LRUCache<string, { value: unknown }>;
  private stdTtl: number;

  constructor({ max, stdTtl }: { max: number; stdTtl: number }) {
    this.stdTtl = stdTtl;
    this.cache = new LRUCache<string, { value: unknown }>({
      max,
      ttl: stdTtl * 1000,
      // Without this, expired entries are only dropped when their key is read.
      ttlAutopurge: true,
    });
  }

  // Cloned on read because callers may mutate what they get back.
  public get<T>(key: string): T | undefined {
    const entry = this.cache.get(key);

    return entry === undefined
      ? undefined
      : (structuredClone(entry.value) as T);
  }

  public set<T>(key: string, value: T, ttl?: number): boolean {
    // A ttl of 0 means the entry never expires.
    this.cache.set(
      key,
      { value: structuredClone(value) },
      { ttl: (ttl ?? this.stdTtl) * 1000 }
    );

    return true;
  }

  public del(key: string): number {
    return this.cache.delete(key) ? 1 : 0;
  }

  public getTtl(key: string): number | undefined {
    if (!this.cache.has(key)) {
      return undefined;
    }

    const remaining = this.cache.getRemainingTTL(key);

    // Keys with no expiry report 0.
    return remaining === Infinity ? 0 : Date.now() + remaining;
  }
}

const caches: Record<AvailableCacheIds, CacheStore> = {
  tmdb: new LruCacheStore({ stdTtl: 21600, max: TMDB_MAX_KEYS }),
  radarr: new LruCacheStore({ stdTtl: DEFAULT_TTL, max: RADARR_MAX_KEYS }),
  plextv: new LruCacheStore({ stdTtl: 86400 * 7, max: PLEX_TV_MAX_KEYS }),
  // Below ~24.8 days, the most a Node timer (ttlAutopurge) can wait
  letterboxd: new LruCacheStore({
    stdTtl: 86400 * 14,
    max: LETTERBOXD_MAX_KEYS,
  }),
};

const cacheManager = {
  getCache: (id: AvailableCacheIds): CacheStore => caches[id],
};

export default cacheManager;
