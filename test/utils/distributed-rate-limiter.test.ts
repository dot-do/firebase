import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  DistributedRateLimiter,
  MemoryDistributedStore,
  createDistributedRateLimiter,
  createMemoryStore,
  type DistributedStore,
  type DistributedRateLimiterConfig,
} from '../../src/utils/distributed-rate-limiter.js'

describe('DistributedRateLimiter', () => {
  let store: MemoryDistributedStore

  beforeEach(() => {
    vi.useFakeTimers()
    store = new MemoryDistributedStore()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('constructor', () => {
    it('should create a distributed rate limiter with valid config', () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
      })
      expect(limiter.getConfig().windowMs).toBe(60000)
      expect(limiter.getConfig().max).toBe(100)
    })

    it('should throw error for non-positive window size', () => {
      expect(
        () =>
          new DistributedRateLimiter({
            store,
            windowMs: 0,
            max: 100,
          })
      ).toThrow('Window size must be positive')

      expect(
        () =>
          new DistributedRateLimiter({
            store,
            windowMs: -1000,
            max: 100,
          })
      ).toThrow('Window size must be positive')
    })

    it('should throw error for non-positive max requests', () => {
      expect(
        () =>
          new DistributedRateLimiter({
            store,
            windowMs: 60000,
            max: 0,
          })
      ).toThrow('Max requests must be positive')

      expect(
        () =>
          new DistributedRateLimiter({
            store,
            windowMs: 60000,
            max: -10,
          })
      ).toThrow('Max requests must be positive')
    })

    it('should apply default key prefix', () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
      })
      expect(limiter.getConfig().keyPrefix).toBe('ratelimit:')
    })

    it('should accept custom key prefix', () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
        keyPrefix: 'api:limit:',
      })
      expect(limiter.getConfig().keyPrefix).toBe('api:limit:')
    })
  })

  describe('consume', () => {
    it('should allow requests within the limit', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      for (let i = 0; i < 10; i++) {
        const result = await limiter.consume('user1')
        expect(result).toBe(true)
      }
    })

    it('should reject requests exceeding the limit', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Exhaust the limit
      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }

      // Next request should be rejected
      const result = await limiter.consume('user1')
      expect(result).toBe(false)
    })

    it('should consume multiple tokens at once', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      const result1 = await limiter.consume('user1', 5)
      expect(result1).toBe(true)

      const remaining = await limiter.getRemainingTokens('user1')
      expect(remaining).toBe(5)

      const result2 = await limiter.consume('user1', 6)
      expect(result2).toBe(false) // Would exceed limit
    })

    it('should handle zero or negative tokens', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      const result1 = await limiter.consume('user1', 0)
      expect(result1).toBe(true)

      const result2 = await limiter.consume('user1', -5)
      expect(result2).toBe(true)

      // No tokens should have been consumed
      const remaining = await limiter.getRemainingTokens('user1')
      expect(remaining).toBe(10)
    })

    it('should track different keys independently', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Exhaust user1's limit
      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }

      // user2 should still have full quota
      const result = await limiter.consume('user2')
      expect(result).toBe(true)

      const remaining = await limiter.getRemainingTokens('user2')
      expect(remaining).toBe(4)
    })

    it('should reset after window expires', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Exhaust the limit
      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }
      expect(await limiter.consume('user1')).toBe(false)

      // Advance time past the window
      vi.advanceTimersByTime(60001)

      // Should be able to make requests again
      const result = await limiter.consume('user1')
      expect(result).toBe(true)
    })
  })

  describe('check', () => {
    it('should check availability without consuming tokens', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      const available = await limiter.check('user1')
      expect(available).toBe(true)

      // Tokens should not be consumed
      const remaining = await limiter.getRemainingTokens('user1')
      expect(remaining).toBe(10)
    })

    it('should return false when insufficient tokens', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Consume all tokens
      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }

      const available = await limiter.check('user1')
      expect(available).toBe(false)
    })

    it('should check multiple tokens', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      await limiter.consume('user1', 7)

      expect(await limiter.check('user1', 3)).toBe(true)
      expect(await limiter.check('user1', 4)).toBe(false)
    })

    it('should handle zero or negative tokens', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      // Zero tokens check should always return true
      expect(await limiter.check('user1', 0)).toBe(true)

      // Negative tokens check should always return true
      expect(await limiter.check('user1', -5)).toBe(true)

      // No tokens should have been consumed
      const remaining = await limiter.getRemainingTokens('user1')
      expect(remaining).toBe(10)
    })
  })

  describe('getRemainingTokens', () => {
    it('should return max for new keys', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
      })

      const remaining = await limiter.getRemainingTokens('newuser')
      expect(remaining).toBe(100)
    })

    it('should return correct remaining count', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      await limiter.consume('user1', 3)
      expect(await limiter.getRemainingTokens('user1')).toBe(7)

      await limiter.consume('user1', 4)
      expect(await limiter.getRemainingTokens('user1')).toBe(3)
    })

    it('should not return negative values', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Consume beyond limit
      for (let i = 0; i < 10; i++) {
        await limiter.consume('user1')
      }

      const remaining = await limiter.getRemainingTokens('user1')
      expect(remaining).toBe(0)
    })
  })

  describe('reset', () => {
    it('should reset a key to full capacity', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      await limiter.consume('user1', 8)
      expect(await limiter.getRemainingTokens('user1')).toBe(2)

      await limiter.reset('user1')
      expect(await limiter.getRemainingTokens('user1')).toBe(10)
    })

    it('should allow requests after reset', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      // Exhaust limit
      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }
      expect(await limiter.consume('user1')).toBe(false)

      // Reset and try again
      await limiter.reset('user1')
      expect(await limiter.consume('user1')).toBe(true)
    })
  })

  describe('getStatus', () => {
    it('should return full status for new keys', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
      })

      const status = await limiter.getStatus('newuser')
      expect(status.allowed).toBe(true)
      expect(status.remaining).toBe(100)
      expect(status.resetAt).toBeGreaterThan(Date.now())
    })

    it('should return correct status after consumption', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      await limiter.consume('user1', 7)

      const status = await limiter.getStatus('user1')
      expect(status.allowed).toBe(true)
      expect(status.remaining).toBe(3)
    })

    it('should return not allowed when exhausted', async () => {
      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 5,
      })

      for (let i = 0; i < 5; i++) {
        await limiter.consume('user1')
      }

      const status = await limiter.getStatus('user1')
      expect(status.allowed).toBe(false)
      expect(status.remaining).toBe(0)
    })

    it('should return correct reset time', async () => {
      vi.setSystemTime(new Date('2024-01-01T00:00:30.000Z'))

      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000, // 1 minute window
        max: 10,
      })

      const status = await limiter.getStatus('user1')
      // Window started at 00:00:00, so reset should be at 00:01:00
      expect(status.resetAt).toBe(new Date('2024-01-01T00:01:00.000Z').getTime())
    })
  })

  describe('window sliding', () => {
    it('should use fixed windows', async () => {
      vi.setSystemTime(new Date('2024-01-01T00:00:30.000Z'))

      const limiter = new DistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 10,
      })

      await limiter.consume('user1', 5)
      expect(await limiter.getRemainingTokens('user1')).toBe(5)

      // Move to end of current window
      vi.advanceTimersByTime(29000) // Now at 00:00:59
      expect(await limiter.getRemainingTokens('user1')).toBe(5)

      // Move to next window
      vi.advanceTimersByTime(2000) // Now at 00:01:01
      expect(await limiter.getRemainingTokens('user1')).toBe(10)
    })
  })
})

