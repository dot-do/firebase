/**
 * Firebase Security Rules Cache
 *
 * This module provides caching for rule evaluation results to improve performance.
 * Cache entries are keyed by operation, path, and auth UID, with configurable TTL.
 */

// ============================================================================
// Types
// ============================================================================

/**
 * Cache key components for rule evaluation
 */
export interface CacheKey {
  /** The operation being performed (read, write, create, update, delete, list) */
  operation: string
  /** The document/collection path */
  path: string
  /** The authenticated user's UID (if any) */
  authUid?: string
}

/**
 * Cache entry storing the evaluation result
 */
export interface CacheEntry {
  /** The cached evaluation result */
  result: boolean
  /** Timestamp when the entry was created */
  timestamp: number
  /** Time-to-live in milliseconds */
  ttl: number
}

/**
 * Cache statistics
 */
export interface CacheStats {
  /** Number of cache hits */
  hits: number
  /** Number of cache misses */
  misses: number
  /** Current number of entries in the cache */
  size: number
}

// ============================================================================
// RuleCache Implementation
// ============================================================================

/**
 * Cache for rule evaluation results
 *
 * Provides caching with TTL support and pattern-based invalidation.
 * Improves performance by avoiding redundant rule evaluations.
 */
export class RuleCache {
  private cache = new Map<string, CacheEntry>()
  private defaultTTL = 60000 // 1 minute
  private hits = 0
  private misses = 0

  /**
   * Create a new RuleCache instance
   * @param defaultTTL - Default time-to-live in milliseconds (default: 60000ms)
   */
  constructor(defaultTTL?: number) {
    if (defaultTTL !== undefined) {
      this.defaultTTL = defaultTTL
    }
  }

  /**
   * Generate a string key from cache key components
   */
  private generateKey(key: CacheKey): string {
    const authPart = key.authUid !== undefined ? key.authUid : '__anon__'
    return `${key.operation}:${key.path}:${authPart}`
  }

  /**
   * Get a cached entry if it exists and is not expired
   * @param key - The cache key
   * @returns The cached entry or undefined if not found/expired
   */
  get(key: CacheKey): CacheEntry | undefined {
    const cacheKey = this.generateKey(key)
    const entry = this.cache.get(cacheKey)

    if (!entry) {
      this.misses++
      return undefined
    }

    // Check if entry has expired
    const now = Date.now()
    if (now - entry.timestamp > entry.ttl) {
      // Entry expired, remove it
      this.cache.delete(cacheKey)
      this.misses++
      return undefined
    }

    this.hits++
    return entry
  }

  /**
   * Store a result in the cache
   * @param key - The cache key
   * @param result - The rule evaluation result
   * @param ttl - Optional TTL in milliseconds (uses defaultTTL if not specified)
   */
  set(key: CacheKey, result: boolean, ttl?: number): void {
    const cacheKey = this.generateKey(key)
    const entry: CacheEntry = {
      result,
      timestamp: Date.now(),
      ttl: ttl ?? this.defaultTTL,
    }
    this.cache.set(cacheKey, entry)
  }

  /**
   * Invalidate cache entries matching a pattern
   * @param pattern - Optional path pattern to match. If not provided, does nothing.
   *                  Use clear() to remove all entries.
   *                  Pattern supports:
   *                  - Exact match: "/users/123"
   *                  - Prefix match with wildcard: "/users/*" matches "/users/123", "/users/456"
   *                  - Deep wildcard: "/users/**" matches "/users/123/posts/456"
   */
  invalidate(pattern?: string): void {
    if (pattern === undefined) {
      return
    }

    // Handle wildcard patterns
    if (pattern.endsWith('/**')) {
      // Deep wildcard: match all paths starting with the prefix
      const prefix = pattern.slice(0, -3) // Remove /**
      for (const [cacheKey] of this.cache) {
        // Extract path from cache key (format: "operation:path:authUid")
        const parts = cacheKey.split(':')
        if (parts.length >= 2) {
          const path = parts.slice(1, -1).join(':') // Handle paths with colons
          if (path.startsWith(prefix)) {
            this.cache.delete(cacheKey)
          }
        }
      }
    } else if (pattern.endsWith('/*')) {
      // Single level wildcard: match direct children only
      const prefix = pattern.slice(0, -2) // Remove /*
      const prefixDepth = prefix.split('/').filter(Boolean).length

      for (const [cacheKey] of this.cache) {
        const parts = cacheKey.split(':')
        if (parts.length >= 2) {
          const path = parts.slice(1, -1).join(':')
          if (path.startsWith(prefix)) {
            // Check if it's a direct child (one level deeper)
            const pathDepth = path.split('/').filter(Boolean).length
            if (pathDepth === prefixDepth + 1) {
              this.cache.delete(cacheKey)
            }
          }
        }
      }
    } else {
      // Exact match: invalidate all entries for this path (any operation, any user)
      for (const [cacheKey] of this.cache) {
        const parts = cacheKey.split(':')
        if (parts.length >= 2) {
          const path = parts.slice(1, -1).join(':')
          if (path === pattern) {
            this.cache.delete(cacheKey)
          }
        }
      }
    }
  }

  /**
   * Clear all entries from the cache
   */
  clear(): void {
    this.cache.clear()
    // Don't reset stats - they're cumulative
  }

  /**
   * Get cache statistics
   * @returns Object containing hits, misses, and current size
   */
  stats(): CacheStats {
    return {
      hits: this.hits,
      misses: this.misses,
      size: this.cache.size,
    }
  }

  /**
   * Reset statistics counters
   */
  resetStats(): void {
    this.hits = 0
    this.misses = 0
  }

  /**
   * Remove expired entries from the cache
   * Call this periodically to prevent memory bloat
   */
  cleanup(): void {
    const now = Date.now()
    for (const [key, entry] of this.cache) {
      if (now - entry.timestamp > entry.ttl) {
        this.cache.delete(key)
      }
    }
  }

  /**
   * Get the default TTL
   */
  getDefaultTTL(): number {
    return this.defaultTTL
  }

  /**
   * Set the default TTL
   * @param ttl - New default TTL in milliseconds
   */
  setDefaultTTL(ttl: number): void {
    this.defaultTTL = ttl
  }
}

/**
 * Create a new RuleCache instance
 * @param defaultTTL - Optional default TTL in milliseconds
 */
export function createRuleCache(defaultTTL?: number): RuleCache {
  return new RuleCache(defaultTTL)
}
