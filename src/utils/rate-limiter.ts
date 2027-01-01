/**
 * Token Bucket Rate Limiter
 *
 * Implements the token bucket algorithm for rate limiting.
 * The bucket fills with tokens at a constant rate up to a maximum capacity.
 * Each operation consumes tokens from the bucket.
 * If insufficient tokens are available, the operation is rejected.
 */

/**
 * Configuration options for the token bucket
 */
export interface TokenBucketConfig {
  /** Maximum number of tokens the bucket can hold */
  capacity: number
  /** Number of tokens added per second */
  refillRate: number
  /** Initial number of tokens (defaults to capacity) */
  initialTokens?: number
}

/**
 * Token bucket implementation for rate limiting
 *
 * @example
 * ```typescript
 * // Allow 10 requests per second with burst of 20
 * const bucket = new TokenBucket({
 *   capacity: 20,
 *   refillRate: 10
 * })
 *
 * if (bucket.consume()) {
 *   // Request allowed
 * } else {
 *   // Rate limited
 * }
 * ```
 */
export class TokenBucket {
  private tokens: number
  private lastRefill: number
  private config: TokenBucketConfig

  constructor(config: TokenBucketConfig) {
    if (config.capacity <= 0) {
      throw new Error('Capacity must be positive')
    }
    if (config.refillRate < 0) {
      throw new Error('Refill rate cannot be negative')
    }
    if (config.initialTokens !== undefined && config.initialTokens < 0) {
      throw new Error('Initial tokens cannot be negative')
    }

    this.config = { ...config }
    this.tokens = config.initialTokens ?? config.capacity
    // Cap initial tokens at capacity
    if (this.tokens > config.capacity) {
      this.tokens = config.capacity
    }
    this.lastRefill = Date.now()
  }

  /**
   * Try to consume n tokens from the bucket
   * @param n Number of tokens to consume (default: 1)
   * @returns true if tokens were consumed, false if insufficient tokens
   */
  consume(n: number = 1): boolean {
    if (n <= 0) {
      return true
    }

    this.refill()

    if (this.tokens >= n) {
      this.tokens -= n
      return true
    }

    return false
  }

  /**
   * Check if n tokens are available without consuming them
   * @param n Number of tokens to check (default: 1)
   * @returns true if tokens are available
   */
  check(n: number = 1): boolean {
    if (n <= 0) {
      return true
    }

    this.refill()
    return this.tokens >= n
  }

  /**
   * Get the current number of tokens in the bucket
   * @returns Current token count
   */
  getTokens(): number {
    this.refill()
    return this.tokens
  }

  /**
   * Reset the bucket to its initial state
   */
  reset(): void {
    this.tokens = this.config.initialTokens ?? this.config.capacity
    if (this.tokens > this.config.capacity) {
      this.tokens = this.config.capacity
    }
    this.lastRefill = Date.now()
  }

  /**
   * Force a refill calculation based on elapsed time
   */
  refill(): void {
    const now = Date.now()
    const elapsed = now - this.lastRefill
    const tokensToAdd = (elapsed / 1000) * this.config.refillRate

    if (tokensToAdd > 0) {
      this.tokens = Math.min(this.config.capacity, this.tokens + tokensToAdd)
      this.lastRefill = now
    }
  }

  /**
   * Get the bucket configuration
   * @returns A copy of the bucket configuration
   */
  getConfig(): TokenBucketConfig {
    return { ...this.config }
  }

  /**
   * Calculate wait time in milliseconds until n tokens are available
   * @param n Number of tokens needed (default: 1)
   * @returns Milliseconds to wait, or 0 if tokens are already available
   */
  getWaitTime(n: number = 1): number {
    if (n <= 0) {
      return 0
    }

    this.refill()

    if (this.tokens >= n) {
      return 0
    }

    const tokensNeeded = n - this.tokens
    if (this.config.refillRate === 0) {
      return Infinity
    }

    return (tokensNeeded / this.config.refillRate) * 1000
  }
}

/**
 * Create a token bucket with the given configuration
 * @param config Token bucket configuration
 * @returns A new TokenBucket instance
 */
export function createTokenBucket(config: TokenBucketConfig): TokenBucket {
  return new TokenBucket(config)
}
