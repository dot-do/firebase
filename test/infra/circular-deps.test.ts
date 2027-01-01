/**
 * @fileoverview Tests for Circular Dependency Detection in DI Container
 *
 * Issue: firebase-5fan - RED: DI - Test circular dependency detection
 *
 * These tests verify that the dependency injection container correctly detects
 * and reports circular dependencies during service resolution.
 *
 * Expected behavior:
 * - Direct circular dependencies (A -> B -> A) should throw CircularDependencyError
 * - Indirect circular dependencies (A -> B -> C -> A) should throw CircularDependencyError
 * - Self-dependencies (A -> A) should throw CircularDependencyError
 * - Deep circular chains should be detected
 * - Valid dependency graphs should resolve without false positives
 * - Error messages should clearly indicate the cycle path
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  Container,
  ServiceResolutionError,
} from '../../src/infra/container.js'

// Note: CircularDependencyError should be exported from container.ts once implemented
// import { CircularDependencyError } from '../../src/infra/container.js'

describe('Circular Dependency Detection', () => {
  let container: Container

  beforeEach(() => {
    container = new Container()
  })

  afterEach(() => {
    container.clear()
  })

  describe('Direct Circular Dependencies (A -> B -> A)', () => {
    it('should detect direct circular dependency between two services', () => {
      // A depends on B, B depends on A
      container.register('a', {
        factory: () => container.resolve('b'),
      })
      container.register('b', {
        factory: () => container.resolve('a'),
      })

      // Should throw an error indicating circular dependency
      expect(() => container.resolve('a')).toThrow()

      // The error should indicate the circular dependency
      try {
        container.resolve('a')
        expect.fail('Should have thrown an error')
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        const message = (error as Error).message.toLowerCase()
        // Should mention circular dependency in the error
        expect(
          message.includes('circular') || message.includes('cycle')
        ).toBe(true)
      }
    })

    it('should detect circular dependency when resolving from the other end', () => {
      container.register('a', {
        factory: () => container.resolve('b'),
      })
      container.register('b', {
        factory: () => container.resolve('a'),
      })

      // Resolving 'b' should also detect the cycle
      expect(() => container.resolve('b')).toThrow()
    })

    it('should include cycle path in error message', () => {
      container.register('serviceA', {
        factory: () => container.resolve('serviceB'),
      })
      container.register('serviceB', {
        factory: () => container.resolve('serviceA'),
      })

      try {
        container.resolve('serviceA')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message
        // Error should mention both services involved in the cycle
        expect(message).toMatch(/serviceA|serviceB/i)
      }
    })
  })

  describe('Indirect Circular Dependencies (A -> B -> C -> A)', () => {
    it('should detect indirect circular dependency through three services', () => {
      // A -> B -> C -> A
      container.register('a', {
        factory: () => container.resolve('b'),
      })
      container.register('b', {
        factory: () => container.resolve('c'),
      })
      container.register('c', {
        factory: () => container.resolve('a'),
      })

      expect(() => container.resolve('a')).toThrow()

      try {
        container.resolve('a')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message.toLowerCase()
        expect(
          message.includes('circular') || message.includes('cycle')
        ).toBe(true)
      }
    })

    it('should detect indirect circular dependency through four services', () => {
      // A -> B -> C -> D -> A
      container.register('a', {
        factory: () => container.resolve('b'),
      })
      container.register('b', {
        factory: () => container.resolve('c'),
      })
      container.register('c', {
        factory: () => container.resolve('d'),
      })
      container.register('d', {
        factory: () => container.resolve('a'),
      })

      expect(() => container.resolve('a')).toThrow()
    })

    it('should detect circular dependency starting from middle of chain', () => {
      // A -> B -> C -> A
      container.register('a', {
        factory: () => container.resolve('b'),
      })
      container.register('b', {
        factory: () => container.resolve('c'),
      })
      container.register('c', {
        factory: () => container.resolve('a'),
      })

      // Starting from 'b' should also detect the cycle
      expect(() => container.resolve('b')).toThrow()
      // Starting from 'c' should also detect the cycle
      expect(() => container.resolve('c')).toThrow()
    })
  })

  describe('Self-Dependency (A -> A)', () => {
    it('should detect self-dependency', () => {
      container.register('selfRef', {
        factory: () => container.resolve('selfRef'),
      })

      expect(() => container.resolve('selfRef')).toThrow()

      try {
        container.resolve('selfRef')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message.toLowerCase()
        expect(
          message.includes('circular') || message.includes('cycle') || message.includes('self')
        ).toBe(true)
      }
    })

    it('should indicate self-dependency specifically in error message', () => {
      container.register('recursive', {
        factory: () => container.resolve('recursive'),
      })

      try {
        container.resolve('recursive')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message
        expect(message).toMatch(/recursive/i)
      }
    })
  })

  describe('Deep Circular Chains', () => {
    it('should detect circular dependency in deep chain (10 services)', () => {
      // Create a chain: s0 -> s1 -> s2 -> ... -> s9 -> s0
      for (let i = 0; i < 10; i++) {
        const nextIndex = (i + 1) % 10
        container.register(`s${i}`, {
          factory: () => container.resolve(`s${nextIndex}`),
        })
      }

      expect(() => container.resolve('s0')).toThrow()
    })

    it('should detect circular dependency in very deep chain (50 services)', () => {
      // Create a chain: s0 -> s1 -> s2 -> ... -> s49 -> s0
      for (let i = 0; i < 50; i++) {
        const nextIndex = (i + 1) % 50
        container.register(`deep${i}`, {
          factory: () => container.resolve(`deep${nextIndex}`),
        })
      }

      expect(() => container.resolve('deep0')).toThrow()
    })

    it('should detect circular dependency in branching dependency graph', () => {
      // A depends on B and C
      // B depends on D
      // C depends on D
      // D depends on A (cycle: A -> C -> D -> A or A -> B -> D -> A)
      container.register('root', {
        factory: () => ({
          b: container.resolve('branch1'),
          c: container.resolve('branch2'),
        }),
      })
      container.register('branch1', {
        factory: () => container.resolve('leaf'),
      })
      container.register('branch2', {
        factory: () => container.resolve('leaf'),
      })
      container.register('leaf', {
        factory: () => container.resolve('root'),
      })

      expect(() => container.resolve('root')).toThrow()
    })
  })

  describe('No False Positives', () => {
    it('should resolve valid linear dependency chain', () => {
      // A -> B -> C (no cycle)
      container.register('c', {
        factory: () => ({ value: 'c' }),
      })
      container.register('b', {
        factory: () => ({ c: container.resolve('c'), value: 'b' }),
      })
      container.register('a', {
        factory: () => ({ b: container.resolve('b'), value: 'a' }),
      })

      const result = container.resolve<{ b: { c: { value: string }; value: string }; value: string }>('a')
      expect(result.value).toBe('a')
      expect(result.b.value).toBe('b')
      expect(result.b.c.value).toBe('c')
    })

    it('should resolve valid diamond dependency (shared dependency)', () => {
      // A depends on B and C
      // B depends on D
      // C depends on D
      // (D is shared but no cycle)
      container.register('shared', {
        factory: () => ({ value: 'shared' }),
      })
      container.register('left', {
        factory: () => ({ shared: container.resolve('shared'), side: 'left' }),
      })
      container.register('right', {
        factory: () => ({ shared: container.resolve('shared'), side: 'right' }),
      })
      container.register('top', {
        factory: () => ({
          left: container.resolve('left'),
          right: container.resolve('right'),
        }),
      })

      const result = container.resolve<any>('top')
      expect(result.left.side).toBe('left')
      expect(result.right.side).toBe('right')
      expect(result.left.shared.value).toBe('shared')
      expect(result.right.shared.value).toBe('shared')
    })

    it('should allow same service to be resolved multiple times', () => {
      let count = 0
      container.register('counter', {
        factory: () => ({ count: ++count }),
        lifetime: 'transient',
      })

      // Multiple resolves of the same service should work
      const first = container.resolve<{ count: number }>('counter')
      const second = container.resolve<{ count: number }>('counter')
      const third = container.resolve<{ count: number }>('counter')

      expect(first.count).toBe(1)
      expect(second.count).toBe(2)
      expect(third.count).toBe(3)
    })

    it('should allow singleton to be resolved after first creation', () => {
      container.register('singleton', {
        factory: () => ({ id: Math.random() }),
        lifetime: 'singleton',
      })

      // After first resolve, singleton should be cached
      const first = container.resolve<{ id: number }>('singleton')
      const second = container.resolve<{ id: number }>('singleton')

      expect(first).toBe(second)
      expect(first.id).toBe(second.id)
    })

    it('should resolve complex valid dependency graph', () => {
      // Logger <- Config
      // Database <- Logger, Config
      // UserService <- Database, Logger
      // AuthService <- UserService, Logger
      container.register('config', {
        factory: () => ({ env: 'test' }),
      })
      container.register('logger', {
        factory: () => ({
          config: container.resolve('config'),
          log: (msg: string) => console.log(msg),
        }),
      })
      container.register('database', {
        factory: () => ({
          logger: container.resolve('logger'),
          config: container.resolve('config'),
          query: () => [],
        }),
      })
      container.register('userService', {
        factory: () => ({
          database: container.resolve('database'),
          logger: container.resolve('logger'),
        }),
      })
      container.register('authService', {
        factory: () => ({
          userService: container.resolve('userService'),
          logger: container.resolve('logger'),
        }),
      })

      const authService = container.resolve<any>('authService')
      expect(authService.userService).toBeDefined()
      expect(authService.logger).toBeDefined()
      expect(authService.userService.database).toBeDefined()
    })
  })

  describe('Error Message Quality', () => {
    it('should provide clear error message with service names', () => {
      container.register('orderService', {
        factory: () => container.resolve('paymentService'),
      })
      container.register('paymentService', {
        factory: () => container.resolve('orderService'),
      })

      try {
        container.resolve('orderService')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message
        // Error should be descriptive enough to debug
        expect(message.length).toBeGreaterThan(20)
        // Should mention at least one of the services
        expect(
          message.includes('orderService') || message.includes('paymentService')
        ).toBe(true)
      }
    })

    it('should show the full cycle path in error message', () => {
      container.register('a', { factory: () => container.resolve('b') })
      container.register('b', { factory: () => container.resolve('c') })
      container.register('c', { factory: () => container.resolve('a') })

      try {
        container.resolve('a')
        expect.fail('Should have thrown an error')
      } catch (error) {
        const message = (error as Error).message
        // Ideally shows: a -> b -> c -> a
        // At minimum should mention circular/cycle
        expect(message.toLowerCase()).toMatch(/circular|cycle/)
      }
    })
  })

  describe('Scoped Resolution with Circular Dependencies', () => {
    it('should detect circular dependency in scoped services', () => {
      container.register('scopedA', {
        factory: () => container.resolve('scopedB'),
        lifetime: 'scoped',
      })
      container.register('scopedB', {
        factory: () => container.resolve('scopedA'),
        lifetime: 'scoped',
      })

      const scope = container.createScope()
      expect(() => scope.resolve('scopedA')).toThrow()
      scope.dispose()
    })

    it('should detect circular dependency across mixed lifetimes', () => {
      container.register('singletonSvc', {
        factory: () => container.resolve('transientSvc'),
        lifetime: 'singleton',
      })
      container.register('transientSvc', {
        factory: () => container.resolve('scopedSvc'),
        lifetime: 'transient',
      })
      container.register('scopedSvc', {
        factory: () => container.resolve('singletonSvc'),
        lifetime: 'scoped',
      })

      const scope = container.createScope()
      expect(() => scope.resolve('singletonSvc')).toThrow()
      scope.dispose()
    })
  })

  describe('Edge Cases', () => {
    it('should handle circular dependency with class registration', () => {
      // Cannot easily create class-based circular deps without decorators
      // but we can simulate with factory pattern
      class ServiceA {
        constructor(public b: any) {}
      }
      class ServiceB {
        constructor(public a: any) {}
      }

      container.register('classA', {
        factory: () => new ServiceA(container.resolve('classB')),
      })
      container.register('classB', {
        factory: () => new ServiceB(container.resolve('classA')),
      })

      expect(() => container.resolve('classA')).toThrow()
    })

    it('should reset resolution state after successful resolve', () => {
      // First, resolve a valid service
      container.register('valid', {
        factory: () => ({ value: 'valid' }),
      })
      container.resolve('valid')

      // Then try to resolve a circular dependency
      container.register('circular1', {
        factory: () => container.resolve('circular2'),
      })
      container.register('circular2', {
        factory: () => container.resolve('circular1'),
      })

      expect(() => container.resolve('circular1')).toThrow()

      // Should still be able to resolve the valid service
      const result = container.resolve<{ value: string }>('valid')
      expect(result.value).toBe('valid')
    })

    it('should reset resolution state after failed resolve', () => {
      container.register('circular1', {
        factory: () => container.resolve('circular2'),
      })
      container.register('circular2', {
        factory: () => container.resolve('circular1'),
      })

      // Fail once
      expect(() => container.resolve('circular1')).toThrow()

      // Should fail again consistently (not pass due to stale state)
      expect(() => container.resolve('circular1')).toThrow()
    })

    it('should handle circular dependency involving same factory called twice', () => {
      // Service that resolves itself through another service
      container.register('wrapper', {
        factory: () => ({
          inner: container.resolve('inner'),
        }),
      })
      container.register('inner', {
        factory: () => ({
          wrapper: container.resolve('wrapper'),
        }),
      })

      expect(() => container.resolve('wrapper')).toThrow()
    })
  })
})
