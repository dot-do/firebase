import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  TokenBucket,
  createTokenBucket,
  type TokenBucketConfig,
} from '../../src/utils/rate-limiter.js'

describe('TokenBucket', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('constructor', () => {
    it('should create a bucket with default initial tokens equal to capacity', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })
      expect(bucket.getTokens()).toBe(10)
    })

    it('should create a bucket with custom initial tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 3 })
      expect(bucket.getTokens()).toBe(3)
    })

    it('should cap initial tokens at capacity', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 20 })
      expect(bucket.getTokens()).toBe(10)
    })

    it('should throw error for non-positive capacity', () => {
      expect(() => new TokenBucket({ capacity: 0, refillRate: 5 })).toThrow('Capacity must be positive')
      expect(() => new TokenBucket({ capacity: -1, refillRate: 5 })).toThrow('Capacity must be positive')
    })

    it('should throw error for negative refill rate', () => {
      expect(() => new TokenBucket({ capacity: 10, refillRate: -1 })).toThrow('Refill rate cannot be negative')
    })

    it('should throw error for negative initial tokens', () => {
      expect(() => new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: -1 })).toThrow('Initial tokens cannot be negative')
    })

    it('should allow zero refill rate (no refilling)', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 0 })
      expect(bucket.getTokens()).toBe(10)
    })
  })

  describe('consume', () => {
    it('should consume tokens when available', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })

      expect(bucket.consume()).toBe(true)
      expect(bucket.getTokens()).toBe(9)
    })

    it('should consume multiple tokens at once', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })

      expect(bucket.consume(5)).toBe(true)
      expect(bucket.getTokens()).toBe(5)
    })

    it('should fail when insufficient tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 2 })

      expect(bucket.consume(5)).toBe(false)
      expect(bucket.getTokens()).toBe(2) // Tokens unchanged
    })

    it('should fail when bucket is empty', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 0 })

      expect(bucket.consume()).toBe(false)
      expect(bucket.getTokens()).toBe(0)
    })

    it('should succeed for zero or negative token requests', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 0 })

      expect(bucket.consume(0)).toBe(true)
      expect(bucket.consume(-5)).toBe(true)
    })

    it('should drain bucket completely', () => {
      const bucket = new TokenBucket({ capacity: 5, refillRate: 1 })

      for (let i = 0; i < 5; i++) {
        expect(bucket.consume()).toBe(true)
      }
      expect(bucket.consume()).toBe(false)
      expect(bucket.getTokens()).toBe(0)
    })
  })

  describe('check', () => {
    it('should return true when tokens available without consuming', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })

      expect(bucket.check()).toBe(true)
      expect(bucket.getTokens()).toBe(10) // Tokens unchanged
    })

    it('should return true for multiple tokens when available', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })

      expect(bucket.check(5)).toBe(true)
      expect(bucket.getTokens()).toBe(10) // Tokens unchanged
    })

    it('should return false when insufficient tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 2 })

      expect(bucket.check(5)).toBe(false)
    })

    it('should return true for zero or negative token requests', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 0 })

      expect(bucket.check(0)).toBe(true)
      expect(bucket.check(-5)).toBe(true)
    })
  })

  describe('refill', () => {
    it('should refill tokens over time', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 0 })

      // Advance 1 second - should add 5 tokens
      vi.advanceTimersByTime(1000)
      bucket.refill()

      expect(bucket.getTokens()).toBe(5)
    })

    it('should not exceed capacity when refilling', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 8 })

      // Advance 1 second - would add 5 tokens but capacity is 10
      vi.advanceTimersByTime(1000)
      bucket.refill()

      expect(bucket.getTokens()).toBe(10)
    })

    it('should refill proportionally for partial seconds', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 10, initialTokens: 0 })

      // Advance 500ms - should add 5 tokens (10 per second * 0.5)
      vi.advanceTimersByTime(500)
      bucket.refill()

      expect(bucket.getTokens()).toBe(5)
    })

    it('should not refill when refill rate is zero', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 0, initialTokens: 0 })

      vi.advanceTimersByTime(10000)
      bucket.refill()

      expect(bucket.getTokens()).toBe(0)
    })

    it('should accumulate refills over multiple intervals', () => {
      const bucket = new TokenBucket({ capacity: 100, refillRate: 10, initialTokens: 0 })

      // Advance 2 seconds
      vi.advanceTimersByTime(2000)
      bucket.refill()

      expect(bucket.getTokens()).toBe(20)
    })
  })

  describe('getTokens', () => {
    it('should return current token count', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 7 })
      expect(bucket.getTokens()).toBe(7)
    })

    it('should trigger refill when called', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 10, initialTokens: 0 })

      vi.advanceTimersByTime(500)

      // getTokens should trigger refill
      expect(bucket.getTokens()).toBe(5)
    })
  })

  describe('reset', () => {
    it('should reset to initial tokens (capacity by default)', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })

      bucket.consume(5)
      expect(bucket.getTokens()).toBe(5)

      bucket.reset()
      expect(bucket.getTokens()).toBe(10)
    })

    it('should reset to custom initial tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 3 })

      bucket.consume(2)
      expect(bucket.getTokens()).toBe(1)

      bucket.reset()
      expect(bucket.getTokens()).toBe(3)
    })

    it('should reset timer for refills', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 10, initialTokens: 0 })

      vi.advanceTimersByTime(500)
      bucket.reset()

      // After reset, should start fresh from initialTokens (0)
      expect(bucket.getTokens()).toBe(0)

      // Advance another 500ms - should refill from reset point
      vi.advanceTimersByTime(500)
      expect(bucket.getTokens()).toBe(5)
    })
  })

  describe('getConfig', () => {
    it('should return a copy of the configuration', () => {
      const config: TokenBucketConfig = { capacity: 10, refillRate: 5, initialTokens: 3 }
      const bucket = new TokenBucket(config)

      const returnedConfig = bucket.getConfig()
      expect(returnedConfig).toEqual(config)
      expect(returnedConfig).not.toBe(config) // Should be a copy
    })
  })

  describe('getWaitTime', () => {
    it('should return 0 when tokens are available', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5 })
      expect(bucket.getWaitTime()).toBe(0)
    })

    it('should return 0 for zero or negative token requests', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 5, initialTokens: 0 })
      expect(bucket.getWaitTime(0)).toBe(0)
      expect(bucket.getWaitTime(-5)).toBe(0)
    })

    it('should calculate wait time for insufficient tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 10, initialTokens: 0 })

      // Need 5 tokens, refill rate is 10/sec, so need 500ms
      expect(bucket.getWaitTime(5)).toBe(500)
    })

    it('should calculate wait time accounting for partial tokens', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 10, initialTokens: 3 })

      // Have 3, need 5, so need 2 more. At 10/sec, that's 200ms
      expect(bucket.getWaitTime(5)).toBe(200)
    })

    it('should return Infinity when refill rate is zero', () => {
      const bucket = new TokenBucket({ capacity: 10, refillRate: 0, initialTokens: 0 })
      expect(bucket.getWaitTime(5)).toBe(Infinity)
    })
  })

  describe('integration scenarios', () => {
    it('should handle burst followed by sustained rate', () => {
      // Allow burst of 10, sustain 2 per second
      const bucket = new TokenBucket({ capacity: 10, refillRate: 2 })

      // Burst: consume all 10
      for (let i = 0; i < 10; i++) {
        expect(bucket.consume()).toBe(true)
      }
      expect(bucket.consume()).toBe(false)

      // Wait 1 second, should have 2 tokens
      vi.advanceTimersByTime(1000)
      expect(bucket.consume()).toBe(true)
      expect(bucket.consume()).toBe(true)
      expect(bucket.consume()).toBe(false)
    })

    it('should work correctly with floating point refill rates', () => {
      // 0.5 tokens per second = 1 token every 2 seconds
      const bucket = new TokenBucket({ capacity: 10, refillRate: 0.5, initialTokens: 0 })

      vi.advanceTimersByTime(2000)
      expect(bucket.getTokens()).toBe(1)

      vi.advanceTimersByTime(4000)
      expect(bucket.getTokens()).toBe(3) // 1 + 2 more
    })

    it('should handle rapid consume and refill cycles', () => {
      const bucket = new TokenBucket({ capacity: 5, refillRate: 5, initialTokens: 5 })

      // Consume all
      for (let i = 0; i < 5; i++) {
        bucket.consume()
      }
      expect(bucket.getTokens()).toBe(0)

      // Wait 200ms, get 1 token
      vi.advanceTimersByTime(200)
      expect(bucket.consume()).toBe(true)
      expect(bucket.consume()).toBe(false)

      // Wait another 200ms, get 1 more token
      vi.advanceTimersByTime(200)
      expect(bucket.consume()).toBe(true)
    })

    it('should handle multiple token consumption correctly', () => {
      const bucket = new TokenBucket({ capacity: 100, refillRate: 10 })

      // Consume 50 tokens
      expect(bucket.consume(50)).toBe(true)
      expect(bucket.getTokens()).toBe(50)

      // Try to consume 60 more - should fail
      expect(bucket.consume(60)).toBe(false)
      expect(bucket.getTokens()).toBe(50) // Unchanged

      // Wait 1 second for 10 more
      vi.advanceTimersByTime(1000)
      expect(bucket.getTokens()).toBe(60)

      // Now consume 60
      expect(bucket.consume(60)).toBe(true)
      expect(bucket.getTokens()).toBe(0)
    })
  })

  describe('createTokenBucket factory', () => {
    it('should create a TokenBucket instance', () => {
      const bucket = createTokenBucket({ capacity: 10, refillRate: 5 })
      expect(bucket).toBeInstanceOf(TokenBucket)
      expect(bucket.getTokens()).toBe(10)
    })

    it('should pass configuration to TokenBucket', () => {
      const bucket = createTokenBucket({ capacity: 20, refillRate: 10, initialTokens: 5 })
      expect(bucket.getTokens()).toBe(5)
      expect(bucket.getConfig()).toEqual({ capacity: 20, refillRate: 10, initialTokens: 5 })
    })
  })
})
