/**
 * @fileoverview Tests for Decorator-based DI Registration
 *
 * Issue: firebase-xr6w - REFACTOR: DI - Add decorator-based registration
 *
 * These tests verify the decorator functionality including:
 * - @Injectable decorator with lifetime options
 * - @Inject decorator for constructor parameter injection
 * - Metadata storage and retrieval
 * - Auto-registration of decorated classes
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { Container } from '../../src/infra/container.js'
import {
  Injectable,
  Inject,
  getInjectableMetadata,
  getInjectMetadata,
  registerClass,
  registerDecorated,
  isInjectable,
  INJECTABLE_METADATA,
  INJECT_METADATA,
  type InjectableMetadata,
} from '../../src/infra/decorators.js'

describe('decorator-based DI registration', () => {
  let container: Container

  beforeEach(() => {
    container = new Container()
  })

  afterEach(() => {
    container.clear()
  })

  describe('@Injectable decorator', () => {
    it('should add metadata with default singleton lifetime', () => {
      @Injectable()
      class TestService {}

      const metadata = getInjectableMetadata(TestService)

      expect(metadata).toBeDefined()
      expect(metadata?.lifetime).toBe('singleton')
      expect(metadata?.name).toBeUndefined()
    })

    it('should support transient lifetime option', () => {
      @Injectable({ lifetime: 'transient' })
      class TransientService {}

      const metadata = getInjectableMetadata(TransientService)

      expect(metadata?.lifetime).toBe('transient')
    })

    it('should support scoped lifetime option', () => {
      @Injectable({ lifetime: 'scoped' })
      class ScopedService {}

      const metadata = getInjectableMetadata(ScopedService)

      expect(metadata?.lifetime).toBe('scoped')
    })

    it('should support custom service name', () => {
      @Injectable({ name: 'customServiceName' })
      class MyService {}

      const metadata = getInjectableMetadata(MyService)

      expect(metadata?.name).toBe('customServiceName')
    })

    it('should support both lifetime and name options', () => {
      @Injectable({ lifetime: 'transient', name: 'myTransientService' })
      class MyService {}

      const metadata = getInjectableMetadata(MyService)

      expect(metadata?.lifetime).toBe('transient')
      expect(metadata?.name).toBe('myTransientService')
    })

    it('should store metadata on class using Symbol key', () => {
      @Injectable()
      class TestService {}

      expect(INJECTABLE_METADATA in TestService).toBe(true)
      expect((TestService as any)[INJECTABLE_METADATA]).toBeDefined()
    })
  })

  describe('@Inject decorator', () => {
    it('should add injection metadata for single parameter', () => {
      @Injectable()
      class ServiceWithDependency {
        constructor(@Inject('logger') private logger: any) {}
      }

      const metadata = getInjectMetadata(ServiceWithDependency)

      expect(metadata).toBeDefined()
      expect(metadata?.get(0)).toBe('logger')
    })

    it('should add injection metadata for multiple parameters', () => {
      @Injectable()
      class ServiceWithMultipleDeps {
        constructor(
          @Inject('database') private db: any,
          @Inject('logger') private logger: any,
          @Inject('cache') private cache: any
        ) {}
      }

      const metadata = getInjectMetadata(ServiceWithMultipleDeps)

      expect(metadata).toBeDefined()
      expect(metadata?.get(0)).toBe('database')
      expect(metadata?.get(1)).toBe('logger')
      expect(metadata?.get(2)).toBe('cache')
    })

    it('should store metadata on class using Symbol key', () => {
      @Injectable()
      class TestService {
        constructor(@Inject('dep') dep: any) {}
      }

      expect(INJECT_METADATA in TestService).toBe(true)
      expect((TestService as any)[INJECT_METADATA]).toBeInstanceOf(Map)
    })
  })

  describe('getInjectableMetadata', () => {
    it('should return metadata for decorated class', () => {
      @Injectable({ lifetime: 'transient' })
      class DecoratedClass {}

      const metadata = getInjectableMetadata(DecoratedClass)

      expect(metadata).toEqual({
        lifetime: 'transient',
        name: undefined,
      })
    })

    it('should return undefined for non-decorated class', () => {
      class PlainClass {}

      const metadata = getInjectableMetadata(PlainClass)

      expect(metadata).toBeUndefined()
    })

    it('should return undefined for non-function values', () => {
      expect(getInjectableMetadata(null)).toBeUndefined()
      expect(getInjectableMetadata(undefined)).toBeUndefined()
      expect(getInjectableMetadata({})).toBeUndefined()
      expect(getInjectableMetadata('string')).toBeUndefined()
      expect(getInjectableMetadata(42)).toBeUndefined()
    })
  })

  describe('getInjectMetadata', () => {
    it('should return metadata for class with @Inject decorators', () => {
      @Injectable()
      class ServiceWithInjections {
        constructor(
          @Inject('serviceA') a: any,
          @Inject('serviceB') b: any
        ) {}
      }

      const metadata = getInjectMetadata(ServiceWithInjections)

      expect(metadata).toBeInstanceOf(Map)
      expect(metadata?.size).toBe(2)
    })

    it('should return undefined for class without @Inject decorators', () => {
      @Injectable()
      class ServiceWithoutInjections {}

      const metadata = getInjectMetadata(ServiceWithoutInjections)

      expect(metadata).toBeUndefined()
    })

    it('should return undefined for non-function values', () => {
      expect(getInjectMetadata(null)).toBeUndefined()
      expect(getInjectMetadata(undefined)).toBeUndefined()
      expect(getInjectMetadata({})).toBeUndefined()
    })
  })

  describe('isInjectable', () => {
    it('should return true for decorated class', () => {
      @Injectable()
      class DecoratedClass {}

      expect(isInjectable(DecoratedClass)).toBe(true)
    })

    it('should return false for non-decorated class', () => {
      class PlainClass {}

      expect(isInjectable(PlainClass)).toBe(false)
    })

    it('should return false for non-class values', () => {
      expect(isInjectable(null)).toBe(false)
      expect(isInjectable(undefined)).toBe(false)
      expect(isInjectable({})).toBe(false)
      expect(isInjectable(() => {})).toBe(false)
    })
  })

  describe('registerClass', () => {
    it('should register decorated class with container', () => {
      @Injectable()
      class MyService {
        getValue() {
          return 42
        }
      }

      registerClass(container, MyService)

      expect(container.has('MyService')).toBe(true)
      const instance = container.resolve<MyService>('MyService')
      expect(instance.getValue()).toBe(42)
    })

    it('should use custom service name if provided', () => {
      @Injectable({ name: 'customName' })
      class MyService {}

      registerClass(container, MyService)

      expect(container.has('customName')).toBe(true)
      expect(container.has('MyService')).toBe(false)
    })

    it('should respect singleton lifetime', () => {
      @Injectable({ lifetime: 'singleton' })
      class SingletonService {
        id = Math.random()
      }

      registerClass(container, SingletonService)

      const first = container.resolve<SingletonService>('SingletonService')
      const second = container.resolve<SingletonService>('SingletonService')

      expect(first).toBe(second)
    })

    it('should respect transient lifetime', () => {
      @Injectable({ lifetime: 'transient' })
      class TransientService {
        id = Math.random()
      }

      registerClass(container, TransientService)

      const first = container.resolve<TransientService>('TransientService')
      const second = container.resolve<TransientService>('TransientService')

      expect(first).not.toBe(second)
    })

    it('should respect scoped lifetime', () => {
      @Injectable({ lifetime: 'scoped' })
      class ScopedService {
        id = Math.random()
      }

      registerClass(container, ScopedService)

      const scope1 = container.createScope()
      const scope2 = container.createScope()

      const fromScope1a = scope1.resolve<ScopedService>('ScopedService')
      const fromScope1b = scope1.resolve<ScopedService>('ScopedService')
      const fromScope2 = scope2.resolve<ScopedService>('ScopedService')

      expect(fromScope1a).toBe(fromScope1b)
      expect(fromScope1a).not.toBe(fromScope2)

      scope1.dispose()
      scope2.dispose()
    })

    it('should inject dependencies via @Inject decorator', () => {
      // Register dependency first
      container.register('logger', {
        instance: { log: (msg: string) => `logged: ${msg}` },
      })

      @Injectable()
      class ServiceWithDependency {
        constructor(@Inject('logger') private logger: { log: (msg: string) => string }) {}

        doSomething() {
          return this.logger.log('hello')
        }
      }

      registerClass(container, ServiceWithDependency)

      const instance = container.resolve<ServiceWithDependency>('ServiceWithDependency')
      expect(instance.doSomething()).toBe('logged: hello')
    })

    it('should inject multiple dependencies', () => {
      container.register('database', { instance: { query: () => 'db result' } })
      container.register('cache', { instance: { get: () => 'cached' } })

      @Injectable()
      class ComplexService {
        constructor(
          @Inject('database') private db: { query: () => string },
          @Inject('cache') private cache: { get: () => string }
        ) {}

        getData() {
          return `${this.db.query()} - ${this.cache.get()}`
        }
      }

      registerClass(container, ComplexService)

      const instance = container.resolve<ComplexService>('ComplexService')
      expect(instance.getData()).toBe('db result - cached')
    })

    it('should throw error for non-decorated class', () => {
      class PlainClass {}

      expect(() => {
        registerClass(container, PlainClass)
      }).toThrow("Class 'PlainClass' is not decorated with @Injectable")
    })
  })

  describe('registerDecorated', () => {
    it('should register multiple decorated classes', () => {
      @Injectable()
      class ServiceA {}

      @Injectable()
      class ServiceB {}

      @Injectable()
      class ServiceC {}

      registerDecorated(container, [ServiceA, ServiceB, ServiceC])

      expect(container.has('ServiceA')).toBe(true)
      expect(container.has('ServiceB')).toBe(true)
      expect(container.has('ServiceC')).toBe(true)
    })

    it('should register classes with dependencies in correct order', () => {
      @Injectable()
      class LoggerService {
        log(msg: string) {
          return `[LOG] ${msg}`
        }
      }

      @Injectable()
      class UserService {
        constructor(@Inject('LoggerService') private logger: LoggerService) {}

        getUser() {
          return this.logger.log('user fetched')
        }
      }

      // Register in order: dependency first
      registerDecorated(container, [LoggerService, UserService])

      const userService = container.resolve<UserService>('UserService')
      expect(userService.getUser()).toBe('[LOG] user fetched')
    })

    it('should handle empty array', () => {
      expect(() => {
        registerDecorated(container, [])
      }).not.toThrow()

      expect(container.getRegisteredServices()).toEqual([])
    })
  })

  describe('decorator integration scenarios', () => {
    it('should work with complex dependency graph', () => {
      @Injectable()
      class ConfigService {
        get(key: string) {
          return `config:${key}`
        }
      }

      @Injectable()
      class LoggerService {
        constructor(@Inject('ConfigService') private config: ConfigService) {}

        log(msg: string) {
          return `[${this.config.get('logLevel')}] ${msg}`
        }
      }

      @Injectable()
      class DatabaseService {
        constructor(
          @Inject('ConfigService') private config: ConfigService,
          @Inject('LoggerService') private logger: LoggerService
        ) {}

        query(sql: string) {
          const result = this.config.get('dbUrl')
          this.logger.log(`Query: ${sql}`)
          return result
        }
      }

      @Injectable({ lifetime: 'transient' })
      class RequestHandler {
        constructor(
          @Inject('DatabaseService') private db: DatabaseService,
          @Inject('LoggerService') private logger: LoggerService
        ) {}

        handle() {
          const data = this.db.query('SELECT *')
          return this.logger.log(`Handled with data: ${data}`)
        }
      }

      registerDecorated(container, [
        ConfigService,
        LoggerService,
        DatabaseService,
        RequestHandler,
      ])

      const handler1 = container.resolve<RequestHandler>('RequestHandler')
      const handler2 = container.resolve<RequestHandler>('RequestHandler')

      // Transient creates new instances
      expect(handler1).not.toBe(handler2)

      // But they share the same singleton dependencies
      expect(handler1.handle()).toBe('[config:logLevel] Handled with data: config:dbUrl')
    })

    it('should work with scoped services in request-like lifecycle', () => {
      @Injectable({ lifetime: 'scoped' })
      class RequestContext {
        id = Math.random().toString(36).substring(7)
      }

      // RequestLogger must also be scoped to get a fresh context per scope
      @Injectable({ lifetime: 'scoped' })
      class RequestLogger {
        constructor(@Inject('RequestContext') private ctx: RequestContext) {}

        log(msg: string) {
          return `[${this.ctx.id}] ${msg}`
        }
      }

      registerDecorated(container, [RequestContext, RequestLogger])

      // Simulate two requests
      const scope1 = container.createScope()
      const scope2 = container.createScope()

      // Within scope1, same context and logger
      const logger1a = scope1.resolve<RequestLogger>('RequestLogger')
      const logger1b = scope1.resolve<RequestLogger>('RequestLogger')

      // Different scope gets different context and logger
      const logger2 = scope2.resolve<RequestLogger>('RequestLogger')

      const ctx1 = scope1.resolve<RequestContext>('RequestContext')
      const ctx2 = scope2.resolve<RequestContext>('RequestContext')

      // Scoped contexts are different between scopes
      expect(ctx1.id).not.toBe(ctx2.id)

      // Same logger within scope produces same output
      expect(logger1a).toBe(logger1b)
      expect(logger1a.log('test')).toBe(logger1b.log('test'))

      // Different scope has different logger with different context
      expect(logger1a).not.toBe(logger2)
      expect(logger1a.log('test')).not.toBe(logger2.log('test'))

      scope1.dispose()
      scope2.dispose()
    })

    it('should preserve class functionality after decoration', () => {
      @Injectable()
      class Calculator {
        add(a: number, b: number) {
          return a + b
        }

        multiply(a: number, b: number) {
          return a * b
        }
      }

      registerClass(container, Calculator)

      const calc = container.resolve<Calculator>('Calculator')

      expect(calc.add(2, 3)).toBe(5)
      expect(calc.multiply(4, 5)).toBe(20)
      expect(calc instanceof Calculator).toBe(true)
    })

    it('should work with class inheritance', () => {
      @Injectable()
      class BaseService {
        baseMethod() {
          return 'base'
        }
      }

      @Injectable()
      class DerivedService extends BaseService {
        derivedMethod() {
          return 'derived'
        }
      }

      registerDecorated(container, [BaseService, DerivedService])

      const derived = container.resolve<DerivedService>('DerivedService')

      expect(derived.baseMethod()).toBe('base')
      expect(derived.derivedMethod()).toBe('derived')
      expect(derived instanceof DerivedService).toBe(true)
      expect(derived instanceof BaseService).toBe(true)
    })
  })
})
