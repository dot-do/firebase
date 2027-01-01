import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { UserRateLimiter, createUserRateLimiter } from '../../src/utils/user-rate-limiter.js'

/**
 * Per-User Rate Limits Tests
 *
 * Tests focusing specifically on the per-user isolation behavior of the rate limiter.
 * These tests verify that each user gets their own independent rate limit.
 *
 * Issue: firebase-wwgf - RED: Rate limiting - Test per-user rate limits
 */
describe('Per-User Rate Limits', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('each user gets their own rate limit', () => {
    it('should create independent buckets for each user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // Create buckets for multiple users
      const bucketA = limiter.getBucket('userA')
      const bucketB = limiter.getBucket('userB')
      const bucketC = limiter.getBucket('userC')

      // Each bucket should be independent
      expect(bucketA).not.toBe(bucketB)
      expect(bucketB).not.toBe(bucketC)
      expect(bucketA).not.toBe(bucketC)

      // All should start with full capacity
      expect(bucketA.getTokens()).toBe(10)
      expect(bucketB.getTokens()).toBe(10)
      expect(bucketC.getTokens()).toBe(10)
    })

    it('should track users count accurately', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      expect(limiter.stats().users).toBe(0)

      limiter.consume('user1')
      expect(limiter.stats().users).toBe(1)

      limiter.consume('user2')
      expect(limiter.stats().users).toBe(2)

      limiter.consume('user3')
      expect(limiter.stats().users).toBe(3)

      // Accessing existing user should not increase count
      limiter.consume('user1')
      expect(limiter.stats().users).toBe(3)
    })
  })

  describe('user A consuming tokens does not affect user B', () => {
    it('should maintain isolation when one user exhausts their tokens', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 5,
        defaultRefillRate: 1,
        cleanupInterval: 0,
      })

      // User A exhausts all tokens
      for (let i = 0; i < 5; i++) {
        expect(limiter.consume('userA')).toBe(true)
      }
      expect(limiter.consume('userA')).toBe(false) // User A is rate limited

      // User B should still have full capacity
      expect(limiter.getBucket('userB').getTokens()).toBe(5)
      expect(limiter.consume('userB')).toBe(true)
      expect(limiter.getBucket('userB').getTokens()).toBe(4)
    })

    it('should not share token state between users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 100,
        defaultRefillRate: 10,
        cleanupInterval: 0,
      })

      // User A consumes 50 tokens
      limiter.consume('userA', 50)

      // User B consumes 30 tokens
      limiter.consume('userB', 30)

      // User C consumes 10 tokens
      limiter.consume('userC', 10)

      // Each user's remaining tokens should be independent
      expect(limiter.getBucket('userA').getTokens()).toBe(50)
      expect(limiter.getBucket('userB').getTokens()).toBe(70)
      expect(limiter.getBucket('userC').getTokens()).toBe(90)
    })

    it('should allow different usage patterns per user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 20,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // Heavy user - makes many requests
      for (let i = 0; i < 15; i++) {
        limiter.consume('heavyUser')
      }

      // Light user - makes few requests
      limiter.consume('lightUser', 2)

      // Inactive user - never makes requests
      // (don't call consume)

      expect(limiter.getBucket('heavyUser').getTokens()).toBe(5)
      expect(limiter.getBucket('lightUser').getTokens()).toBe(18)
      expect(limiter.has('inactiveUser')).toBe(false)
    })
  })

  describe('different users can have different limits (configurable)', () => {
    it('should apply same default limits to all users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 15,
        defaultRefillRate: 3,
        cleanupInterval: 0,
      })

      const configA = limiter.getBucket('userA').getConfig()
      const configB = limiter.getBucket('userB').getConfig()
      const configC = limiter.getBucket('userC').getConfig()

      expect(configA.capacity).toBe(15)
      expect(configB.capacity).toBe(15)
      expect(configC.capacity).toBe(15)

      expect(configA.refillRate).toBe(3)
      expect(configB.refillRate).toBe(3)
      expect(configC.refillRate).toBe(3)
    })

    it('should create separate limiter instances for different tiers', () => {
      // Premium users get higher limits
      const premiumLimiter = new UserRateLimiter({
        defaultCapacity: 1000,
        defaultRefillRate: 100,
        cleanupInterval: 0,
      })

      // Free users get lower limits
      const freeLimiter = new UserRateLimiter({
        defaultCapacity: 100,
        defaultRefillRate: 10,
        cleanupInterval: 0,
      })

      const premiumBucket = premiumLimiter.getBucket('premiumUser')
      const freeBucket = freeLimiter.getBucket('freeUser')

      expect(premiumBucket.getTokens()).toBe(1000)
      expect(freeBucket.getTokens()).toBe(100)

      // Premium user can make more requests
      expect(premiumLimiter.consume('premiumUser', 500)).toBe(true)
      expect(freeLimiter.consume('freeUser', 500)).toBe(false) // Exceeds capacity
    })
  })

  describe('rate limits persist across requests for same user', () => {
    it('should maintain token state across multiple consume calls', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 1,
        cleanupInterval: 0,
      })

      // First request
      limiter.consume('userA', 3)
      expect(limiter.getBucket('userA').getTokens()).toBe(7)

      // Second request (same user)
      limiter.consume('userA', 2)
      expect(limiter.getBucket('userA').getTokens()).toBe(5)

      // Third request (same user)
      limiter.consume('userA', 4)
      expect(limiter.getBucket('userA').getTokens()).toBe(1)

      // Fourth request (same user)
      limiter.consume('userA', 1)
      expect(limiter.getBucket('userA').getTokens()).toBe(0)

      // Fifth request should fail (no tokens left)
      expect(limiter.consume('userA')).toBe(false)
    })

    it('should return the same bucket instance for the same user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      const bucket1 = limiter.getBucket('sameUser')
      bucket1.consume(5)

      const bucket2 = limiter.getBucket('sameUser')
      // Should be the exact same instance
      expect(bucket2.getTokens()).toBe(5) // State preserved

      // Consume from bucket2 affects bucket1
      bucket2.consume(2)
      expect(bucket1.getTokens()).toBe(3)
    })
  })

  describe('rate limits reset independently per user', () => {
    it('should reset only the specified user bucket', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // Both users consume tokens
      limiter.consume('userA', 8)
      limiter.consume('userB', 6)

      expect(limiter.getBucket('userA').getTokens()).toBe(2)
      expect(limiter.getBucket('userB').getTokens()).toBe(4)

      // Reset only user A
      limiter.reset('userA')

      expect(limiter.getBucket('userA').getTokens()).toBe(10) // Reset
      expect(limiter.getBucket('userB').getTokens()).toBe(4)  // Unchanged
    })

    it('should refill tokens independently per user over time', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 10, // 10 tokens per second
        cleanupInterval: 0,
      })

      // Both users exhaust their tokens at different times
      limiter.consume('userA', 10) // Time 0: User A empty
      expect(limiter.getBucket('userA').getTokens()).toBe(0)

      vi.advanceTimersByTime(500) // 500ms later

      limiter.consume('userB', 10) // Time 500ms: User B empty
      expect(limiter.getBucket('userB').getTokens()).toBe(0)

      // User A should have 5 tokens (500ms of refill)
      expect(limiter.getBucket('userA').getTokens()).toBe(5)

      vi.advanceTimersByTime(500) // 1000ms total

      // User A: 10 tokens (full), User B: 5 tokens
      expect(limiter.getBucket('userA').getTokens()).toBe(10)
      expect(limiter.getBucket('userB').getTokens()).toBe(5)
    })

    it('should remove one user without affecting others', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      limiter.consume('userA', 3)
      limiter.consume('userB', 5)
      limiter.consume('userC', 7)

      expect(limiter.stats().users).toBe(3)

      // Remove user B
      limiter.remove('userB')

      expect(limiter.stats().users).toBe(2)
      expect(limiter.has('userA')).toBe(true)
      expect(limiter.has('userB')).toBe(false)
      expect(limiter.has('userC')).toBe(true)

      // User A and C buckets are unaffected
      expect(limiter.getBucket('userA').getTokens()).toBe(7)
      expect(limiter.getBucket('userC').getTokens()).toBe(3)
    })
  })

  describe('cleanup removes inactive users', () => {
    it('should remove users who have been inactive past timeout', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0, // Manual cleanup for testing
        inactiveTimeout: 60000, // 1 minute
      })

      limiter.consume('activeUser')
      limiter.consume('inactiveUser')

      expect(limiter.stats().users).toBe(2)

      // Advance time past timeout
      vi.advanceTimersByTime(70000)

      // Only inactive user should be removed
      const removed = limiter.cleanup()
      expect(removed).toBe(2) // Both are inactive now
      expect(limiter.stats().users).toBe(0)
    })

    it('should keep users who remain active', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 60000,
      })

      limiter.consume('user1')
      limiter.consume('user2')
      limiter.consume('user3')

      // Advance halfway
      vi.advanceTimersByTime(30000)

      // Only user2 stays active
      limiter.consume('user2')

      // Advance past timeout
      vi.advanceTimersByTime(40000)

      const removed = limiter.cleanup()

      expect(removed).toBe(2) // user1 and user3 removed
      expect(limiter.has('user1')).toBe(false)
      expect(limiter.has('user2')).toBe(true)
      expect(limiter.has('user3')).toBe(false)
    })

    it('should automatically cleanup via interval', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 1000, // 1 second
        inactiveTimeout: 500,
      })

      limiter.consume('user1')
      expect(limiter.stats().users).toBe(1)

      // Advance past both timeout and cleanup interval
      vi.advanceTimersByTime(1500)

      // Auto cleanup should have run
      expect(limiter.stats().users).toBe(0)

      limiter.stopAutoCleanup()
    })

    it('should update last activity on each access', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
        inactiveTimeout: 1000,
      })

      limiter.consume('user1')

      // Keep user active by accessing periodically
      for (let i = 0; i < 5; i++) {
        vi.advanceTimersByTime(500) // Half the timeout
        limiter.consume('user1') // Reset activity timer
      }

      // Total time elapsed: 2500ms, but user should still be active
      const removed = limiter.cleanup()
      expect(removed).toBe(0)
      expect(limiter.has('user1')).toBe(true)
    })
  })

  describe('new users get fresh buckets', () => {
    it('should give new users full token capacity', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 50,
        defaultRefillRate: 10,
        cleanupInterval: 0,
      })

      // Existing user with depleted tokens
      limiter.consume('existingUser', 50)
      expect(limiter.getBucket('existingUser').getTokens()).toBe(0)

      // New user should get fresh bucket
      const newUserBucket = limiter.getBucket('newUser')
      expect(newUserBucket.getTokens()).toBe(50)
    })

    it('should give fresh bucket after user is removed', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // User consumes tokens
      limiter.consume('user1', 8)
      expect(limiter.getBucket('user1').getTokens()).toBe(2)

      // Remove user
      limiter.remove('user1')

      // User returns - should get fresh bucket
      const freshBucket = limiter.getBucket('user1')
      expect(freshBucket.getTokens()).toBe(10)
    })

    it('should give fresh bucket after cleanup removes user', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 0, // No refill for this test
        cleanupInterval: 0,
        inactiveTimeout: 1000,
      })

      // User depletes tokens
      limiter.consume('user1', 10)
      expect(limiter.getBucket('user1').getTokens()).toBe(0)

      // User goes inactive
      vi.advanceTimersByTime(2000)
      limiter.cleanup()

      // User returns - fresh bucket
      expect(limiter.getBucket('user1').getTokens()).toBe(10)
    })
  })

  describe('rate limit state survives between consume calls', () => {
    it('should maintain exact token count across calls', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 100,
        defaultRefillRate: 0, // No refill for exact counting
        cleanupInterval: 0,
      })

      // Simulate realistic usage pattern
      const userId = 'persistentUser'

      // Morning burst
      limiter.consume(userId, 20)
      expect(limiter.getBucket(userId).getTokens()).toBe(80)

      // Afternoon usage
      limiter.consume(userId, 15)
      expect(limiter.getBucket(userId).getTokens()).toBe(65)

      // Check availability
      expect(limiter.check(userId, 60)).toBe(true)
      expect(limiter.check(userId, 70)).toBe(false)

      // Evening burst
      limiter.consume(userId, 60)
      expect(limiter.getBucket(userId).getTokens()).toBe(5)

      // Late night - only 5 left
      expect(limiter.consume(userId, 5)).toBe(true)
      expect(limiter.consume(userId, 1)).toBe(false)
      expect(limiter.getBucket(userId).getTokens()).toBe(0)
    })

    it('should maintain state through check operations', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 0,
        cleanupInterval: 0,
      })

      limiter.consume('user1', 5)

      // Multiple checks should not affect state
      limiter.check('user1', 3)
      limiter.check('user1', 5)
      limiter.check('user1', 1)

      expect(limiter.getBucket('user1').getTokens()).toBe(5) // Unchanged
    })

    it('should persist state when accessed via different methods', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // Access via consume
      limiter.consume('user1', 3)
      expect(limiter.getBucket('user1').getTokens()).toBe(7)

      // Access via check
      expect(limiter.check('user1', 7)).toBe(true)

      // Access via getBucket
      const bucket = limiter.getBucket('user1')
      bucket.consume(2)

      // State should be consistent
      expect(limiter.getBucket('user1').getTokens()).toBe(5)
      expect(limiter.check('user1', 5)).toBe(true)
      expect(limiter.check('user1', 6)).toBe(false)
    })
  })

  describe('per-user isolation stress tests', () => {
    it('should handle many concurrent users independently', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 100,
        defaultRefillRate: 10,
        cleanupInterval: 0,
        maxUsers: 1000,
      })

      const userCount = 100
      const consumePattern = [10, 20, 30, 40, 50]

      // Create many users with different consumption patterns
      for (let i = 0; i < userCount; i++) {
        const userId = `user${i}`
        const consumption = consumePattern[i % consumePattern.length]
        limiter.consume(userId, consumption)
      }

      expect(limiter.stats().users).toBe(userCount)

      // Verify each user has correct remaining tokens
      for (let i = 0; i < userCount; i++) {
        const userId = `user${i}`
        const consumption = consumePattern[i % consumePattern.length]
        const expectedTokens = 100 - consumption
        expect(limiter.getBucket(userId).getTokens()).toBe(expectedTokens)
      }
    })

    it('should not leak state between users with similar IDs', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 10,
        defaultRefillRate: 5,
        cleanupInterval: 0,
      })

      // Users with similar IDs
      limiter.consume('user', 1)
      limiter.consume('user1', 2)
      limiter.consume('user10', 3)
      limiter.consume('user100', 4)
      limiter.consume('user-special', 5)
      limiter.consume('USER', 6)

      expect(limiter.getBucket('user').getTokens()).toBe(9)
      expect(limiter.getBucket('user1').getTokens()).toBe(8)
      expect(limiter.getBucket('user10').getTokens()).toBe(7)
      expect(limiter.getBucket('user100').getTokens()).toBe(6)
      expect(limiter.getBucket('user-special').getTokens()).toBe(5)
      expect(limiter.getBucket('USER').getTokens()).toBe(4)
    })

    it('should handle rapid alternating access between users', () => {
      const limiter = new UserRateLimiter({
        defaultCapacity: 100,
        defaultRefillRate: 0,
        cleanupInterval: 0,
      })

      // Rapidly alternate between users
      for (let i = 0; i < 50; i++) {
        limiter.consume('userA', 1)
        limiter.consume('userB', 1)
      }

      // Both users should have consumed exactly 50 tokens
      expect(limiter.getBucket('userA').getTokens()).toBe(50)
      expect(limiter.getBucket('userB').getTokens()).toBe(50)
    })
  })
})