describe('MemoryDistributedStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('get', () => {
    it('should return null for non-existent keys', async () => {
      const store = new MemoryDistributedStore()
      const value = await store.get('nonexistent')
      expect(value).toBeNull()
    })

    it('should return stored values', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 42, 60000)
      const value = await store.get('key1')
      expect(value).toBe(42)
    })

    it('should return null for expired keys', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 42, 1000)

      vi.advanceTimersByTime(1001)

      const value = await store.get('key1')
      expect(value).toBeNull()
    })

    it('should return value just before expiration', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 42, 1000)

      vi.advanceTimersByTime(999)

      const value = await store.get('key1')
      expect(value).toBe(42)
    })
  })

  describe('set', () => {
    it('should store values with TTL', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 100, 5000)

      expect(await store.get('key1')).toBe(100)

      vi.advanceTimersByTime(4999)
      expect(await store.get('key1')).toBe(100)

      vi.advanceTimersByTime(2)
      expect(await store.get('key1')).toBeNull()
    })

    it('should overwrite existing values', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 100, 5000)
      await store.set('key1', 200, 5000)

      expect(await store.get('key1')).toBe(200)
    })
  })

  describe('increment', () => {
    it('should initialize and increment new keys', async () => {
      const store = new MemoryDistributedStore()
      const result = await store.increment('counter', 5, 60000)
      expect(result).toBe(5)
    })

    it('should increment existing keys', async () => {
      const store = new MemoryDistributedStore()
      await store.increment('counter', 5, 60000)
      const result = await store.increment('counter', 3, 60000)
      expect(result).toBe(8)
    })

    it('should handle multiple increments', async () => {
      const store = new MemoryDistributedStore()

      expect(await store.increment('counter', 1, 60000)).toBe(1)
      expect(await store.increment('counter', 1, 60000)).toBe(2)
      expect(await store.increment('counter', 1, 60000)).toBe(3)
      expect(await store.increment('counter', 10, 60000)).toBe(13)
    })

    it('should reset expired keys on increment', async () => {
      const store = new MemoryDistributedStore()
      await store.increment('counter', 100, 1000)

      vi.advanceTimersByTime(1001)

      const result = await store.increment('counter', 5, 1000)
      expect(result).toBe(5) // Reset to 0, then incremented by 5
    })

    it('should preserve TTL for existing keys', async () => {
      const store = new MemoryDistributedStore()
      await store.increment('counter', 1, 5000)

      vi.advanceTimersByTime(3000)

      await store.increment('counter', 1, 5000)

      // Original TTL should still apply
      vi.advanceTimersByTime(2001)
      expect(await store.get('counter')).toBeNull()
    })
  })

  describe('clear', () => {
    it('should remove all entries', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 1, 60000)
      await store.set('key2', 2, 60000)
      await store.set('key3', 3, 60000)

      expect(store.size()).toBe(3)

      store.clear()

      expect(store.size()).toBe(0)
      expect(await store.get('key1')).toBeNull()
    })
  })

  describe('size', () => {
    it('should return the number of entries', async () => {
      const store = new MemoryDistributedStore()
      expect(store.size()).toBe(0)

      await store.set('key1', 1, 60000)
      expect(store.size()).toBe(1)

      await store.set('key2', 2, 60000)
      expect(store.size()).toBe(2)
    })
  })

  describe('cleanup', () => {
    it('should remove expired entries', async () => {
      const store = new MemoryDistributedStore()
      await store.set('short', 1, 1000)
      await store.set('long', 2, 10000)

      vi.advanceTimersByTime(2000)

      const removed = store.cleanup()
      expect(removed).toBe(1)
      expect(store.size()).toBe(1)
      expect(await store.get('short')).toBeNull()
      expect(await store.get('long')).toBe(2)
    })

    it('should return 0 when no entries expired', async () => {
      const store = new MemoryDistributedStore()
      await store.set('key1', 1, 60000)
      await store.set('key2', 2, 60000)

      const removed = store.cleanup()
      expect(removed).toBe(0)
    })
  })
})

