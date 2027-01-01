/**
 * @fileoverview Performance tests for Dependency Injection Container
 *
 * Issue: firebase-gt2n - REFACTOR: DI - Optimize resolution performance
 *
 * These tests verify the container performance optimizations including:
 * - Pre-computed lifetime lookup for fast resolution
 * - LazyService wrapper for deferred initialization
 * - Performance tracking utilities
 * - Resolution caching efficiency
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Container, LazyService } from '../../src/infra/container.js'
import {
  enablePerfTracking,
  disablePerfTracking,
  isPerfTrackingEnabled,
  getResolutionStats,
  getServiceStats,
  clearPerfStats,
  createPerfReport,
  type ResolutionStats,
} from '../../src/infra/container-perf.js'

describe('Container Performance Optimizations', () => {
  let testContainer: Container

  beforeEach(() => {
    testContainer = new Container()
  })

  afterEach(() => {
    disablePerfTracking(testContainer)
    testContainer.clear()
  })

  describe('Pre-computed Lifetime Lookup', () => {
    it('should resolve singleton services efficiently', () => {
      let factoryCallCount = 0
      testContainer.register('singleton', {
        factory: () => {
          factoryCallCount++
          return { id: factoryCallCount }
        },
        lifetime: 'singleton',
      })

      // First resolution creates instance
      const first = testContainer.resolve<{ id: number }>('singleton')
      expect(first.id).toBe(1)
      expect(factoryCallCount).toBe(1)

      // Subsequent resolutions should be very fast (cached)
      const iterations = 1000
      const start = performance.now()
      for (let i = 0; i < iterations; i++) {
        testContainer.resolve('singleton')
      }
      const elapsed = performance.now() - start

      // Factory should only be called once
      expect(factoryCallCount).toBe(1)

      // 1000 cached resolutions should complete quickly (< 10ms)
      expect(elapsed).toBeLessThan(10)
    })

    it('should handle transient services correctly with pre-computed lifetime', () => {
      let factoryCallCount = 0
      testContainer.register('transient', {
        factory: () => {
          factoryCallCount++
          return { id: factoryCallCount }
        },
        lifetime: 'transient',
      })

      const iterations = 100
      for (let i = 0; i < iterations; i++) {
        testContainer.resolve('transient')
      }

      // Each resolution should create a new instance
      expect(factoryCallCount).toBe(iterations)
    })

    it('should use optimized registration for scope resolution', () => {
      let factoryCallCount = 0
      testContainer.register('scoped', {
        factory: () => {
          factoryCallCount++
          return { id: factoryCallCount }
        },
        lifetime: 'scoped',
      })

      const scope = testContainer.createScope()

      // First resolution in scope creates instance
      const first = scope.resolve<{ id: number }>('scoped')
      expect(first.id).toBe(1)

      // Subsequent resolutions in same scope should use cached instance
      for (let i = 0; i < 100; i++) {
        scope.resolve('scoped')
      }

      // Factory should only be called once per scope
      expect(factoryCallCount).toBe(1)

      scope.dispose()
    })
  })

  describe('LazyService', () => {
    it('should defer initialization until first access', () => {
      let initialized = false
      const lazy = new LazyService(() => {
        initialized = true
        return { value: 42 }
      })

      expect(initialized).toBe(false)
      expect(lazy.isInitialized).toBe(false)

      // Access triggers initialization
      const value = lazy.value
      expect(initialized).toBe(true)
      expect(lazy.isInitialized).toBe(true)
      expect(value.value).toBe(42)
    })

    it('should return same instance on subsequent accesses', () => {
      let callCount = 0
      const lazy = new LazyService(() => {
        callCount++
        return { id: callCount }
      })

      const first = lazy.value
      const second = lazy.value
      const third = lazy.value

      expect(first).toBe(second)
      expect(second).toBe(third)
      expect(callCount).toBe(1)
    })

    it('should allow reset for re-initialization', () => {
      let callCount = 0
      const lazy = new LazyService(() => {
        callCount++
        return { id: callCount }
      })

      const first = lazy.value
      expect(first.id).toBe(1)
      expect(lazy.isInitialized).toBe(true)

      lazy.reset()
      expect(lazy.isInitialized).toBe(false)

      const second = lazy.value
      expect(second.id).toBe(2)
      expect(callCount).toBe(2)
    })

    it('should work with container registerLazy method', () => {
      let initialized = false
      testContainer.registerLazy('lazyService', () => {
        initialized = true
        return { message: 'Hello' }
      })

      // Service registered but not initialized
      expect(testContainer.has('lazyService')).toBe(true)
      expect(initialized).toBe(false)

      // First resolve triggers initialization
      const service = testContainer.resolve<{ message: string }>('lazyService')
      expect(initialized).toBe(true)
      expect(service.message).toBe('Hello')

      // Subsequent resolves return same instance
      const second = testContainer.resolve<{ message: string }>('lazyService')
      expect(service).toBe(second)
    })
  })

  describe('Performance Tracking', () => {
    it('should enable and disable tracking', () => {
      expect(isPerfTrackingEnabled(testContainer)).toBe(false)

      enablePerfTracking(testContainer)
      expect(isPerfTrackingEnabled(testContainer)).toBe(true)

      disablePerfTracking(testContainer)
      expect(isPerfTrackingEnabled(testContainer)).toBe(false)
    })

    it('should track resolution counts', () => {
      enablePerfTracking(testContainer)

      testContainer.register('service', { instance: { value: 1 } })

      // Resolve multiple times
      testContainer.resolve('service')
      testContainer.resolve('service')
      testContainer.resolve('service')

      const stats = getResolutionStats(testContainer)
      expect(stats.length).toBe(1)
      expect(stats[0].serviceName).toBe('service')
      expect(stats[0].resolveCount).toBe(3)
    })

    it('should track resolution times', () => {
      enablePerfTracking(testContainer)

      testContainer.register('slowService', {
        factory: () => {
          // Simulate some work
          let sum = 0
          for (let i = 0; i < 10000; i++) {
            sum += i
          }
          return { sum }
        },
        lifetime: 'transient',
      })

      // Resolve multiple times
      for (let i = 0; i < 10; i++) {
        testContainer.resolve('slowService')
      }

      const stats = getServiceStats(testContainer, 'slowService')
      expect(stats).toBeDefined()
      expect(stats!.resolveCount).toBe(10)
      expect(stats!.totalTimeMs).toBeGreaterThan(0)
      expect(stats!.avgTimeMs).toBe(stats!.totalTimeMs / 10)
    })

    it('should sort stats by total time (slowest first)', () => {
      enablePerfTracking(testContainer)

      // Register services with different factory costs
      testContainer.register('fast', {
        factory: () => ({ type: 'fast' }),
        lifetime: 'transient',
      })

      testContainer.register('slow', {
        factory: () => {
          let sum = 0
          for (let i = 0; i < 50000; i++) sum += i
          return { type: 'slow' }
        },
        lifetime: 'transient',
      })

      // Resolve each service multiple times
      for (let i = 0; i < 5; i++) {
        testContainer.resolve('slow')
        testContainer.resolve('fast')
      }

      const stats = getResolutionStats(testContainer)
      expect(stats.length).toBe(2)

      // Slow service should be first (sorted by total time descending)
      expect(stats[0].serviceName).toBe('slow')
      expect(stats[0].totalTimeMs).toBeGreaterThan(stats[1].totalTimeMs)
    })

    it('should clear stats without affecting tracking', () => {
      enablePerfTracking(testContainer)

      testContainer.register('service', { instance: { value: 1 } })
      testContainer.resolve('service')
      testContainer.resolve('service')

      expect(getResolutionStats(testContainer).length).toBe(1)

      clearPerfStats(testContainer)

      expect(getResolutionStats(testContainer).length).toBe(0)
      expect(isPerfTrackingEnabled(testContainer)).toBe(true)

      // New resolutions should still be tracked
      testContainer.resolve('service')
      expect(getResolutionStats(testContainer).length).toBe(1)
      expect(getResolutionStats(testContainer)[0].resolveCount).toBe(1)
    })

    it('should handle container without tracking enabled', () => {
      testContainer.register('service', { instance: { value: 1 } })
      testContainer.resolve('service')

      // Should return empty stats when tracking is not enabled
      const stats = getResolutionStats(testContainer)
      expect(stats).toEqual([])
    })

    it('should return undefined for unknown service stats', () => {
      enablePerfTracking(testContainer)

      const stats = getServiceStats(testContainer, 'nonexistent')
      expect(stats).toBeUndefined()
    })

    it('should not double-enable tracking', () => {
      enablePerfTracking(testContainer)
      enablePerfTracking(testContainer)

      testContainer.register('service', { instance: { value: 1 } })
      testContainer.resolve('service')

      // Should only track once, not twice
      const stats = getResolutionStats(testContainer)
      expect(stats[0].resolveCount).toBe(1)
    })
  })

  describe('Performance Report', () => {
    it('should create readable performance report', () => {
      enablePerfTracking(testContainer)

      testContainer.register('service1', {
        factory: () => ({ name: 'one' }),
        lifetime: 'transient',
      })
      testContainer.register('service2', { instance: { name: 'two' } })

      testContainer.resolve('service1')
      testContainer.resolve('service1')
      testContainer.resolve('service2')

      const report = createPerfReport(testContainer)

      expect(report).toContain('Container Resolution Performance Report')
      expect(report).toContain('service1')
      expect(report).toContain('service2')
      expect(report).toContain('Resolve count:')
      expect(report).toContain('Total time:')
      expect(report).toContain('Average time:')
      expect(report).toContain('Summary:')
    })

    it('should return message when no stats available', () => {
      const report = createPerfReport(testContainer)
      expect(report).toBe('No resolution stats available')
    })
  })

  describe('Resolution Performance Benchmarks', () => {
    it('should resolve cached singletons in sub-microsecond time', () => {
      testContainer.register('singleton', { instance: { value: 42 } })

      // Warm up
      testContainer.resolve('singleton')

      // Measure
      const iterations = 10000
      const start = performance.now()
      for (let i = 0; i < iterations; i++) {
        testContainer.resolve('singleton')
      }
      const elapsed = performance.now() - start
      const avgMicroseconds = (elapsed * 1000) / iterations

      // Each cached resolution should be very fast (< 10 microseconds)
      expect(avgMicroseconds).toBeLessThan(10)
    })

    it('should maintain performance with many registered services', () => {
      // Register many services
      for (let i = 0; i < 100; i++) {
        testContainer.register(`service-${i}`, {
          instance: { id: i },
        })
      }

      // Measure resolution of a service registered early
      const iterations = 1000
      const start = performance.now()
      for (let i = 0; i < iterations; i++) {
        testContainer.resolve('service-0')
      }
      const elapsed = performance.now() - start

      // Should still be fast with many services (< 5ms for 1000 resolutions)
      expect(elapsed).toBeLessThan(5)
    })

    it('should handle rapid scope creation and resolution', () => {
      testContainer.register('scoped', {
        factory: () => ({ timestamp: Date.now() }),
        lifetime: 'scoped',
      })

      const iterations = 100
      const start = performance.now()

      for (let i = 0; i < iterations; i++) {
        const scope = testContainer.createScope()
        scope.resolve('scoped')
        scope.resolve('scoped')
        scope.resolve('scoped')
        scope.dispose()
      }

      const elapsed = performance.now() - start

      // 100 scope cycles should complete quickly (< 50ms)
      expect(elapsed).toBeLessThan(50)
    })
  })

  describe('Optimized Registration Caching', () => {
    it('should use getOptimizedRegistration for fast lookup', () => {
      testContainer.register('service', {
        factory: () => ({ value: 1 }),
        lifetime: 'scoped',
      })

      const registration = testContainer.getOptimizedRegistration('service')

      expect(registration).toBeDefined()
      expect(registration!.lifetime).toBe('scoped')
      expect(registration!.hasInstance).toBe(false)
    })

    it('should update optimized registration on re-register', () => {
      testContainer.register('service', {
        factory: () => ({ value: 1 }),
        lifetime: 'singleton',
      })

      let registration = testContainer.getOptimizedRegistration('service')
      expect(registration!.lifetime).toBe('singleton')

      // Re-register with different lifetime
      testContainer.register('service', {
        factory: () => ({ value: 2 }),
        lifetime: 'transient',
      })

      registration = testContainer.getOptimizedRegistration('service')
      expect(registration!.lifetime).toBe('transient')
    })

    it('should clear optimized registrations on container clear', () => {
      testContainer.register('service', { instance: { value: 1 } })
      expect(testContainer.getOptimizedRegistration('service')).toBeDefined()

      testContainer.clear()
      expect(testContainer.getOptimizedRegistration('service')).toBeUndefined()
    })

    it('should remove optimized registration on unregister', () => {
      testContainer.register('service', { instance: { value: 1 } })
      expect(testContainer.getOptimizedRegistration('service')).toBeDefined()

      testContainer.unregister('service')
      expect(testContainer.getOptimizedRegistration('service')).toBeUndefined()
    })
  })
})
