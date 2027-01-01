/**
 * Distributed Rate Limiter
 *
 * Implements a sliding window rate limiter that uses an external distributed store
 * for coordination across multiple instances. This enables rate limiting in
 * distributed systems where multiple servers need to share rate limit state.
 *
 * Issue: firebase-j8bm - REFACTOR: Rate limiting - Add distributed rate limiting
 */

/**
 * Interface for distributed storage backends
 * Implementations can use Redis, Memcached, DynamoDB, or any other distributed store
 */
export interface DistributedStore {
  /**
   * Get a value from the store
   * @param key - The key to retrieve
   * @returns The stored value or null if not found
   */
  get(key: string): Promise<number | null>

  /**
   * Set a value in the store with a TTL
   * @param key - The key to set
   * @param value - The value to store
   * @param ttl - Time to live in milliseconds
   */
  set(key: string, value: number, ttl: number): Promise<void>

  /**
   * Atomically increment a value in the store
   * If the key doesn't exist, it should be initialized to 0 before incrementing
   * @param key - The key to increment
   * @param delta - The amount to increment by
   * @param ttl - Time to live in milliseconds (applied on first increment)
   * @returns The new value after incrementing
   */
  increment(key: string, delta: number, ttl: number): Promise<number>
}

/**
 * Configuration for the distributed rate limiter
 */
export interface DistributedRateLimiterConfig {
  /** The distributed store to use for coordination */
  store: DistributedStore
  /** Prefix for all keys in the store (default: 'ratelimit:') */
  keyPrefix?: string
  /** Time window in milliseconds for rate limiting */
  windowMs: number
  /** Maximum number of requests allowed per window */
  max: number
}

/**
 * Result of a rate limit check
 */
export interface RateLimitResult {
  /** Whether the request is allowed */
  allowed: boolean
  /** Number of remaining tokens in the current window */
  remaining: number
  /** Timestamp when the current window resets */
  resetAt: number
}

/**
 * Distributed rate limiter using sliding window algorithm
 *
 * @example
 * ```typescript
 * // Using with Redis (pseudo-code)
 * const store: DistributedStore = {
 *   async get(key) { return redis.get(key) },
 *   async set(key, value, ttl) { await redis.setex(key, ttl / 1000, value) },
 *   async increment(key, delta, ttl) {
 *     const result = await redis.incrby(key, delta)
 *     if (result === delta) await redis.pexpire(key, ttl)
 *     return result
 *   }
 * }
 *
 * const limiter = new DistributedRateLimiter({
 *   store,
 *   windowMs: 60000, // 1 minute
 *   max: 100, // 100 requests per minute
 * })
 *
 * if (await limiter.consume('user:123')) {
 *   // Request allowed
 * } else {
 *   // Rate limited
 * }
 * ```
 */
export class DistributedRateLimiter {
  private store: DistributedStore
  private keyPrefix: string
  private windowMs: number
  private max: number

  constructor(config: DistributedRateLimiterConfig) {
    if (config.windowMs <= 0) {
      throw new Error('Window size must be positive')
    }
    if (config.max <= 0) {
      throw new Error('Max requests must be positive')
    }

    this.store = config.store
    this.keyPrefix = config.keyPrefix ?? 'ratelimit:'
    this.windowMs = config.windowMs
    this.max = config.max
  }

  /**
   * Get the storage key for a rate limit key
   * @param key - The rate limit key (e.g., user ID or IP address)
   * @returns The full storage key with prefix
   */
  private getStorageKey(key: string): string {
    const windowStart = this.getCurrentWindowStart()
    return `${this.keyPrefix}${key}:${windowStart}`
  }

  /**
   * Get the start timestamp of the current window
   * @returns The window start timestamp
   */
  private getCurrentWindowStart(): number {
    const now = Date.now()
    return Math.floor(now / this.windowMs) * this.windowMs
  }

  /**
   * Try to consume tokens from the rate limiter
   * @param key - The rate limit key (e.g., user ID or IP address)
   * @param tokens - Number of tokens to consume (default: 1)
   * @returns true if tokens were consumed, false if rate limited
   */
  async consume(key: string, tokens: number = 1): Promise<boolean> {
    if (tokens <= 0) {
      return true
    }

    const storageKey = this.getStorageKey(key)
    const currentCount = await this.store.increment(storageKey, tokens, this.windowMs)

    return currentCount <= this.max
  }

