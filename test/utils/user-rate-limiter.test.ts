import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  UserRateLimiter,
  createUserRateLimiter,
  type UserRateLimiterConfig,
} from '../../src/utils/user-rate-limiter.js'

describe('UserRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('constructor', () => {
    it('should create a user rate limiter with valid config', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
      })
      expect(limiter.stats().users).toBe(0)
      limiter.stopAutoCleanup()
    })

    it('should throw error for non-positive capacity', () => {
      expect(() => new UserRateLimiter({ defaultCapacity: 0, defaultRefillRate: 5 })).toThrow(
        'Default capacity must be positive'
      )
      expect(() => new UserRateLimiter({ defaultCapacity: -1, defaultRefillRate: 5 })).toThrow(
        'Default capacity must be positive'
      )
    })

    it('should throw error for negative refill rate', () => {
      expect(() => new UserRateLimiter({ defaultCapacity: 10, defaultRefillRate: -1 })).toThrow(
        'Default refill rate cannot be negative'
      )
    })

    it('should apply default config values', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
      })
      const config = limiter.getConfig()
      expect(config.cleanupInterval).toBe(60000)
      expect(config.maxUsers).toBe(10000)
      expect(config.inactiveTimeout).toBe(300000)
      limiter.stopAutoCleanup()
    })

    it('should accept custom config values', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 20,
        defaultRefillRate: 10,
        cleanupInterval: 30000,
        maxUsers: 5000,
        inactiveTimeout: 120000,
      })
      const config = limiter.getConfig()
      expect(config.defaultCapacity).toBe(20)
      expect(config.defaultRefillRate).toBe(10)
      expect(config.cleanupInterval).toBe(30000)
      expect(config.maxUsers).toBe(5000)
      expect(config.inactiveTimeout).toBe(120000)
      limiter.stopAutoCleanup()
    })
  })

  describe('getBucket', () => {
    it('should create a bucket for new users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0, // Disable auto cleanup for testing
      })

      const bucket = limiter.getBucket('user1')
      expect(bucket).toBeDefined()
      expect(bucket.getTokens()).toBe(10)
      expect(limiter.stats().users).toBe(1)
    })

    it('should return existing bucket for same user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const bucket1 = limiter.getBucket('user1')
      bucket1.consume(5) // Consume some tokens

      const bucket2 = limiter.getBucket('user1')
      expect(bucket2.getTokens()).toBe(5) // Same bucket, tokens consumed
      expect(limiter.stats().users).toBe(1)
    })

    it('should create separate buckets for different users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const bucket1 = limiter.getBucket('user1')
      bucket1.consume(5)

      const bucket2 = limiter.getBucket('user2')
      expect(bucket2.getTokens()).toBe(10) // Separate bucket, full tokens

      expect(limiter.stats().users).toBe(2)
    })
  })

  describe('consume', () => {
    it('should consume tokens for a user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.consume('user1')).toBe(true)
      expect(limiter.getBucket('user1').getTokens()).toBe(9)
    })

    it('should consume multiple tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.consume('user1', 5)).toBe(true)
      expect(limiter.getBucket('user1').getTokens()).toBe(5)
    })

    it('should fail when user has insufficient tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 5,
        defaultRefillRate: 1,
        cleanupInterval: 0,
      })

      // Exhaust tokens
      for (let i = 0; i < 5; i++) {
        expect(limiter.consume('user1')).toBe(true)
      }

      expect(limiter.consume('user1')).toBe(false)
    })

    it('should track different users independently', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 5,
        defaultRefillRate: 1,
        cleanupInterval: 0,
      })

      // Exhaust user1's tokens
      for (let i = 0; i < 5; i++) {
        limiter.consume('user1')
      }

      // user2 should still have full tokens
      expect(limiter.consume('user2')).toBe(true)
      expect(limiter.getBucket('user2').getTokens()).toBe(4)
    })
  })

  describe('check', () => {
    it('should check token availability without consuming', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.check('user1')).toBe(true)
      expect(limiter.getBucket('user1').getTokens()).toBe(10) // Unchanged
    })

    it('should return false when insufficient tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 5,
        defaultRefillRate: 1,
        cleanupInterval: 0,
      })

      // Exhaust tokens
      for (let i = 0; i < 5; i++) {
        limiter.consume('user1')
      }

      expect(limiter.check('user1')).toBe(false)
    })

    it('should check multiple tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.check('user1', 10)).toBe(true)
      expect(limiter.check('user1', 11)).toBe(false)
    })
  })

  describe('reset', () => {
    it('should reset a user bucket to full capacity', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('user1', 8)
      expect(limiter.getBucket('user1').getTokens()).toBe(2)

      limiter.reset('user1')
      expect(limiter.getBucket('user1').getTokens()).toBe(10)
    })

    it('should not create a bucket for non-existent user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.reset('nonexistent')
      expect(limiter.has('nonexistent')).toBe(false)
    })
  })

  describe('remove', () => {
    it('should remove a user bucket', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('user1')
      expect(limiter.has('user1')).toBe(true)

      const removed = limiter.remove('user1')
      expect(removed).toBe(true)
      expect(limiter.has('user1')).toBe(false)
    })

    it('should return false for non-existent user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const removed = limiter.remove('nonexistent')
      expect(removed).toBe(false)
    })
  })

  describe('cleanup', () => {
    it('should remove inactive users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 60000, // 1 minute
      })

      limiter.consume('user1')
      limiter.consume('user2')
      expect(limiter.stats().users).toBe(2)

      // Advance time past inactive timeout
      vi.advanceTimersByTime(61000)

      const removed = limiter.cleanup()
      expect(removed).toBe(2)
      expect(limiter.stats().users).toBe(0)
    })

    it('should not remove active users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 60000,
      })

      limiter.consume('user1')
      expect(limiter.stats().users).toBe(1)

      // Advance time but not past timeout
      vi.advanceTimersByTime(30000)

      // Access user again (updates lastActivity)
      limiter.consume('user1')

      // Advance more time
      vi.advanceTimersByTime(40000)

      const removed = limiter.cleanup()
      expect(removed).toBe(0)
      expect(limiter.stats().users).toBe(1)
    })

    it('should selectively remove only inactive users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 60000,
      })

      limiter.consume('user1')
      limiter.consume('user2')

      // Advance time halfway
      vi.advanceTimersByTime(50000)

      // Only user2 is active now
      limiter.consume('user2')

      // Advance past timeout for user1
      vi.advanceTimersByTime(15000)

      const removed = limiter.cleanup()
      expect(removed).toBe(1)
      expect(limiter.has('user1')).toBe(false)
      expect(limiter.has('user2')).toBe(true)
    })
  })

  describe('stats', () => {
    it('should return user count and total tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('user1', 3) // 7 tokens left
      limiter.consume('user2', 5) // 5 tokens left

      const stats = limiter.stats()
      expect(stats.users).toBe(2)
      expect(stats.totalTokens).toBe(12) // 7 + 5
    })

    it('should return zero for empty limiter', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const stats = limiter.stats()
      expect(stats.users).toBe(0)
      expect(stats.totalTokens).toBe(0)
    })
  })

  describe('has', () => {
    it('should return true for existing user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('user1')
      expect(limiter.has('user1')).toBe(true)
    })

    it('should return false for non-existent user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.has('nonexistent')).toBe(false)
    })

    it('should not create bucket when checking', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.has('user1')
      expect(limiter.stats().users).toBe(0)
    })
  })

  describe('clear', () => {
    it('should remove all user buckets', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('user1')
      limiter.consume('user2')
      limiter.consume('user3')
      expect(limiter.stats().users).toBe(3)

      limiter.clear()
      expect(limiter.stats().users).toBe(0)
    })
  })

  describe('maxUsers limit', () => {
    it('should evict oldest user when limit reached', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        maxUsers: 3,
        inactiveTimeout: 300000, // Won't trigger normal cleanup
      })

      limiter.consume('user1')
      vi.advanceTimersByTime(100) // Small time diff to establish order
      limiter.consume('user2')
      vi.advanceTimersByTime(100)
      limiter.consume('user3')
      expect(limiter.stats().users).toBe(3)

      // Adding a 4th user should evict user1 (oldest)
      vi.advanceTimersByTime(100)
      limiter.consume('user4')

      expect(limiter.stats().users).toBe(3)
      expect(limiter.has('user1')).toBe(false) // Evicted
      expect(limiter.has('user2')).toBe(true)
      expect(limiter.has('user3')).toBe(true)
      expect(limiter.has('user4')).toBe(true)
    })

    it('should cleanup before evicting if possible', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        maxUsers: 3,
        inactiveTimeout: 1000,
      })

      limiter.consume('user1')
      limiter.consume('user2')
      limiter.consume('user3')

      // Make user1 inactive
      vi.advanceTimersByTime(2000)

      // Access user2 and user3 to keep them active
      limiter.consume('user2')
      limiter.consume('user3')

      // Add new user - should cleanup user1 first (inactive), not evict
      limiter.consume('user4')

      expect(limiter.has('user1')).toBe(false) // Cleaned up as inactive
      expect(limiter.has('user2')).toBe(true)
      expect(limiter.has('user3')).toBe(true)
      expect(limiter.has('user4')).toBe(true)
    })
  })

  describe('auto cleanup', () => {
    it('should automatically cleanup inactive users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 1000,
        inactiveTimeout: 500,
      })

      limiter.consume('user1')
      expect(limiter.stats().users).toBe(1)

      // Advance past inactive timeout and cleanup interval
      vi.advanceTimersByTime(1500)

      expect(limiter.stats().users).toBe(0)
      limiter.stopAutoCleanup()
    })

    it('should stop and restart auto cleanup', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 1000,
        inactiveTimeout: 500,
      })

      limiter.consume('user1')
      limiter.stopAutoCleanup()

      // Advance past timeout - should NOT cleanup because timer is stopped
      vi.advanceTimersByTime(2000)
      expect(limiter.stats().users).toBe(1)

      // Restart and advance again
      limiter.startAutoCleanup()
      vi.advanceTimersByTime(1500)
      expect(limiter.stats().users).toBe(0)

      limiter.stopAutoCleanup()
    })

    it('should not start auto cleanup when interval is 0', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 500,
      })

      limiter.consume('user1')

      // Advance time - should NOT cleanup
      vi.advanceTimersByTime(10000)
      expect(limiter.stats().users).toBe(1)
    })
  })

  describe('token refill over time', () => {
    it('should refill tokens for users over time', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 10, // 10 tokens per second
        cleanupInterval: 0,
      })

      // Exhaust all tokens
      for (let i = 0; i < 10; i++) {
        limiter.consume('user1')
      }
      expect(limiter.check('user1')).toBe(false)

      // Wait 500ms - should get 5 tokens back
      vi.advanceTimersByTime(500)
      expect(limiter.check('user1', 5)).toBe(true)
      expect(limiter.check('user1', 6)).toBe(false)
    })
  })

  describe('createUserRateLimiter factory', () => {
    it('should create a UserRateLimiter instance', () => {
      const limiter = createUserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter).toBeInstanceOf(UserRateLimiter)
      expect(limiter.stats().users).toBe(0)
    })

    it('should pass configuration to UserRateLimiter', () => {
      const limiter = createUserRateLimiter({
        defaultCapacity: 20,
        defaultRefillRate: 10,
        cleanupInterval: 5000,
        maxUsers: 100,
        inactiveTimeout: 30000,
      })

      const config = limiter.getConfig()
      expect(config.defaultCapacity).toBe(20)
      expect(config.defaultRefillRate).toBe(10)
      expect(config.cleanupInterval).toBe(5000)
      expect(config.maxUsers).toBe(100)
      expect(config.inactiveTimeout).toBe(30000)
      limiter.stopAutoCleanup()
    })
  })

  describe('integration scenarios', () => {
    it('should handle real-world rate limiting scenario', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 100, // Burst limit
        defaultRefillRate: 10, // 10 requests per second
        cleanupInterval: 0,
      })

      // User makes burst of 50 requests
      for (let i = 0; i < 50; i++) {
        expect(limiter.consume('user1')).toBe(true)
      }
      expect(limiter.getBucket('user1').getTokens()).toBe(50)

      // Another burst of 50
      for (let i = 0; i < 50; i++) {
        expect(limiter.consume('user1')).toBe(true)
      }
      expect(limiter.consume('user1')).toBe(false) // Rate limited

      // Wait 1 second for 10 more tokens
      vi.advanceTimersByTime(1000)
      expect(limiter.check('user1', 10)).toBe(true)

      // Can make 10 more requests
      for (let i = 0; i < 10; i++) {
        expect(limiter.consume('user1')).toBe(true)
      }
      expect(limiter.consume('user1')).toBe(false)
    })

    it('should handle multiple concurrent users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const users = ['alice', 'bob', 'charlie', 'diana', 'eve']

      // Each user makes 8 requests
      for (const user of users) {
        for (let i = 0; i < 8; i++) {
          expect(limiter.consume(user)).toBe(true)
        }
      }

      const stats = limiter.stats()
      expect(stats.users).toBe(5)
      expect(stats.totalTokens).toBe(10) // Each user has 2 tokens left = 5 * 2

      // All users can still make 2 more requests
      for (const user of users) {
        expect(limiter.consume(user)).toBe(true)
        expect(limiter.consume(user)).toBe(true)
        expect(limiter.consume(user)).toBe(false) // Rate limited
      }
    })

    it('should handle user lifecycle', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 60000,
      })

      // User signs in and makes requests
      limiter.consume('user1', 5)
      expect(limiter.getBucket('user1').getTokens()).toBe(5)

      // User is rate limited temporarily
      limiter.consume('user1', 5)
      expect(limiter.consume('user1')).toBe(false)

      // Admin resets user's rate limit
      limiter.reset('user1')
      expect(limiter.consume('user1')).toBe(true)

      // User logs out - remove bucket
      limiter.remove('user1')
      expect(limiter.has('user1')).toBe(false)

      // User logs back in - fresh bucket
      limiter.consume('user1')
      expect(limiter.getBucket('user1').getTokens()).toBe(9)
    })
  })
})
