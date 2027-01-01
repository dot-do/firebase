/**
 * Per-User Rate Limiter
 *
 * Manages individual token bucket rate limiters for each user.
 * Provides automatic cleanup of inactive users to prevent memory leaks.
 *
 * Issue: firebase-09ae - GREEN: Rate limiting - Implement per-user tracking
 */

import { TokenBucket } from './rate-limiter.js'

/**
 * Configuration options for the user rate limiter
 */
export interface UserRateLimiterConfig {
  /** Maximum number of tokens each user's bucket can hold */
  defaultCapacity: number
  /** Number of tokens added per second for each user */
  defaultRefillRate: number
  /** Interval in milliseconds to cleanup inactive users (default: 60000 = 1 minute) */
  cleanupInterval?: number
  /** Maximum number of tracked users (default: 10000) */
  maxUsers?: number
  /** Time in milliseconds after which inactive users are cleaned up (default: 300000 = 5 minutes) */
  inactiveTimeout?: number
}

/**
 * Internal bucket metadata for tracking activity
 */
interface BucketEntry {
  bucket: TokenBucket
  lastActivity: number
}

/**
 * Statistics about the user rate limiter state
 */
export interface UserRateLimiterStats {
  /** Number of users currently tracked */
  users: number
  /** Total tokens across all user buckets */
  totalTokens: number
}

/**
 * Per-user rate limiter that manages individual token buckets for each user
 *
 * @example
 * ```typescript
 * // Allow each user 10 requests per second with burst of 20
 * const limiter = new UserRateLimiter({
 *   defaultCapacity: 20,
 *   defaultRefillRate: 10
 * })
 *
 * // Rate limit a specific user
 * if (limiter.consume(userId)) {
 *   // Request allowed
 * } else {
 *   // User is rate limited
 * }
 * ```
 */
export class UserRateLimiter {
  private buckets = new Map<string, BucketEntry>()
  private config: Required<UserRateLimiterConfig>
  private cleanupTimer: ReturnType<typeof setInterval> | null = null

  constructor(config: UserRateLimiterConfig) {
    if (config.defaultCapacity <= 0) {
      throw new Error('Default capacity must be positive')
    }
    if (config.defaultRefillRate < 0) {
      throw new Error('Default refill rate cannot be negative')
    }

    this.config = {
      defaultCapacity: config.defaultCapacity,
      defaultRefillRate: config.defaultRefillRate,
      cleanupInterval: config.cleanupInterval ?? 60000, // 1 minute default
      maxUsers: config.maxUsers ?? 10000,
      inactiveTimeout: config.inactiveTimeout ?? 300000, // 5 minutes default
    }

    // Start automatic cleanup if interval is set
    if (this.config.cleanupInterval > 0) {
      this.startAutoCleanup()
    }
  }

  /**
   * Get or create a token bucket for a user
   * @param userId - Unique identifier for the user
   * @returns The user's token bucket
   */
  getBucket(userId: string): TokenBucket {
    const entry = this.buckets.get(userId)

    if (entry) {
      entry.lastActivity = Date.now()
      return entry.bucket
    }

    // Check if we've hit the max users limit
    if (this.buckets.size >= this.config.maxUsers) {
      // Force cleanup to make room
      this.cleanup()

      // If still at max, evict oldest user
      if (this.buckets.size >= this.config.maxUsers) {
        this.evictOldest()
      }
    }

    // Create new bucket for user
    const bucket = new TokenBucket({
      capacity: this.config.defaultCapacity,
      refillRate: this.config.defaultRefillRate,
    })

    this.buckets.set(userId, {
      bucket,
      lastActivity: Date.now(),
    })

    return bucket
  }

  /**
   * Try to consume tokens for a user
   * @param userId - Unique identifier for the user
   * @param tokens - Number of tokens to consume (default: 1)
   * @returns true if tokens were consumed, false if rate limited
   */
  consume(userId: string, tokens: number = 1): boolean {
    const bucket = this.getBucket(userId)
    return bucket.consume(tokens)
  }

  /**
   * Check if a user can consume tokens without actually consuming them
   * @param userId - Unique identifier for the user
   * @param tokens - Number of tokens to check (default: 1)
   * @returns true if tokens are available
   */
  check(userId: string, tokens: number = 1): boolean {
    const bucket = this.getBucket(userId)
    return bucket.check(tokens)
  }

  /**
   * Reset a user's bucket to initial state
   * @param userId - Unique identifier for the user
   */
  reset(userId: string): void {
    const entry = this.buckets.get(userId)
    if (entry) {
      entry.bucket.reset()
      entry.lastActivity = Date.now()
    }
  }

  /**
   * Remove a user's bucket entirely
   * @param userId - Unique identifier for the user
   * @returns true if the user was removed
   */
  remove(userId: string): boolean {
    return this.buckets.delete(userId)
  }

  /**
   * Remove inactive users based on the inactiveTimeout configuration
   * @returns Number of users removed
   */
  cleanup(): number {
    const now = Date.now()
    let removedCount = 0

    for (const [userId, entry] of this.buckets.entries()) {
      if (now - entry.lastActivity > this.config.inactiveTimeout) {
        this.buckets.delete(userId)
        removedCount++
      }
    }

    return removedCount
  }

  /**
   * Get statistics about the rate limiter state
   * @returns Stats object with user count and total tokens
   */
  stats(): UserRateLimiterStats {
    let totalTokens = 0

    for (const entry of this.buckets.values()) {
      totalTokens += entry.bucket.getTokens()
    }

    return {
      users: this.buckets.size,
      totalTokens,
    }
  }

  /**
   * Check if a user has a bucket (without creating one)
   * @param userId - Unique identifier for the user
   * @returns true if the user has an existing bucket
   */
  has(userId: string): boolean {
    return this.buckets.has(userId)
  }

  /**
   * Clear all user buckets
   */
  clear(): void {
    this.buckets.clear()
  }

  /**
   * Stop the automatic cleanup timer
   */
  stopAutoCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
  }

  /**
   * Start the automatic cleanup timer
   */
  startAutoCleanup(): void {
    this.stopAutoCleanup()
    if (this.config.cleanupInterval > 0) {
      this.cleanupTimer = setInterval(() => {
        this.cleanup()
      }, this.config.cleanupInterval)
      // Unref the timer so it doesn't prevent process exit
      if (typeof this.cleanupTimer.unref === 'function') {
        this.cleanupTimer.unref()
      }
    }
  }

  /**
   * Get the current configuration
   * @returns A copy of the configuration
   */
  getConfig(): Required<UserRateLimiterConfig> {
    return { ...this.config }
  }

  /**
   * Evict the oldest (least recently active) user
   * @private
   */
  private evictOldest(): void {
    let oldestUserId: string | null = null
    let oldestTime = Infinity

    for (const [userId, entry] of this.buckets.entries()) {
      if (entry.lastActivity < oldestTime) {
        oldestTime = entry.lastActivity
        oldestUserId = userId
      }
    }

    if (oldestUserId) {
      this.buckets.delete(oldestUserId)
    }
  }
}

/**
 * Create a user rate limiter with the given configuration
 * @param config - User rate limiter configuration
 * @returns A new UserRateLimiter instance
 */
export function createUserRateLimiter(config: UserRateLimiterConfig): UserRateLimiter {
  return new UserRateLimiter(config)
}