  /**
   * Check if tokens are available without consuming them
   * @param key - The rate limit key (e.g., user ID or IP address)
   * @param tokens - Number of tokens to check (default: 1)
   * @returns true if tokens are available
   */
  async check(key: string, tokens: number = 1): Promise<boolean> {
    if (tokens <= 0) {
      return true
    }

    const remaining = await this.getRemainingTokens(key)
    return remaining >= tokens
  }

  /**
   * Get the number of remaining tokens for a key
   * @param key - The rate limit key
   * @returns Number of remaining tokens in the current window
   */
  async getRemainingTokens(key: string): Promise<number> {
    const storageKey = this.getStorageKey(key)
    const currentCount = await this.store.get(storageKey)

    if (currentCount === null) {
      return this.max
    }

    return Math.max(0, this.max - currentCount)
  }

  /**
   * Reset the rate limit for a key
   * @param key - The rate limit key
   */
  async reset(key: string): Promise<void> {
    const storageKey = this.getStorageKey(key)
    await this.store.set(storageKey, 0, this.windowMs)
  }

  /**
   * Get detailed rate limit information for a key
   * @param key - The rate limit key
   * @returns Rate limit result with allowed status, remaining tokens, and reset time
   */
  async getStatus(key: string): Promise<RateLimitResult> {
    const storageKey = this.getStorageKey(key)
    const currentCount = await this.store.get(storageKey)
    const windowStart = this.getCurrentWindowStart()

    const used = currentCount ?? 0
    const remaining = Math.max(0, this.max - used)
    const resetAt = windowStart + this.windowMs

    return {
      allowed: remaining > 0,
      remaining,
      resetAt,
    }
  }

  /**
   * Get the current configuration
   * @returns A copy of the configuration (excluding store)
   */
  getConfig(): Omit<DistributedRateLimiterConfig, 'store'> & { keyPrefix: string } {
    return {
      keyPrefix: this.keyPrefix,
      windowMs: this.windowMs,
      max: this.max,
    }
  }
}

/**
 * In-memory implementation of DistributedStore for testing
 * NOT suitable for production use in distributed systems
 */
export class MemoryDistributedStore implements DistributedStore {
  private data = new Map<string, { value: number; expiresAt: number }>()

  /**
   * Get a value from the store
   * @param key - The key to retrieve
   * @returns The stored value or null if not found/expired
   */
  async get(key: string): Promise<number | null> {
    const entry = this.data.get(key)

    if (!entry) {
      return null
    }

    if (Date.now() > entry.expiresAt) {
      this.data.delete(key)
      return null
    }

    return entry.value
  }

  /**
   * Set a value in the store with a TTL
   * @param key - The key to set
   * @param value - The value to store
   * @param ttl - Time to live in milliseconds
   */
  async set(key: string, value: number, ttl: number): Promise<void> {
    this.data.set(key, {
      value,
      expiresAt: Date.now() + ttl,
    })
  }

  /**
   * Atomically increment a value in the store
   * @param key - The key to increment
   * @param delta - The amount to increment by
   * @param ttl - Time to live in milliseconds
   * @returns The new value after incrementing
   */
  async increment(key: string, delta: number, ttl: number): Promise<number> {
    const entry = this.data.get(key)
    const now = Date.now()

    // Check if entry exists and is not expired
    if (entry && now <= entry.expiresAt) {
      entry.value += delta
      return entry.value
    }

    // Create new entry
    const newValue = delta
    this.data.set(key, {
      value: newValue,
      expiresAt: now + ttl,
    })

    return newValue
  }

  /**
   * Clear all data from the store
   * Useful for testing
   */
  clear(): void {
    this.data.clear()
  }

  /**
   * Get the number of entries in the store
   * Useful for testing
   */
  size(): number {
    return this.data.size
  }

  /**
   * Remove expired entries from the store
   * @returns Number of entries removed
   */
  cleanup(): number {
    const now = Date.now()
    let removed = 0

    for (const [key, entry] of this.data.entries()) {
      if (now > entry.expiresAt) {
        this.data.delete(key)
        removed++
      }
    }

    return removed
  }
}

/**
 * Create a distributed rate limiter with the given configuration
 * @param config - Distributed rate limiter configuration
 * @returns A new DistributedRateLimiter instance
 */
export function createDistributedRateLimiter(
  config: DistributedRateLimiterConfig
): DistributedRateLimiter {
  return new DistributedRateLimiter(config)
}

/**
 * Create an in-memory distributed store for testing
 * @returns A new MemoryDistributedStore instance
 */
export function createMemoryStore(): MemoryDistributedStore {
  return new MemoryDistributedStore()
}
