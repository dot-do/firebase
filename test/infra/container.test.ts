/**
 * @fileoverview Tests for Dependency Injection Container
 *
 * Issue: firebase-qnbt - [GREEN] DI - Implement service resolution
 *
 * These tests verify the dependency injection container functionality including:
 * - Service registration with factories, classes, and instances
 * - Service resolution for singletons and transients
 * - Error handling for unregistered and invalid services
 * - Container lifecycle management
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  Container,
  container,
  Scope,
  ServiceResolutionError,
  ScopeDisposedError,
  type ServiceDescriptor,
  type ServiceFactory,
  type ServiceClass,
  type Lifetime,
  type HealthCheckResult,
} from '../../src/infra/container.js'

describe('Container', () => {
  let testContainer: Container

  beforeEach(() => {
    testContainer = new Container()
  })

  afterEach(() => {
    testContainer.clear()
  })

  describe('Service Registration', () => {
    it('should register a service with a factory', () => {
      const factory = () => ({ value: 42 })
      testContainer.register('myService', { factory })

      expect(testContainer.has('myService')).toBe(true)
    })

    it('should register a service with a class', () => {
      class MyService {
        value = 'test'
      }
      testContainer.register('myService', { class: MyService })

      expect(testContainer.has('myService')).toBe(true)
    })

    it('should register a service with an instance', () => {
      const instance = { value: 'pre-created' }
      testContainer.register('myService', { instance })

      expect(testContainer.has('myService')).toBe(true)
    })

    it('should throw error for invalid descriptor without factory, class, or instance', () => {
      expect(() => {
        testContainer.register('invalid', {} as ServiceDescriptor<unknown>)
      }).toThrow("Invalid service descriptor for 'invalid'")
    })

    it('should allow re-registering a service', () => {
      testContainer.register('service', { instance: { value: 1 } })
      testContainer.register('service', { instance: { value: 2 } })

      const resolved = testContainer.resolve<{ value: number }>('service')
      expect(resolved.value).toBe(2)
    })

    it('should clear cached instance when re-registering', () => {
      let callCount = 0
      const factory = () => {
        callCount++
        return { call: callCount }
      }

      testContainer.register('service', { factory, singleton: true })
      testContainer.resolve('service')
      expect(callCount).toBe(1)

      // Re-register should clear the cache
      testContainer.register('service', { factory, singleton: true })
      testContainer.resolve('service')
      expect(callCount).toBe(2)
    })

    describe('registration with explicit lifetimes', () => {
      it('should register a factory with singleton lifetime', () => {
        let callCount = 0
        testContainer.register('singletonFactory', {
          factory: () => {
            callCount++
            return { id: callCount }
          },
          lifetime: 'singleton',
        })

        const first = testContainer.resolve<{ id: number }>('singletonFactory')
        const second = testContainer.resolve<{ id: number }>('singletonFactory')

        expect(first).toBe(second)
        expect(callCount).toBe(1)
      })

      it('should register a factory with transient lifetime', () => {
        let callCount = 0
        testContainer.register('transientFactory', {
          factory: () => {
            callCount++
            return { id: callCount }
          },
          lifetime: 'transient',
        })

        const first = testContainer.resolve<{ id: number }>('transientFactory')
        const second = testContainer.resolve<{ id: number }>('transientFactory')

        expect(first).not.toBe(second)
        expect(first.id).toBe(1)
        expect(second.id).toBe(2)
        expect(callCount).toBe(2)
      })

      it('should register a factory with scoped lifetime', () => {
        let callCount = 0
        testContainer.register('scopedFactory', {
          factory: () => {
            callCount++
            return { id: callCount }
          },
          lifetime: 'scoped',
        })

        const scope = testContainer.createScope()
        const first = scope.resolve<{ id: number }>('scopedFactory')
        const second = scope.resolve<{ id: number }>('scopedFactory')

        expect(first).toBe(second)
        expect(callCount).toBe(1)

        scope.dispose()
      })

      it('should register a class with singleton lifetime', () => {
        class CountedClass {
          static count = 0
          id: number
          constructor() {
            CountedClass.count++
            this.id = CountedClass.count
          }
        }
        CountedClass.count = 0

        testContainer.register('singletonClass', {
          class: CountedClass,
          lifetime: 'singleton',
        })

        const first = testContainer.resolve<CountedClass>('singletonClass')
        const second = testContainer.resolve<CountedClass>('singletonClass')

        expect(first).toBe(second)
        expect(CountedClass.count).toBe(1)
      })

      it('should register a class with transient lifetime', () => {
        class CountedClass {
          static count = 0
          id: number
          constructor() {
            CountedClass.count++
            this.id = CountedClass.count
          }
        }
        CountedClass.count = 0

        testContainer.register('transientClass', {
          class: CountedClass,
          lifetime: 'transient',
        })

        const first = testContainer.resolve<CountedClass>('transientClass')
        const second = testContainer.resolve<CountedClass>('transientClass')

        expect(first).not.toBe(second)
        expect(first.id).toBe(1)
        expect(second.id).toBe(2)
        expect(CountedClass.count).toBe(2)
      })

      it('should register a class with scoped lifetime', () => {
        class CountedClass {
          static count = 0
          id: number
          constructor() {
            CountedClass.count++
            this.id = CountedClass.count
          }
        }
        CountedClass.count = 0

        testContainer.register('scopedClass', {
          class: CountedClass,
          lifetime: 'scoped',
        })

        const scope = testContainer.createScope()
        const first = scope.resolve<CountedClass>('scopedClass')
        const second = scope.resolve<CountedClass>('scopedClass')

        expect(first).toBe(second)
        expect(CountedClass.count).toBe(1)

        scope.dispose()
      })
    })

    describe('registration parameter validation', () => {
      it('should throw error with service name in message when factory is undefined', () => {
        expect(() => {
          testContainer.register('badService', { factory: undefined } as any)
        }).toThrow("Invalid service descriptor for 'badService'")
      })

      it('should throw error with service name when class is undefined', () => {
        expect(() => {
          testContainer.register('badClassService', { class: undefined } as any)
        }).toThrow("Invalid service descriptor for 'badClassService'")
      })

      it('should throw descriptive error when descriptor is completely empty', () => {
        expect(() => {
          testContainer.register('emptyDescriptor', {})
        }).toThrow('must provide factory, class, or instance')
      })

      it('should accept instance with undefined value as valid registration', () => {
        testContainer.register('undefinedInstance', { instance: undefined })

        expect(testContainer.has('undefinedInstance')).toBe(true)
        expect(testContainer.resolve('undefinedInstance')).toBeUndefined()
      })

      it('should accept instance with null value as valid registration', () => {
        testContainer.register('nullInstance', { instance: null })

        expect(testContainer.has('nullInstance')).toBe(true)
        expect(testContainer.resolve('nullInstance')).toBeNull()
      })

      it('should accept instance with false value as valid registration', () => {
        testContainer.register('falseInstance', { instance: false })

        expect(testContainer.has('falseInstance')).toBe(true)
        expect(testContainer.resolve('falseInstance')).toBe(false)
      })

      it('should accept instance with zero value as valid registration', () => {
        testContainer.register('zeroInstance', { instance: 0 })

        expect(testContainer.has('zeroInstance')).toBe(true)
        expect(testContainer.resolve('zeroInstance')).toBe(0)
      })

      it('should accept instance with empty string value as valid registration', () => {
        testContainer.register('emptyStringInstance', { instance: '' })

        expect(testContainer.has('emptyStringInstance')).toBe(true)
        expect(testContainer.resolve('emptyStringInstance')).toBe('')
      })
    })

    describe('registration override behavior', () => {
      it('should override factory registration with instance registration', () => {
        testContainer.register('service', {
          factory: () => ({ type: 'factory' }),
        })
        testContainer.register('service', {
          instance: { type: 'instance' },
        })

        const resolved = testContainer.resolve<{ type: string }>('service')
        expect(resolved.type).toBe('instance')
      })

      it('should override instance registration with factory registration', () => {
        testContainer.register('service', {
          instance: { type: 'instance' },
        })
        testContainer.register('service', {
          factory: () => ({ type: 'factory' }),
        })

        const resolved = testContainer.resolve<{ type: string }>('service')
        expect(resolved.type).toBe('factory')
      })

      it('should override factory registration with class registration', () => {
        testContainer.register('service', {
          factory: () => ({ type: 'factory' }),
        })

        class ServiceClass {
          type = 'class'
        }
        testContainer.register('service', { class: ServiceClass })

        const resolved = testContainer.resolve<{ type: string }>('service')
        expect(resolved.type).toBe('class')
      })

      it('should override singleton with transient on re-registration', () => {
        let callCount = 0
        const factory = () => {
          callCount++
          return { id: callCount }
        }

        testContainer.register('service', { factory, lifetime: 'singleton' })
        testContainer.resolve('service')
        testContainer.resolve('service')
        expect(callCount).toBe(1)

        // Re-register as transient
        testContainer.register('service', { factory, lifetime: 'transient' })
        testContainer.resolve('service')
        testContainer.resolve('service')
        expect(callCount).toBe(3) // 1 from singleton + 2 new from transient
      })

      it('should override transient with singleton on re-registration', () => {
        let callCount = 0
        const factory = () => {
          callCount++
          return { id: callCount }
        }

        testContainer.register('service', { factory, lifetime: 'transient' })
        testContainer.resolve('service')
        testContainer.resolve('service')
        expect(callCount).toBe(2)

        // Re-register as singleton
        testContainer.register('service', { factory, lifetime: 'singleton' })
        testContainer.resolve('service')
        testContainer.resolve('service')
        expect(callCount).toBe(3) // Only 1 more call for the new singleton
      })

      it('should update descriptor on override', () => {
        testContainer.register('service', {
          factory: () => 'original',
          lifetime: 'transient',
        })

        testContainer.register('service', {
          factory: () => 'updated',
          lifetime: 'singleton',
        })

        const descriptor = testContainer.getDescriptor('service')
        expect(descriptor?.lifetime).toBe('singleton')
        expect(descriptor?.factory?.()).toBe('updated')
      })

      it('should clear health check on override without healthCheck', () => {
        const healthCheck = () => true
        testContainer.register('service', {
          instance: { value: 1 },
          healthCheck,
        })

        expect(testContainer.getDescriptor('service')?.healthCheck).toBe(healthCheck)

        testContainer.register('service', {
          instance: { value: 2 },
        })

        expect(testContainer.getDescriptor('service')?.healthCheck).toBeUndefined()
      })

      it('should update health check on override', () => {
        const healthCheck1 = () => true
        const healthCheck2 = () => false

        testContainer.register('service', {
          instance: { value: 1 },
          healthCheck: healthCheck1,
        })

        testContainer.register('service', {
          instance: { value: 2 },
          healthCheck: healthCheck2,
        })

        expect(testContainer.getDescriptor('service')?.healthCheck).toBe(healthCheck2)
      })
    })

    describe('registerLazy', () => {
      it('should register a lazy service that defers initialization', () => {
        let initialized = false
        testContainer.registerLazy('lazyService', () => {
          initialized = true
          return { value: 'lazy' }
        })

        expect(initialized).toBe(false)
        expect(testContainer.has('lazyService')).toBe(true)

        const resolved = testContainer.resolve<{ value: string }>('lazyService')

        expect(initialized).toBe(true)
        expect(resolved.value).toBe('lazy')
      })

      it('should only initialize lazy service once (singleton behavior)', () => {
        let callCount = 0
        testContainer.registerLazy('lazyService', () => {
          callCount++
          return { id: callCount }
        })

        const first = testContainer.resolve<{ id: number }>('lazyService')
        const second = testContainer.resolve<{ id: number }>('lazyService')

        expect(first).toBe(second)
        expect(callCount).toBe(1)
      })
    })
  })

  describe('Service Resolution', () => {
    it('should resolve a service created by factory', () => {
      const factory = () => ({ value: 42 })
      testContainer.register('myService', { factory })

      const resolved = testContainer.resolve<{ value: number }>('myService')

      expect(resolved.value).toBe(42)
    })

    it('should resolve a service created by class instantiation', () => {
      class MyService {
        value = 'from-class'
        getValue() {
          return this.value
        }
      }
      testContainer.register('myService', { class: MyService })

      const resolved = testContainer.resolve<MyService>('myService')

      expect(resolved.value).toBe('from-class')
      expect(resolved.getValue()).toBe('from-class')
    })

    it('should resolve a pre-created instance', () => {
      const instance = { value: 'pre-created', nested: { data: true } }
      testContainer.register('myService', { instance })

      const resolved = testContainer.resolve<typeof instance>('myService')

      expect(resolved).toBe(instance)
      expect(resolved.value).toBe('pre-created')
      expect(resolved.nested.data).toBe(true)
    })

    it('should throw ServiceResolutionError for unregistered service', () => {
      expect(() => {
        testContainer.resolve('nonexistent')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        testContainer.resolve('nonexistent')
      }).toThrow("Failed to resolve service 'nonexistent': Service not registered")
    })

    it('should include service name in resolution error', () => {
      try {
        testContainer.resolve('myMissingService')
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(ServiceResolutionError)
        expect((error as ServiceResolutionError).serviceName).toBe('myMissingService')
      }
    })
  })

  describe('Singleton Behavior', () => {
    it('should return same instance for singleton services (default)', () => {
      let instanceCount = 0
      class CountedService {
        id: number
        constructor() {
          instanceCount++
          this.id = instanceCount
        }
      }
      testContainer.register('service', { class: CountedService })

      const first = testContainer.resolve<CountedService>('service')
      const second = testContainer.resolve<CountedService>('service')
      const third = testContainer.resolve<CountedService>('service')

      expect(first).toBe(second)
      expect(second).toBe(third)
      expect(instanceCount).toBe(1)
    })

    it('should return same instance for explicitly marked singleton', () => {
      let callCount = 0
      const factory = () => {
        callCount++
        return { call: callCount }
      }
      testContainer.register('service', { factory, singleton: true })

      const first = testContainer.resolve<{ call: number }>('service')
      const second = testContainer.resolve<{ call: number }>('service')

      expect(first).toBe(second)
      expect(callCount).toBe(1)
    })

    it('should create new instance for transient services', () => {
      let callCount = 0
      const factory = () => {
        callCount++
        return { call: callCount }
      }
      testContainer.register('service', { factory, singleton: false })

      const first = testContainer.resolve<{ call: number }>('service')
      const second = testContainer.resolve<{ call: number }>('service')
      const third = testContainer.resolve<{ call: number }>('service')

      expect(first).not.toBe(second)
      expect(second).not.toBe(third)
      expect(callCount).toBe(3)
      expect(first.call).toBe(1)
      expect(second.call).toBe(2)
      expect(third.call).toBe(3)
    })

    it('should cache instance immediately when registered with instance', () => {
      const instance = { value: 'direct' }
      testContainer.register('service', { instance })

      // Even without explicit singleton: true, instances should be cached
      const first = testContainer.resolve<typeof instance>('service')
      const second = testContainer.resolve<typeof instance>('service')

      expect(first).toBe(instance)
      expect(second).toBe(instance)
    })
  })

  describe('Container Lifecycle', () => {
    it('should check if service exists with has()', () => {
      testContainer.register('exists', { instance: {} })

      expect(testContainer.has('exists')).toBe(true)
      expect(testContainer.has('notExists')).toBe(false)
    })

    it('should clear all registrations', () => {
      testContainer.register('service1', { instance: {} })
      testContainer.register('service2', { instance: {} })
      testContainer.register('service3', { instance: {} })

      expect(testContainer.has('service1')).toBe(true)
      expect(testContainer.has('service2')).toBe(true)
      expect(testContainer.has('service3')).toBe(true)

      testContainer.clear()

      expect(testContainer.has('service1')).toBe(false)
      expect(testContainer.has('service2')).toBe(false)
      expect(testContainer.has('service3')).toBe(false)
    })

    it('should clear cached instances on clear()', () => {
      let callCount = 0
      const factory = () => {
        callCount++
        return { call: callCount }
      }
      testContainer.register('service', { factory, singleton: true })

      testContainer.resolve('service')
      expect(callCount).toBe(1)

      testContainer.clear()

      // After clear, service is no longer registered
      expect(testContainer.has('service')).toBe(false)
    })

    it('should unregister a specific service', () => {
      testContainer.register('keep', { instance: {} })
      testContainer.register('remove', { instance: {} })

      const removed = testContainer.unregister('remove')

      expect(removed).toBe(true)
      expect(testContainer.has('keep')).toBe(true)
      expect(testContainer.has('remove')).toBe(false)
    })

    it('should return false when unregistering non-existent service', () => {
      const removed = testContainer.unregister('nonexistent')

      expect(removed).toBe(false)
    })

    it('should list all registered services', () => {
      testContainer.register('alpha', { instance: {} })
      testContainer.register('beta', { instance: {} })
      testContainer.register('gamma', { instance: {} })

      const services = testContainer.getRegisteredServices()

      expect(services).toContain('alpha')
      expect(services).toContain('beta')
      expect(services).toContain('gamma')
      expect(services.length).toBe(3)
    })

    it('should return empty array when no services registered', () => {
      const services = testContainer.getRegisteredServices()

      expect(services).toEqual([])
    })
  })

  describe('Error Handling', () => {
    it('should wrap factory errors in ServiceResolutionError', () => {
      const factory = () => {
        throw new Error('Factory failed')
      }
      testContainer.register('failing', { factory })

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow('Factory failed')
    })

    it('should wrap class instantiation errors in ServiceResolutionError', () => {
      class FailingService {
        constructor() {
          throw new Error('Constructor failed')
        }
      }
      testContainer.register('failing', { class: FailingService })

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow('Constructor failed')
    })

    it('should handle non-Error throws in factory', () => {
      const factory = () => {
        throw 'string error'
      }
      testContainer.register('failing', { factory })

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        testContainer.resolve('failing')
      }).toThrow('string error')
    })
  })

  describe('Type Safety', () => {
    it('should preserve type information through resolution', () => {
      interface UserService {
        getUser(id: string): { id: string; name: string }
      }

      const userService: UserService = {
        getUser: (id: string) => ({ id, name: 'Test User' }),
      }

      testContainer.register<UserService>('userService', { instance: userService })

      const resolved = testContainer.resolve<UserService>('userService')
      const user = resolved.getUser('123')

      expect(user.id).toBe('123')
      expect(user.name).toBe('Test User')
    })

    it('should work with generic factories', () => {
      function createRepository<T>(): { items: T[] } {
        return { items: [] }
      }

      testContainer.register('stringRepo', {
        factory: () => createRepository<string>(),
      })

      const repo = testContainer.resolve<{ items: string[] }>('stringRepo')
      repo.items.push('test')

      expect(repo.items).toContain('test')
    })
  })

  describe('Complex Service Scenarios', () => {
    it('should support services that depend on other services', () => {
      // Register dependencies
      testContainer.register('config', {
        instance: { apiUrl: 'https://api.example.com' },
      })

      testContainer.register('httpClient', {
        factory: () => {
          const config = testContainer.resolve<{ apiUrl: string }>('config')
          return {
            baseUrl: config.apiUrl,
            get: (path: string) => `${config.apiUrl}${path}`,
          }
        },
      })

      testContainer.register('userService', {
        factory: () => {
          const http = testContainer.resolve<{ baseUrl: string; get: (p: string) => string }>(
            'httpClient'
          )
          return {
            getUserUrl: () => http.get('/users'),
          }
        },
      })

      const userService = testContainer.resolve<{ getUserUrl: () => string }>('userService')

      expect(userService.getUserUrl()).toBe('https://api.example.com/users')
    })

    it('should allow undefined as valid instance value', () => {
      testContainer.register('nullable', { instance: undefined })

      expect(testContainer.has('nullable')).toBe(true)
      // Resolving undefined should work
      const resolved = testContainer.resolve('nullable')
      expect(resolved).toBeUndefined()
    })

    it('should allow null as valid instance value', () => {
      testContainer.register('nullable', { instance: null })

      expect(testContainer.has('nullable')).toBe(true)
      const resolved = testContainer.resolve('nullable')
      expect(resolved).toBeNull()
    })

    it('should allow false and 0 as valid instance values', () => {
      testContainer.register('boolFalse', { instance: false })
      testContainer.register('numZero', { instance: 0 })

      expect(testContainer.resolve('boolFalse')).toBe(false)
      expect(testContainer.resolve('numZero')).toBe(0)
    })
  })
})

describe('Default Container Instance', () => {
  afterEach(() => {
    container.clear()
  })

  it('should export a default container instance', () => {
    expect(container).toBeInstanceOf(Container)
  })

  it('should be usable for application-wide dependency injection', () => {
    container.register('globalService', {
      instance: { name: 'Global Service' },
    })

    const resolved = container.resolve<{ name: string }>('globalService')

    expect(resolved.name).toBe('Global Service')
  })

  it('should maintain state across multiple resolve calls', () => {
    let counter = 0
    container.register('counter', {
      factory: () => ++counter,
      singleton: true,
    })

    const first = container.resolve<number>('counter')
    const second = container.resolve<number>('counter')

    expect(first).toBe(1)
    expect(second).toBe(1)
  })
})

describe('ServiceResolutionError', () => {
  it('should have correct name property', () => {
    const error = new ServiceResolutionError('test', 'message')

    expect(error.name).toBe('ServiceResolutionError')
  })

  it('should include service name in error', () => {
    const error = new ServiceResolutionError('myService', 'not found')

    expect(error.serviceName).toBe('myService')
    expect(error.message).toContain('myService')
    expect(error.message).toContain('not found')
  })

  it('should be instanceof Error', () => {
    const error = new ServiceResolutionError('test', 'message')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(ServiceResolutionError)
  })
})

describe('Scoped Lifetime', () => {
  let testContainer: Container

  beforeEach(() => {
    testContainer = new Container()
  })

  afterEach(() => {
    testContainer.clear()
  })

  describe('Scope Creation', () => {
    it('should create a scope from container', () => {
      const scope = testContainer.createScope()

      expect(scope).toBeInstanceOf(Scope)
    })

    it('should create independent scopes', () => {
      const scope1 = testContainer.createScope()
      const scope2 = testContainer.createScope()

      expect(scope1).not.toBe(scope2)
    })
  })

  describe('Scoped Service Resolution', () => {
    it('should return same instance within a scope', () => {
      let instanceCount = 0
      testContainer.register('scoped', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const scope = testContainer.createScope()
      const first = scope.resolve<{ id: number }>('scoped')
      const second = scope.resolve<{ id: number }>('scoped')
      const third = scope.resolve<{ id: number }>('scoped')

      expect(first).toBe(second)
      expect(second).toBe(third)
      expect(instanceCount).toBe(1)
      scope.dispose()
    })

    it('should return different instances in different scopes', () => {
      let instanceCount = 0
      testContainer.register('scoped', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const scope1 = testContainer.createScope()
      const scope2 = testContainer.createScope()

      const fromScope1 = scope1.resolve<{ id: number }>('scoped')
      const fromScope2 = scope2.resolve<{ id: number }>('scoped')

      expect(fromScope1).not.toBe(fromScope2)
      expect(fromScope1.id).toBe(1)
      expect(fromScope2.id).toBe(2)
      expect(instanceCount).toBe(2)

      scope1.dispose()
      scope2.dispose()
    })

    it('should resolve singleton services from parent container', () => {
      let instanceCount = 0
      testContainer.register('singleton', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'singleton',
      })

      const scope1 = testContainer.createScope()
      const scope2 = testContainer.createScope()

      const fromContainer = testContainer.resolve<{ id: number }>('singleton')
      const fromScope1 = scope1.resolve<{ id: number }>('singleton')
      const fromScope2 = scope2.resolve<{ id: number }>('singleton')

      expect(fromContainer).toBe(fromScope1)
      expect(fromScope1).toBe(fromScope2)
      expect(instanceCount).toBe(1)

      scope1.dispose()
      scope2.dispose()
    })

    it('should create new instance for transient services every time', () => {
      let instanceCount = 0
      testContainer.register('transient', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'transient',
      })

      const scope = testContainer.createScope()

      const first = scope.resolve<{ id: number }>('transient')
      const second = scope.resolve<{ id: number }>('transient')
      const third = scope.resolve<{ id: number }>('transient')

      expect(first).not.toBe(second)
      expect(second).not.toBe(third)
      expect(first.id).toBe(1)
      expect(second.id).toBe(2)
      expect(third.id).toBe(3)
      expect(instanceCount).toBe(3)

      scope.dispose()
    })

    it('should resolve scoped services with class registration', () => {
      class ScopedService {
        static instanceCount = 0
        id: number
        constructor() {
          ScopedService.instanceCount++
          this.id = ScopedService.instanceCount
        }
      }
      ScopedService.instanceCount = 0

      testContainer.register('scopedClass', {
        class: ScopedService,
        lifetime: 'scoped',
      })

      const scope = testContainer.createScope()
      const first = scope.resolve<ScopedService>('scopedClass')
      const second = scope.resolve<ScopedService>('scopedClass')

      expect(first).toBe(second)
      expect(ScopedService.instanceCount).toBe(1)

      scope.dispose()
    })
  })

  describe('Scope Disposal', () => {
    it('should throw ScopeDisposedError when resolving from disposed scope', () => {
      testContainer.register('service', {
        factory: () => ({ value: 1 }),
        lifetime: 'scoped',
      })

      const scope = testContainer.createScope()
      scope.dispose()

      expect(() => {
        scope.resolve('service')
      }).toThrow(ScopeDisposedError)
    })

    it('should report isDisposed correctly', () => {
      const scope = testContainer.createScope()

      expect(scope.isDisposed).toBe(false)

      scope.dispose()

      expect(scope.isDisposed).toBe(true)
    })

    it('should clear scoped instances on dispose', () => {
      let instanceCount = 0
      testContainer.register('scoped', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      const scope1 = testContainer.createScope()
      scope1.resolve('scoped')
      expect(instanceCount).toBe(1)

      scope1.dispose()

      // New scope should create new instance
      const scope2 = testContainer.createScope()
      const instance = scope2.resolve<{ id: number }>('scoped')
      expect(instance.id).toBe(2)
      expect(instanceCount).toBe(2)

      scope2.dispose()
    })

    it('should allow multiple dispose calls without error', () => {
      const scope = testContainer.createScope()

      expect(() => {
        scope.dispose()
        scope.dispose()
        scope.dispose()
      }).not.toThrow()
    })
  })

  describe('Scope has() method', () => {
    it('should check if service exists in parent container', () => {
      testContainer.register('existing', { instance: {} })

      const scope = testContainer.createScope()

      expect(scope.has('existing')).toBe(true)
      expect(scope.has('nonexistent')).toBe(false)

      scope.dispose()
    })
  })

  describe('Scope Error Handling', () => {
    it('should throw ServiceResolutionError for unregistered service', () => {
      const scope = testContainer.createScope()

      expect(() => {
        scope.resolve('unregistered')
      }).toThrow(ServiceResolutionError)

      scope.dispose()
    })

    it('should wrap factory errors in ServiceResolutionError', () => {
      testContainer.register('failing', {
        factory: () => {
          throw new Error('Factory failed')
        },
        lifetime: 'scoped',
      })

      const scope = testContainer.createScope()

      expect(() => {
        scope.resolve('failing')
      }).toThrow(ServiceResolutionError)

      expect(() => {
        scope.resolve('failing')
      }).toThrow('Factory failed')

      scope.dispose()
    })
  })

  describe('Container resolving scoped services directly', () => {
    it('should create new instance each time when resolving scoped service from container', () => {
      let instanceCount = 0
      testContainer.register('scoped', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'scoped',
      })

      // Resolving directly from container (not scope) should behave like transient
      const first = testContainer.resolve<{ id: number }>('scoped')
      const second = testContainer.resolve<{ id: number }>('scoped')

      expect(first).not.toBe(second)
      expect(first.id).toBe(1)
      expect(second.id).toBe(2)
    })
  })

  describe('Lifetime property vs singleton property', () => {
    it('should prefer lifetime property over singleton property', () => {
      let instanceCount = 0
      testContainer.register('service', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        lifetime: 'transient',
        singleton: true, // This should be ignored when lifetime is set
      })

      const first = testContainer.resolve<{ id: number }>('service')
      const second = testContainer.resolve<{ id: number }>('service')

      expect(first).not.toBe(second)
      expect(instanceCount).toBe(2)
    })

    it('should fall back to singleton property when lifetime is not set', () => {
      let instanceCount = 0
      testContainer.register('service', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
        singleton: false,
      })

      const first = testContainer.resolve<{ id: number }>('service')
      const second = testContainer.resolve<{ id: number }>('service')

      expect(first).not.toBe(second)
      expect(instanceCount).toBe(2)
    })

    it('should default to singleton when neither is set', () => {
      let instanceCount = 0
      testContainer.register('service', {
        factory: () => {
          instanceCount++
          return { id: instanceCount }
        },
      })

      const first = testContainer.resolve<{ id: number }>('service')
      const second = testContainer.resolve<{ id: number }>('service')

      expect(first).toBe(second)
      expect(instanceCount).toBe(1)
    })
  })

  describe('getDescriptor method', () => {
    it('should return descriptor for registered service', () => {
      const factory = () => ({ value: 42 })
      testContainer.register('service', { factory, lifetime: 'scoped' })

      const descriptor = testContainer.getDescriptor('service')

      expect(descriptor).toBeDefined()
      expect(descriptor?.factory).toBe(factory)
      expect(descriptor?.lifetime).toBe('scoped')
    })

    it('should return undefined for unregistered service', () => {
      const descriptor = testContainer.getDescriptor('nonexistent')

      expect(descriptor).toBeUndefined()
    })
  })

  describe('Mixed lifetime scenarios', () => {
    it('should handle mixed lifetimes correctly', () => {
      let singletonCount = 0
      let scopedCount = 0
      let transientCount = 0

      testContainer.register('singleton', {
        factory: () => ({ type: 'singleton', id: ++singletonCount }),
        lifetime: 'singleton',
      })

      testContainer.register('scoped', {
        factory: () => ({ type: 'scoped', id: ++scopedCount }),
        lifetime: 'scoped',
      })

      testContainer.register('transient', {
        factory: () => ({ type: 'transient', id: ++transientCount }),
        lifetime: 'transient',
      })

      const scope1 = testContainer.createScope()
      const scope2 = testContainer.createScope()

      // Resolve all from scope1
      const s1_singleton = scope1.resolve<{ id: number }>('singleton')
      const s1_scoped = scope1.resolve<{ id: number }>('scoped')
      const s1_transient1 = scope1.resolve<{ id: number }>('transient')
      const s1_transient2 = scope1.resolve<{ id: number }>('transient')

      // Resolve all from scope2
      const s2_singleton = scope2.resolve<{ id: number }>('singleton')
      const s2_scoped = scope2.resolve<{ id: number }>('scoped')
      const s2_transient1 = scope2.resolve<{ id: number }>('transient')

      // Singleton should be same across scopes
      expect(s1_singleton).toBe(s2_singleton)
      expect(singletonCount).toBe(1)

      // Scoped should be different between scopes
      expect(s1_scoped).not.toBe(s2_scoped)
      expect(scopedCount).toBe(2)

      // Transient should be different every time
      expect(s1_transient1).not.toBe(s1_transient2)
      expect(s1_transient1).not.toBe(s2_transient1)
      expect(transientCount).toBe(3)

      scope1.dispose()
      scope2.dispose()
    })
  })
})

describe('ScopeDisposedError', () => {
  it('should have correct name property', () => {
    const error = new ScopeDisposedError()

    expect(error.name).toBe('ScopeDisposedError')
  })

  it('should have correct message', () => {
    const error = new ScopeDisposedError()

    expect(error.message).toBe('Cannot resolve services from a disposed scope')
  })

  it('should be instanceof Error', () => {
    const error = new ScopeDisposedError()

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(ScopeDisposedError)
  })
})

describe('Service Health Checks', () => {
  let testContainer: Container

  beforeEach(() => {
    testContainer = new Container()
  })

  afterEach(() => {
    testContainer.clear()
  })

  describe('checkHealth', () => {
    it('should return healthy for services without healthCheck', async () => {
      testContainer.register('noHealthCheck', { instance: { value: 42 } })

      const result = await testContainer.checkHealth('noHealthCheck')

      expect(result.healthy).toBe(true)
      expect(result.service).toBe('noHealthCheck')
      expect(result.message).toBe('No health check configured')
      expect(result.latencyMs).toBeUndefined()
    })

    it('should return healthy for sync healthCheck returning true', async () => {
      testContainer.register('syncHealthy', {
        instance: { value: 'test' },
        healthCheck: () => true,
      })

      const result = await testContainer.checkHealth('syncHealthy')

      expect(result.healthy).toBe(true)
      expect(result.service).toBe('syncHealthy')
      expect(result.latencyMs).toBeDefined()
      expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    })

    it('should return unhealthy for sync healthCheck returning false', async () => {
      testContainer.register('syncUnhealthy', {
        instance: { value: 'test' },
        healthCheck: () => false,
      })

      const result = await testContainer.checkHealth('syncUnhealthy')

      expect(result.healthy).toBe(false)
      expect(result.service).toBe('syncUnhealthy')
      expect(result.message).toBe('Health check returned false')
      expect(result.latencyMs).toBeDefined()
    })

    it('should return healthy for async healthCheck returning true', async () => {
      testContainer.register('asyncHealthy', {
        instance: { value: 'test' },
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, 10))
          return true
        },
      })

      const result = await testContainer.checkHealth('asyncHealthy')

      expect(result.healthy).toBe(true)
      expect(result.service).toBe('asyncHealthy')
      expect(result.latencyMs).toBeDefined()
      expect(result.latencyMs).toBeGreaterThanOrEqual(10)
    })

    it('should return unhealthy for async healthCheck returning false', async () => {
      testContainer.register('asyncUnhealthy', {
        instance: { value: 'test' },
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5))
          return false
        },
      })

      const result = await testContainer.checkHealth('asyncUnhealthy')

      expect(result.healthy).toBe(false)
      expect(result.service).toBe('asyncUnhealthy')
      expect(result.message).toBe('Health check returned false')
      expect(result.latencyMs).toBeGreaterThanOrEqual(5)
    })

    it('should return unhealthy when healthCheck throws sync error', async () => {
      testContainer.register('throwsSync', {
        instance: { value: 'test' },
        healthCheck: () => {
          throw new Error('Connection refused')
        },
      })

      const result = await testContainer.checkHealth('throwsSync')

      expect(result.healthy).toBe(false)
      expect(result.service).toBe('throwsSync')
      expect(result.message).toBe('Connection refused')
      expect(result.latencyMs).toBeDefined()
    })

    it('should return unhealthy when healthCheck throws async error', async () => {
      testContainer.register('throwsAsync', {
        instance: { value: 'test' },
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, 10))
          throw new Error('Timeout exceeded')
        },
      })

      const result = await testContainer.checkHealth('throwsAsync')

      expect(result.healthy).toBe(false)
      expect(result.service).toBe('throwsAsync')
      expect(result.message).toBe('Timeout exceeded')
      // Allow some timer imprecision
      expect(result.latencyMs).toBeGreaterThanOrEqual(5)
    })

    it('should handle non-Error throws in healthCheck', async () => {
      testContainer.register('throwsString', {
        instance: { value: 'test' },
        healthCheck: () => {
          throw 'string error'
        },
      })

      const result = await testContainer.checkHealth('throwsString')

      expect(result.healthy).toBe(false)
      expect(result.message).toBe('string error')
    })

    it('should throw ServiceResolutionError for unregistered service', async () => {
      await expect(testContainer.checkHealth('nonexistent')).rejects.toThrow(ServiceResolutionError)
      await expect(testContainer.checkHealth('nonexistent')).rejects.toThrow(
        "Failed to resolve service 'nonexistent': Service not registered"
      )
    })

    it('should measure latency correctly', async () => {
      const delay = 50
      testContainer.register('delayed', {
        instance: { value: 'test' },
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, delay))
          return true
        },
      })

      const result = await testContainer.checkHealth('delayed')

      expect(result.latencyMs).toBeDefined()
      // Use a small tolerance for timer imprecision
      expect(result.latencyMs!).toBeGreaterThanOrEqual(delay - 5)
      expect(result.latencyMs!).toBeLessThan(delay + 100) // reasonable upper bound
    })
  })

  describe('checkAllHealth', () => {
    it('should return empty array when no services registered', async () => {
      const results = await testContainer.checkAllHealth()

      expect(results).toEqual([])
    })

    it('should check health of all registered services', async () => {
      testContainer.register('service1', { instance: { name: 'one' } })
      testContainer.register('service2', { instance: { name: 'two' } })
      testContainer.register('service3', { instance: { name: 'three' } })

      const results = await testContainer.checkAllHealth()

      expect(results).toHaveLength(3)
      expect(results.every((r) => r.healthy)).toBe(true)
      expect(results.map((r) => r.service).sort()).toEqual(['service1', 'service2', 'service3'])
    })

    it('should handle mixed healthy and unhealthy services', async () => {
      testContainer.register('healthy1', {
        instance: { value: 1 },
        healthCheck: () => true,
      })
      testContainer.register('unhealthy', {
        instance: { value: 2 },
        healthCheck: () => false,
      })
      testContainer.register('healthy2', {
        instance: { value: 3 },
        healthCheck: () => true,
      })
      testContainer.register('noCheck', { instance: { value: 4 } })

      const results = await testContainer.checkAllHealth()

      expect(results).toHaveLength(4)

      const healthyResults = results.filter((r) => r.healthy)
      const unhealthyResults = results.filter((r) => !r.healthy)

      expect(healthyResults).toHaveLength(3)
      expect(unhealthyResults).toHaveLength(1)
      expect(unhealthyResults[0].service).toBe('unhealthy')
    })

    it('should run health checks in parallel', async () => {
      const startTime = performance.now()
      const delay = 50

      testContainer.register('slow1', {
        instance: {},
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, delay))
          return true
        },
      })
      testContainer.register('slow2', {
        instance: {},
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, delay))
          return true
        },
      })
      testContainer.register('slow3', {
        instance: {},
        healthCheck: async () => {
          await new Promise((resolve) => setTimeout(resolve, delay))
          return true
        },
      })

      const results = await testContainer.checkAllHealth()
      const elapsed = performance.now() - startTime

      expect(results).toHaveLength(3)
      expect(results.every((r) => r.healthy)).toBe(true)
      // If run in parallel, should take ~50ms, not ~150ms
      expect(elapsed).toBeLessThan(delay * 2)
    })

    it('should continue checking other services when one throws', async () => {
      testContainer.register('healthy', {
        instance: {},
        healthCheck: () => true,
      })
      testContainer.register('throws', {
        instance: {},
        healthCheck: () => {
          throw new Error('Service crashed')
        },
      })
      testContainer.register('alsoHealthy', {
        instance: {},
        healthCheck: () => true,
      })

      const results = await testContainer.checkAllHealth()

      expect(results).toHaveLength(3)
      expect(results.filter((r) => r.healthy)).toHaveLength(2)
      expect(results.filter((r) => !r.healthy)).toHaveLength(1)

      const unhealthy = results.find((r) => r.service === 'throws')
      expect(unhealthy?.healthy).toBe(false)
      expect(unhealthy?.message).toBe('Service crashed')
    })

    it('should return results in consistent order', async () => {
      // Register in specific order
      testContainer.register('alpha', { instance: {} })
      testContainer.register('beta', { instance: {} })
      testContainer.register('gamma', { instance: {} })

      const results1 = await testContainer.checkAllHealth()
      const results2 = await testContainer.checkAllHealth()

      const order1 = results1.map((r) => r.service)
      const order2 = results2.map((r) => r.service)

      expect(order1).toEqual(order2)
    })
  })

  describe('healthCheck with factory services', () => {
    it('should support healthCheck with factory-based services', async () => {
      let isHealthy = true
      testContainer.register('factoryService', {
        factory: () => ({ value: 'factory' }),
        healthCheck: () => isHealthy,
      })

      const result1 = await testContainer.checkHealth('factoryService')
      expect(result1.healthy).toBe(true)

      isHealthy = false
      const result2 = await testContainer.checkHealth('factoryService')
      expect(result2.healthy).toBe(false)
    })

    it('should support healthCheck with class-based services', async () => {
      class TestService {
        static healthy = true
      }

      testContainer.register('classService', {
        class: TestService,
        healthCheck: () => TestService.healthy,
      })

      const result1 = await testContainer.checkHealth('classService')
      expect(result1.healthy).toBe(true)

      TestService.healthy = false
      const result2 = await testContainer.checkHealth('classService')
      expect(result2.healthy).toBe(false)
    })
  })

  describe('HealthCheckResult interface', () => {
    it('should have all expected properties', async () => {
      testContainer.register('service', {
        instance: {},
        healthCheck: () => true,
      })

      const result: HealthCheckResult = await testContainer.checkHealth('service')

      // Verify interface shape
      expect('healthy' in result).toBe(true)
      expect('service' in result).toBe(true)
      expect(typeof result.healthy).toBe('boolean')
      expect(typeof result.service).toBe('string')
    })

    it('should include latencyMs for services with healthCheck', async () => {
      testContainer.register('withCheck', {
        instance: {},
        healthCheck: () => true,
      })

      const result = await testContainer.checkHealth('withCheck')

      expect(result.latencyMs).toBeDefined()
      expect(typeof result.latencyMs).toBe('number')
    })

    it('should not include latencyMs for services without healthCheck', async () => {
      testContainer.register('withoutCheck', { instance: {} })

      const result = await testContainer.checkHealth('withoutCheck')

      expect(result.latencyMs).toBeUndefined()
    })
  })
})