describe('Factory functions', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('createDistributedRateLimiter', () => {
    it('should create a DistributedRateLimiter instance', () => {
      const store = new MemoryDistributedStore()
      const limiter = createDistributedRateLimiter({
        store,
        windowMs: 60000,
        max: 100,
      })

      expect(limiter).toBeInstanceOf(DistributedRateLimiter)
    })

    it('should pass configuration correctly', () => {
      const store = new MemoryDistributedStore()
      const limiter = createDistributedRateLimiter({
        store,
        windowMs: 30000,
        max: 50,
        keyPrefix: 'custom:',
      })

      const config = limiter.getConfig()
      expect(config.windowMs).toBe(30000)
      expect(config.max).toBe(50)
      expect(config.keyPrefix).toBe('custom:')
    })
  })

  describe('createMemoryStore', () => {
    it('should create a MemoryDistributedStore instance', () => {
      const store = createMemoryStore()
      expect(store).toBeInstanceOf(MemoryDistributedStore)
    })
  })
})

describe('Integration scenarios', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should handle API rate limiting scenario', async () => {
    const store = new MemoryDistributedStore()
    const limiter = new DistributedRateLimiter({
      store,
      windowMs: 60000, // 1 minute
      max: 100, // 100 requests per minute
    })

    // Simulate burst of requests
    for (let i = 0; i < 80; i++) {
      expect(await limiter.consume('api:user123')).toBe(true)
    }

    // Check remaining
    const status = await limiter.getStatus('api:user123')
    expect(status.remaining).toBe(20)
    expect(status.allowed).toBe(true)

    // Continue until limit
    for (let i = 0; i < 20; i++) {
      expect(await limiter.consume('api:user123')).toBe(true)
    }

    // Should be rate limited now
    expect(await limiter.consume('api:user123')).toBe(false)

    // Wait for window reset
    vi.advanceTimersByTime(60001)

    // Should be allowed again
    expect(await limiter.consume('api:user123')).toBe(true)
  })

  it('should handle multiple users with different rates', async () => {
    const store = new MemoryDistributedStore()

    // Premium users: 1000 requests/minute
    const premiumLimiter = new DistributedRateLimiter({
      store,
      windowMs: 60000,
      max: 1000,
      keyPrefix: 'premium:',
    })

    // Free users: 100 requests/minute
    const freeLimiter = new DistributedRateLimiter({
      store,
      windowMs: 60000,
      max: 100,
      keyPrefix: 'free:',
    })

    // Premium user can make many requests
    for (let i = 0; i < 500; i++) {
      await premiumLimiter.consume('user1')
    }
    expect(await premiumLimiter.getRemainingTokens('user1')).toBe(500)

    // Free user is limited
    for (let i = 0; i < 100; i++) {
      await freeLimiter.consume('user2')
    }
    expect(await freeLimiter.consume('user2')).toBe(false)
  })

  it('should handle concurrent access simulation', async () => {
    const store = new MemoryDistributedStore()
    const limiter = new DistributedRateLimiter({
      store,
      windowMs: 60000,
      max: 50,
    })

    // Simulate concurrent requests
    const requests = Array.from({ length: 60 }, (_, i) =>
      limiter.consume('concurrent-user')
    )

    const results = await Promise.all(requests)

    // First 50 should succeed, last 10 should fail
    const successes = results.filter((r) => r === true).length
    const failures = results.filter((r) => r === false).length

    expect(successes).toBe(50)
    expect(failures).toBe(10)
  })

  it('should handle sliding window behavior correctly', async () => {
    const store = new MemoryDistributedStore()
    const limiter = new DistributedRateLimiter({
      store,
      windowMs: 10000, // 10 second windows
      max: 5,
    })

    // Start at beginning of a window
    vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'))

    // Use all tokens
    for (let i = 0; i < 5; i++) {
      await limiter.consume('user1')
    }

    // At 5 seconds, still limited
    vi.advanceTimersByTime(5000)
    expect(await limiter.consume('user1')).toBe(false)

    // At 10 seconds, new window starts
    vi.advanceTimersByTime(5001)
    expect(await limiter.consume('user1')).toBe(true)
  })
})
