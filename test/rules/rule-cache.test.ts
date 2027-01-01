/**
 * Tests for Firebase Security Rules Cache
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { RuleCache, createRuleCache, type CacheKey } from '../../src/rules/rule-cache.js'

describe('RuleCache', () => {
  let cache: RuleCache

  beforeEach(() => {
    cache = new RuleCache()
  })

  describe('constructor', () => {
    it('should create cache with default TTL of 60000ms', () => {
      const cache = new RuleCache()
      expect(cache.getDefaultTTL()).toBe(60000)
    })

    it('should create cache with custom TTL', () => {
      const cache = new RuleCache(30000)
      expect(cache.getDefaultTTL()).toBe(30000)
    })
  })

  describe('get/set', () => {
    it('should store and retrieve cached values', () => {
      const key: CacheKey = { operation: 'read', path: '/users/123', authUid: 'user1' }
      cache.set(key, true)

      const entry = cache.get(key)
      expect(entry).toBeDefined()
      expect(entry?.result).toBe(true)
    })

    it('should return undefined for non-existent keys', () => {
      const key: CacheKey = { operation: 'read', path: '/users/123' }
      const entry = cache.get(key)
      expect(entry).toBeUndefined()
    })

    it('should handle anonymous users (no authUid)', () => {
      const key: CacheKey = { operation: 'read', path: '/public/doc' }
      cache.set(key, true)

      const entry = cache.get(key)
      expect(entry).toBeDefined()
      expect(entry?.result).toBe(true)
    })

    it('should differentiate between different users', () => {
      const key1: CacheKey = { operation: 'read', path: '/users/123', authUid: 'user1' }
      const key2: CacheKey = { operation: 'read', path: '/users/123', authUid: 'user2' }

      cache.set(key1, true)
      cache.set(key2, false)

      expect(cache.get(key1)?.result).toBe(true)
      expect(cache.get(key2)?.result).toBe(false)
    })

    it('should differentiate between different operations', () => {
      const readKey: CacheKey = { operation: 'read', path: '/users/123', authUid: 'user1' }
      const writeKey: CacheKey = { operation: 'write', path: '/users/123', authUid: 'user1' }

      cache.set(readKey, true)
      cache.set(writeKey, false)

      expect(cache.get(readKey)?.result).toBe(true)
      expect(cache.get(writeKey)?.result).toBe(false)
    })

    it('should differentiate between different paths', () => {
      const key1: CacheKey = { operation: 'read', path: '/users/123', authUid: 'user1' }
      const key2: CacheKey = { operation: 'read', path: '/users/456', authUid: 'user1' }

      cache.set(key1, true)
      cache.set(key2, false)

      expect(cache.get(key1)?.result).toBe(true)
      expect(cache.get(key2)?.result).toBe(false)
    })
  })

  describe('TTL expiration', () => {
    it('should return undefined for expired entries', () => {
      vi.useFakeTimers()

      const cache = new RuleCache(1000) // 1 second TTL
      const key: CacheKey = { operation: 'read', path: '/users/123' }

      cache.set(key, true)
      expect(cache.get(key)).toBeDefined()

      // Advance time past TTL
      vi.advanceTimersByTime(1001)

      expect(cache.get(key)).toBeUndefined()

      vi.useRealTimers()
    })

    it('should respect custom TTL per entry', () => {
      vi.useFakeTimers()

      const cache = new RuleCache(10000) // 10 second default TTL
      const key: CacheKey = { operation: 'read', path: '/users/123' }

      cache.set(key, true, 500) // 500ms TTL

      expect(cache.get(key)).toBeDefined()

      vi.advanceTimersByTime(501)

      expect(cache.get(key)).toBeUndefined()

      vi.useRealTimers()
    })
  })

  describe('invalidate', () => {
    beforeEach(() => {
      // Set up some test entries
      cache.set({ operation: 'read', path: '/users/123', authUid: 'user1' }, true)
      cache.set({ operation: 'read', path: '/users/456', authUid: 'user1' }, true)
      cache.set({ operation: 'read', path: '/users/123/posts/1', authUid: 'user1' }, true)
      cache.set({ operation: 'write', path: '/users/123', authUid: 'user1' }, false)
    })

    it('should do nothing when pattern is undefined', () => {
      const statsBefore = cache.stats()
      cache.invalidate(undefined)
      const statsAfter = cache.stats()
      expect(statsAfter.size).toBe(statsBefore.size)
    })

    it('should invalidate exact path matches', () => {
      cache.invalidate('/users/123')

      // Both read and write for /users/123 should be invalidated
      expect(cache.get({ operation: 'read', path: '/users/123', authUid: 'user1' })).toBeUndefined()
      expect(cache.get({ operation: 'write', path: '/users/123', authUid: 'user1' })).toBeUndefined()

      // Other paths should remain
      expect(cache.get({ operation: 'read', path: '/users/456', authUid: 'user1' })).toBeDefined()
    })

    it('should invalidate with single wildcard pattern', () => {
      cache.invalidate('/users/*')

      // Direct children should be invalidated
      expect(cache.get({ operation: 'read', path: '/users/123', authUid: 'user1' })).toBeUndefined()
      expect(cache.get({ operation: 'read', path: '/users/456', authUid: 'user1' })).toBeUndefined()

      // Nested paths should remain
      expect(cache.get({ operation: 'read', path: '/users/123/posts/1', authUid: 'user1' })).toBeDefined()
    })

    it('should invalidate with deep wildcard pattern', () => {
      cache.invalidate('/users/**')

      // All paths under /users should be invalidated
      expect(cache.get({ operation: 'read', path: '/users/123', authUid: 'user1' })).toBeUndefined()
      expect(cache.get({ operation: 'read', path: '/users/456', authUid: 'user1' })).toBeUndefined()
      expect(cache.get({ operation: 'read', path: '/users/123/posts/1', authUid: 'user1' })).toBeUndefined()
    })
  })

  describe('clear', () => {
    it('should remove all entries', () => {
      cache.set({ operation: 'read', path: '/users/123' }, true)
      cache.set({ operation: 'read', path: '/users/456' }, true)

      expect(cache.stats().size).toBe(2)

      cache.clear()

      expect(cache.stats().size).toBe(0)
    })

    it('should not reset statistics', () => {
      cache.set({ operation: 'read', path: '/users/123' }, true)
      cache.get({ operation: 'read', path: '/users/123' }) // hit
      cache.get({ operation: 'read', path: '/users/456' }) // miss

      cache.clear()

      const stats = cache.stats()
      expect(stats.hits).toBe(1)
      expect(stats.misses).toBe(1)
    })
  })

  describe('stats', () => {
    it('should track hits and misses', () => {
      const key: CacheKey = { operation: 'read', path: '/users/123' }
      cache.set(key, true)

      cache.get(key) // hit
      cache.get(key) // hit
      cache.get({ operation: 'read', path: '/users/456' }) // miss

      const stats = cache.stats()
      expect(stats.hits).toBe(2)
      expect(stats.misses).toBe(1)
      expect(stats.size).toBe(1)
    })

    it('should count expired entries as misses', () => {
      vi.useFakeTimers()

      const cache = new RuleCache(1000)
      const key: CacheKey = { operation: 'read', path: '/users/123' }

      cache.set(key, true)
      cache.get(key) // hit

      vi.advanceTimersByTime(1001)

      cache.get(key) // miss (expired)

      const stats = cache.stats()
      expect(stats.hits).toBe(1)
      expect(stats.misses).toBe(1)

      vi.useRealTimers()
    })
  })

  describe('resetStats', () => {
    it('should reset hit and miss counters', () => {
      const key: CacheKey = { operation: 'read', path: '/users/123' }
      cache.set(key, true)
      cache.get(key)
      cache.get({ operation: 'read', path: '/nonexistent' })

      cache.resetStats()

      const stats = cache.stats()
      expect(stats.hits).toBe(0)
      expect(stats.misses).toBe(0)
    })
  })

  describe('cleanup', () => {
    it('should remove expired entries', () => {
      vi.useFakeTimers()

      const cache = new RuleCache(1000)
      cache.set({ operation: 'read', path: '/users/123' }, true)
      cache.set({ operation: 'read', path: '/users/456' }, true, 5000) // longer TTL

      vi.advanceTimersByTime(1001)

      cache.cleanup()

      expect(cache.stats().size).toBe(1)
      expect(cache.get({ operation: 'read', path: '/users/456' })).toBeDefined()

      vi.useRealTimers()
    })
  })

  describe('setDefaultTTL', () => {
    it('should update the default TTL for new entries', () => {
      cache.setDefaultTTL(30000)
      expect(cache.getDefaultTTL()).toBe(30000)
    })
  })

  describe('createRuleCache factory', () => {
    it('should create a cache with default TTL', () => {
      const cache = createRuleCache()
      expect(cache.getDefaultTTL()).toBe(60000)
    })

    it('should create a cache with custom TTL', () => {
      const cache = createRuleCache(5000)
      expect(cache.getDefaultTTL()).toBe(5000)
    })
  })
})
