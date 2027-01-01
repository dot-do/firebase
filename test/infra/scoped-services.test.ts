/**
 * @fileoverview Tests for DI Scoped Services
 *
 * Issue: firebase-wr4j - [RED] DI - Test scoped services
 *
 * These tests verify the scoped lifetime behavior of the dependency injection container:
 * - Scoped services return same instance within scope
 * - Scoped services return different instances in different scopes
 * - Scope disposal cleans up scoped instances
 * - Scoped services can depend on singletons
 * - Singletons resolved through scope are same as parent
 * - Nested scopes behavior
 * - Disposed scope throws error on resolve
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  Container,
  Scope,
  ServiceResolutionError,
  ScopeDisposedError,
} from '../../src/infra/container.js'

describe('Scoped Services', () => {
  let container: Container

  beforeEach(() => {
    container = new Container()
  })

  afterEach(() => {
    container.clear()
  })

  describe('scoped services return same instance within scope', () => {
    it('should return the same instance when resolved multiple times in same scope', () => {
      let instanceCount = 0
      container.register('scopedService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount, createdAt: Date.now() }
        },
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      const first = scope.resolve<{ id: number }>('scopedService')
      const second = scope.resolve<{ id: number }>('scopedService')
      const third = scope.resolve<{ id: number }>('scopedService')

      expect(first).toBe(second)
      expect(second).toBe(third)
      expect(instanceCount).toBe(1)

      scope.dispose()
    })

    it('should cache class-based scoped services within scope', () => {
      class RequestContext {
        static instanceCount = 0
        id: number
        constructor() {
          RequestContext.instanceCount++
          this.id = RequestContext.instanceCount
        }
      }
      RequestContext.instanceCount = 0

      container.register('requestContext', {
        class: RequestContext,
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      const ctx1 = scope.resolve<RequestContext>('requestContext')
      const ctx2 = scope.resolve<RequestContext>('requestContext')

      expect(ctx1).toBe(ctx2)
      expect(RequestContext.instanceCount).toBe(1)
      expect(ctx1.id).toBe(1)

      scope.dispose()
    })

    it('should preserve state mutations on scoped instance within scope', () => {
      container.register('counter', {
        factory: () => ({ count: 0 }),
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      const counter1 = scope.resolve<{ count: number }>('counter')
      counter1.count = 5

      const counter2 = scope.resolve<{ count: number }>('counter')
      expect(counter2.count).toBe(5) // Same instance, so state is preserved

      counter2.count = 10
      const counter3 = scope.resolve<{ count: number }>('counter')
      expect(counter3.count).toBe(10)

      scope.dispose()
    })
  })

  describe('scoped services return different instances in different scopes', () => {
    it('should create separate instances for each scope', () => {
      let instanceCount = 0
      container.register('scopedService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()
      const scope3 = container.createScope()

      const fromScope1 = scope1.resolve<{ id: number }>('scopedService')
      const fromScope2 = scope2.resolve<{ id: number }>('scopedService')
      const fromScope3 = scope3.resolve<{ id: number }>('scopedService')

      expect(fromScope1).not.toBe(fromScope2)
      expect(fromScope2).not.toBe(fromScope3)
      expect(fromScope1).not.toBe(fromScope3)

      expect(fromScope1.id).toBe(1)
      expect(fromScope2.id).toBe(2)
      expect(fromScope3.id).toBe(3)
      expect(instanceCount).toBe(3)

      scope1.dispose()
      scope2.dispose()
      scope3.dispose()
    })

    it('should isolate state between different scopes', () => {
      container.register('userSession', {
        factory: () => ({ userId: null as string | null }),
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()

      const session1 = scope1.resolve<{ userId: string | null }>('userSession')
      session1.userId = 'user-123'

      const session2 = scope2.resolve<{ userId: string | null }>('userSession')
      expect(session2.userId).toBeNull() // Independent state

      session2.userId = 'user-456'
      expect(session1.userId).toBe('user-123') // Unchanged

      scope1.dispose()
      scope2.dispose()
    })

    it('should handle concurrent scope usage correctly', () => {
      let requestId = 0
      container.register('request', {
        factory: () => {
          requestId++
          return { id: requestId, data: [] as string[] }
        },
        lifetime: 'scoped',
      })

      // Simulate concurrent requests
      const scopes = Array.from({ length: 10 }, () => container.createScope())

      const requests = scopes.map((scope) =>
        scope.resolve<{ id: number; data: string[] }>('request')
      )

      // Each scope has unique request
      const ids = requests.map((r) => r.id)
      const uniqueIds = new Set(ids)
      expect(uniqueIds.size).toBe(10)

      // Instances are unique
      for (let i = 0; i < requests.length; i++) {
        for (let j = i + 1; j < requests.length; j++) {
          expect(requests[i]).not.toBe(requests[j])
        }
      }

      scopes.forEach((scope) => scope.dispose())
    })
  })

  describe('scope disposal cleans up scoped instances', () => {
    it('should release scoped instances when scope is disposed', () => {
      let instanceCount = 0
      container.register('scopedService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      scope1.resolve('scopedService')
      expect(instanceCount).toBe(1)

      scope1.dispose()

      // After disposal, a new scope creates a new instance
      const scope2 = container.createScope()
      const instance = scope2.resolve<{ id: number }>('scopedService')
      expect(instance.id).toBe(2)
      expect(instanceCount).toBe(2)

      scope2.dispose()
    })

    it('should allow multiple dispose calls without error', () => {
      const scope = container.createScope()

      expect(() => {
        scope.dispose()
        scope.dispose()
        scope.dispose()
      }).not.toThrow()
    })

    it('should properly track isDisposed state', () => {
      const scope = container.createScope()

      expect(scope.isDisposed).toBe(false)

      scope.dispose()

      expect(scope.isDisposed).toBe(true)
    })

    it('should clean up multiple scoped services on disposal', () => {
      let service1Count = 0
      let service2Count = 0
      let service3Count = 0

      container.register('service1', {
        factory: () => ({ count: ++service1Count }),
        lifetime: 'scoped',
      })
      container.register('service2', {
        factory: () => ({ count: ++service2Count }),
        lifetime: 'scoped',
      })
      container.register('service3', {
        factory: () => ({ count: ++service3Count }),
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      scope.resolve('service1')
      scope.resolve('service2')
      scope.resolve('service3')

      expect(service1Count).toBe(1)
      expect(service2Count).toBe(1)
      expect(service3Count).toBe(1)

      scope.dispose()

      // New scope creates new instances
      const scope2 = container.createScope()
      scope2.resolve('service1')
      scope2.resolve('service2')
      scope2.resolve('service3')

      expect(service1Count).toBe(2)
      expect(service2Count).toBe(2)
      expect(service3Count).toBe(2)

      scope2.dispose()
    })
  })

  describe('scoped services can depend on singletons', () => {
    it('should resolve singleton dependency from parent container', () => {
      let singletonCount = 0
      let scopedCount = 0

      container.register('config', {
        factory: () => {
          singletonCount++
          return { apiUrl: 'https://api.example.com' }
        },
        lifetime: 'singleton',
      })

      container.register('apiClient', {
        factory: () => {
          scopedCount++
          const config = container.resolve<{ apiUrl: string }>('config')
          return { baseUrl: config.apiUrl }
        },
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()

      const client1 = scope1.resolve<{ baseUrl: string }>('apiClient')
      const client2 = scope2.resolve<{ baseUrl: string }>('apiClient')

      expect(client1.baseUrl).toBe('https://api.example.com')
      expect(client2.baseUrl).toBe('https://api.example.com')

      expect(singletonCount).toBe(1) // Singleton only created once
      expect(scopedCount).toBe(2) // Scoped created per scope

      scope1.dispose()
      scope2.dispose()
    })

    it('should share singleton state across scoped dependencies', () => {
      container.register('sharedState', {
        factory: () => ({ value: 0 }),
        lifetime: 'singleton',
      })

      container.register('worker', {
        factory: () => {
          const state = container.resolve<{ value: number }>('sharedState')
          return {
            increment: () => state.value++,
            getValue: () => state.value,
          }
        },
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()

      const worker1 = scope1.resolve<{ increment: () => void; getValue: () => number }>('worker')
      const worker2 = scope2.resolve<{ increment: () => void; getValue: () => number }>('worker')

      worker1.increment()
      worker1.increment()

      // Both workers see the same shared state
      expect(worker1.getValue()).toBe(2)
      expect(worker2.getValue()).toBe(2)

      worker2.increment()
      expect(worker1.getValue()).toBe(3)
      expect(worker2.getValue()).toBe(3)

      scope1.dispose()
      scope2.dispose()
    })
  })

  describe('singletons resolved through scope are same as parent', () => {
    it('should return same singleton instance from scope as from container', () => {
      let instanceCount = 0
      container.register('singletonService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'singleton',
      })

      const scope = container.createScope()

      const fromContainer = container.resolve<{ id: number }>('singletonService')
      const fromScope = scope.resolve<{ id: number }>('singletonService')

      expect(fromContainer).toBe(fromScope)
      expect(instanceCount).toBe(1)

      scope.dispose()
    })

    it('should share singleton across multiple scopes and container', () => {
      let instanceCount = 0
      container.register('globalLogger', {
        factory: () => {
          instanceCount++
          return { logs: [] as string[], log: (msg: string) => {} }
        },
        lifetime: 'singleton',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()
      const scope3 = container.createScope()

      const loggerFromContainer = container.resolve<{ logs: string[] }>('globalLogger')
      const loggerFromScope1 = scope1.resolve<{ logs: string[] }>('globalLogger')
      const loggerFromScope2 = scope2.resolve<{ logs: string[] }>('globalLogger')
      const loggerFromScope3 = scope3.resolve<{ logs: string[] }>('globalLogger')

      expect(loggerFromContainer).toBe(loggerFromScope1)
      expect(loggerFromScope1).toBe(loggerFromScope2)
      expect(loggerFromScope2).toBe(loggerFromScope3)
      expect(instanceCount).toBe(1)

      scope1.dispose()
      scope2.dispose()
      scope3.dispose()
    })

    it('should not affect singleton when scope is disposed', () => {
      container.register('persistent', {
        factory: () => ({ value: 42 }),
        lifetime: 'singleton',
      })

      const scope = container.createScope()
      const instance1 = scope.resolve<{ value: number }>('persistent')

      scope.dispose()

      const instance2 = container.resolve<{ value: number }>('persistent')
      expect(instance1).toBe(instance2)
      expect(instance2.value).toBe(42)
    })
  })

  describe('nested scopes behavior', () => {
    it('should create independent scopes from same container (no true nesting)', () => {
      // The container doesn't support true nested scopes (Scope.createScope()),
      // but we can test creating multiple scopes from the container
      let instanceCount = 0
      container.register('scopedService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const parentScope = container.createScope()
      const childScope = container.createScope() // This is actually a sibling, not a child

      const fromParent = parentScope.resolve<{ id: number }>('scopedService')
      const fromChild = childScope.resolve<{ id: number }>('scopedService')

      expect(fromParent).not.toBe(fromChild)
      expect(fromParent.id).toBe(1)
      expect(fromChild.id).toBe(2)

      parentScope.dispose()
      childScope.dispose()
    })

    it('should allow multiple scope hierarchies to be simulated via composition', () => {
      // Simulate nested scope behavior through service design
      container.register('parentContext', {
        factory: () => ({ level: 'parent', data: {} }),
        lifetime: 'scoped',
      })

      container.register('childContext', {
        factory: () => {
          // Child can access parent-like data through the container
          return { level: 'child', data: {} }
        },
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()

      const parent1 = scope1.resolve<{ level: string }>('parentContext')
      const child1 = scope1.resolve<{ level: string }>('childContext')

      const parent2 = scope2.resolve<{ level: string }>('parentContext')
      const child2 = scope2.resolve<{ level: string }>('childContext')

      // Within same scope, contexts are independent
      expect(parent1.level).toBe('parent')
      expect(child1.level).toBe('child')

      // Between scopes, all are independent
      expect(parent1).not.toBe(parent2)
      expect(child1).not.toBe(child2)

      scope1.dispose()
      scope2.dispose()
    })

    it('should handle scope disposal order correctly', () => {
      let instanceCount = 0
      container.register('service', {
        factory: () => ({ id: ++instanceCount }),
        lifetime: 'scoped',
      })

      const scope1 = container.createScope()
      const scope2 = container.createScope()
      const scope3 = container.createScope()

      scope1.resolve('service')
      scope2.resolve('service')
      scope3.resolve('service')

      // Dispose in different orders
      scope2.dispose()
      expect(scope2.isDisposed).toBe(true)
      expect(scope1.isDisposed).toBe(false)
      expect(scope3.isDisposed).toBe(false)

      // Other scopes still work
      const instance1 = scope1.resolve<{ id: number }>('service')
      const instance3 = scope3.resolve<{ id: number }>('service')
      expect(instance1.id).toBe(1)
      expect(instance3.id).toBe(3)

      scope1.dispose()
      scope3.dispose()
    })
  })

  describe('disposed scope throws error on resolve', () => {
    it('should throw ScopeDisposedError when resolving from disposed scope', () => {
      container.register('service', {
        factory: () => ({ value: 'test' }),
        lifetime: 'scoped',
      })

      const scope = container.createScope()
      scope.dispose()

      expect(() => {
        scope.resolve('service')
      }).toThrow(ScopeDisposedError)
    })

    it('should throw ScopeDisposedError with correct message', () => {
      container.register('service', {
        factory: () => ({}),
        lifetime: 'scoped',
      })

      const scope = container.createScope()
      scope.dispose()

      try {
        scope.resolve('service')
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(ScopeDisposedError)
        expect((error as Error).message).toBe('Cannot resolve services from a disposed scope')
      }
    })

    it('should throw ScopeDisposedError for singleton services too', () => {
      container.register('singleton', {
        factory: () => ({ value: 'singleton' }),
        lifetime: 'singleton',
      })

      const scope = container.createScope()
      scope.dispose()

      expect(() => {
        scope.resolve('singleton')
      }).toThrow(ScopeDisposedError)
    })

    it('should throw ScopeDisposedError for transient services', () => {
      container.register('transient', {
        factory: () => ({ value: 'transient' }),
        lifetime: 'transient',
      })

      const scope = container.createScope()
      scope.dispose()

      expect(() => {
        scope.resolve('transient')
      }).toThrow(ScopeDisposedError)
    })

    it('should throw error immediately after disposal', () => {
      container.register('service', {
        factory: () => ({}),
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      // Can resolve before disposal
      expect(() => scope.resolve('service')).not.toThrow()

      scope.dispose()

      // Cannot resolve after disposal
      expect(() => scope.resolve('service')).toThrow(ScopeDisposedError)
    })
  })

  describe('additional scoped service scenarios', () => {
    it('should handle transient services in scope correctly', () => {
      let instanceCount = 0
      container.register('transientService', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'transient',
      })

      const scope = container.createScope()

      const first = scope.resolve<{ id: number }>('transientService')
      const second = scope.resolve<{ id: number }>('transientService')
      const third = scope.resolve<{ id: number }>('transientService')

      expect(first).not.toBe(second)
      expect(second).not.toBe(third)
      expect(instanceCount).toBe(3)

      scope.dispose()
    })

    it('should check service existence with has() method', () => {
      container.register('existingService', {
        factory: () => ({}),
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      expect(scope.has('existingService')).toBe(true)
      expect(scope.has('nonExistentService')).toBe(false)

      scope.dispose()
    })

    it('should throw ServiceResolutionError for unregistered service in scope', () => {
      const scope = container.createScope()

      expect(() => {
        scope.resolve('unregistered')
      }).toThrow(ServiceResolutionError)

      scope.dispose()
    })

    it('should handle factory errors in scoped services', () => {
      container.register('failingService', {
        factory: () => {
          throw new Error('Factory failed')
        },
        lifetime: 'scoped',
      })

      const scope = container.createScope()

      expect(() => {
        scope.resolve('failingService')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        scope.resolve('failingService')
      }).toThrow('Factory failed')

      scope.dispose()
    })

    it('should support mixed lifetime services in real-world scenario', () => {
      // Config is singleton - shared across all requests
      container.register('config', {
        instance: { dbUrl: 'postgres://localhost/db' },
      })

      // Connection pool is singleton - shared across all requests
      let poolCreated = 0
      container.register('connectionPool', {
        factory: () => {
          poolCreated++
          return { connections: [] }
        },
        lifetime: 'singleton',
      })

      // Request context is scoped - per request
      let requestCount = 0
      container.register('requestContext', {
        factory: () => {
          requestCount++
          return { requestId: `req-${requestCount}`, startTime: Date.now() }
        },
        lifetime: 'scoped',
      })

      // Logger is transient - fresh instance each time
      let loggerCount = 0
      container.register('logger', {
        factory: () => {
          loggerCount++
          return { id: loggerCount, log: () => {} }
        },
        lifetime: 'transient',
      })

      // Simulate two concurrent requests
      const request1Scope = container.createScope()
      const request2Scope = container.createScope()

      // Request 1
      const config1 = request1Scope.resolve<{ dbUrl: string }>('config')
      const pool1 = request1Scope.resolve<{ connections: unknown[] }>('connectionPool')
      const ctx1 = request1Scope.resolve<{ requestId: string }>('requestContext')
      const logger1a = request1Scope.resolve<{ id: number }>('logger')
      const logger1b = request1Scope.resolve<{ id: number }>('logger')

      // Request 2
      const config2 = request2Scope.resolve<{ dbUrl: string }>('config')
      const pool2 = request2Scope.resolve<{ connections: unknown[] }>('connectionPool')
      const ctx2 = request2Scope.resolve<{ requestId: string }>('requestContext')
      const logger2 = request2Scope.resolve<{ id: number }>('logger')

      // Verify singleton behavior
      expect(config1).toBe(config2)
      expect(pool1).toBe(pool2)
      expect(poolCreated).toBe(1)

      // Verify scoped behavior
      expect(ctx1).not.toBe(ctx2)
      expect(ctx1.requestId).toBe('req-1')
      expect(ctx2.requestId).toBe('req-2')
      expect(requestCount).toBe(2)

      // Verify transient behavior
      expect(logger1a).not.toBe(logger1b)
      expect(logger1a).not.toBe(logger2)
      expect(loggerCount).toBe(3)

      request1Scope.dispose()
      request2Scope.dispose()
    })
  })
})
