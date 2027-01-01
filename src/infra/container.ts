/**
 * @fileoverview Dependency Injection Container
 *
 * A lightweight dependency injection container for managing service lifecycles
 * and dependencies. Supports factory functions, class instantiation, and
 * singleton/transient/scoped service lifetimes.
 *
 * Performance optimizations:
 * - Pre-computed lifetime lookup for O(1) resolution decisions
 * - Lazy initialization support via LazyService wrapper
 * - Optional resolution caching for transient services
 * - Optional performance tracking via container-perf.ts
 */

/**
 * Factory function that creates a service instance
 */
export type ServiceFactory<T> = () => T

/**
 * Class constructor that can be instantiated to create a service
 */
export type ServiceClass<T> = new (...args: any[]) => T

/**
 * Service lifetime options:
 * - 'singleton': Single instance shared globally (default)
 * - 'transient': New instance created on every resolve
 * - 'scoped': Single instance per scope, new instance per scope
 */
export type Lifetime = 'singleton' | 'transient' | 'scoped'

/**
 * Internal optimized registration that pre-computes values for fast resolution
 */
interface OptimizedRegistration<T> {
  descriptor: ServiceDescriptor<T>
  lifetime: Lifetime
  hasInstance: boolean
}

/**
 * Result of a service health check
 */
export interface HealthCheckResult {
  /** Whether the service is healthy */
  healthy: boolean
  /** Name of the service that was checked */
  service: string
  /** Optional message describing the health status */
  message?: string
  /** Optional latency of the health check in milliseconds */
  latencyMs?: number
}

/**
 * Descriptor for registering a service with the container
 */
export interface ServiceDescriptor<T> {
  /** Factory function to create the service */
  factory?: ServiceFactory<T>
  /** Class to instantiate for the service */
  class?: ServiceClass<T>
  /** Pre-created instance to use directly */
  instance?: T
  /**
   * Service lifetime (default: 'singleton')
   * @deprecated Use `lifetime` instead
   */
  singleton?: boolean
  /** Service lifetime: 'singleton', 'transient', or 'scoped' (default: 'singleton') */
  lifetime?: Lifetime
  /**
   * Optional health check function for the service
   * Services without a healthCheck are always considered healthy
   * @returns A boolean or Promise<boolean> indicating if the service is healthy
   */
  healthCheck?: () => Promise<boolean> | boolean
}

/**
 * Error thrown when service resolution fails
 */
export class ServiceResolutionError extends Error {
  constructor(
    public readonly serviceName: string,
    message: string
  ) {
    super(`Failed to resolve service '${serviceName}': ${message}`)
    this.name = 'ServiceResolutionError'
  }
}

/**
 * Error thrown when trying to use a disposed scope
 */
export class ScopeDisposedError extends Error {
  constructor() {
    super('Cannot resolve services from a disposed scope')
    this.name = 'ScopeDisposedError'
  }
}

/**
 * Determines the effective lifetime of a service descriptor
 * Supports both the new `lifetime` property and the deprecated `singleton` property
 */
function getLifetime(descriptor: ServiceDescriptor<any>): Lifetime {
  // New lifetime property takes precedence
  if (descriptor.lifetime !== undefined) {
    return descriptor.lifetime
  }
  // Fall back to deprecated singleton boolean
  if (descriptor.singleton === false) {
    return 'transient'
  }
  // Default is singleton
  return 'singleton'
}

/**
 * Lazy service wrapper that defers initialization until first access
 *
 * @example
 * ```typescript
 * const lazyDb = new LazyService(() => new Database(config))
 *
 * // Database is not created yet
 * console.log(lazyDb.isInitialized) // false
 *
 * // First access triggers initialization
 * const db = lazyDb.value
 * console.log(lazyDb.isInitialized) // true
 * ```
 */
export class LazyService<T> {
  private _value: T | undefined
  private _initialized = false

  constructor(private readonly factory: () => T) {}

  /**
   * Get the service instance, initializing it on first access
   */
  get value(): T {
    if (!this._initialized) {
      this._value = this.factory()
      this._initialized = true
    }
    return this._value as T
  }

  /**
   * Check if the service has been initialized
   */
  get isInitialized(): boolean {
    return this._initialized
  }

  /**
   * Force re-initialization on next access
   */
  reset(): void {
    this._value = undefined
    this._initialized = false
  }
}

/**
 * Creates a new instance of a service based on its descriptor
 */
function createInstance<T>(name: string, descriptor: ServiceDescriptor<T>): T {
  try {
    if ('instance' in descriptor) {
      return descriptor.instance as T
    } else if (descriptor.factory) {
      return descriptor.factory()
    } else if (descriptor.class) {
      return new descriptor.class()
    } else {
      throw new ServiceResolutionError(name, 'No factory, class, or instance provided')
    }
  } catch (error) {
    if (error instanceof ServiceResolutionError) {
      throw error
    }
    throw new ServiceResolutionError(
      name,
      `Error during instantiation: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * A scope for resolving scoped services
 *
 * Scoped services are like singletons but limited to the scope's lifetime.
 * Each scope maintains its own cache of scoped service instances.
 * When the scope is disposed, all scoped instances are released.
 *
 * @example
 * ```typescript
 * const container = new Container()
 * container.register('requestContext', {
 *   factory: () => ({ requestId: crypto.randomUUID() }),
 *   lifetime: 'scoped'
 * })
 *
 * // Create a scope for each request
 * const scope = container.createScope()
 *
 * // Within the scope, the same instance is returned
 * const ctx1 = scope.resolve<RequestContext>('requestContext')
 * const ctx2 = scope.resolve<RequestContext>('requestContext')
 * console.log(ctx1 === ctx2) // true
 *
 * // Clean up when done
 * scope.dispose()
 * ```
 */
export class Scope {
  private instances = new Map<string, any>()
  private disposed = false

  constructor(private readonly container: Container) {}

  /**
   * Resolve a service within this scope
   *
   * - Singleton services are resolved from the parent container
   * - Transient services create a new instance each time
   * - Scoped services are cached within this scope
   *
   * @param name - Name of the service to resolve
   * @returns The resolved service instance
   * @throws {ScopeDisposedError} If the scope has been disposed
   * @throws {ServiceResolutionError} If service is not registered or resolution fails
   */
  resolve<T>(name: string): T {
    if (this.disposed) {
      throw new ScopeDisposedError()
    }

    // Use the container's optimized registration lookup
    const registration = this.container.getOptimizedRegistration(name)
    if (!registration) {
      throw new ServiceResolutionError(name, 'Service not registered')
    }

    const { descriptor, lifetime } = registration

    // Singleton services are resolved from the parent container
    if (lifetime === 'singleton') {
      return this.container.resolve<T>(name)
    }

    // Transient services always create a new instance
    if (lifetime === 'transient') {
      return createInstance(name, descriptor)
    }

    // Fast path for scoped services: check cache first
    const cached = this.instances.get(name)
    if (cached !== undefined) {
      return cached as T
    }

    const instance = createInstance<T>(name, descriptor)
    this.instances.set(name, instance)
    return instance
  }

  /**
   * Check if a service is registered in the parent container
   *
   * @param name - Name of the service to check
   * @returns true if the service is registered
   */
  has(name: string): boolean {
    return this.container.has(name)
  }

  /**
   * Dispose of this scope and release all scoped instances
   *
   * After disposal, attempting to resolve services will throw ScopeDisposedError.
   * This should be called when the scope's lifecycle ends (e.g., end of request).
   */
  dispose(): void {
    this.instances.clear()
    this.disposed = true
  }

  /**
   * Check if this scope has been disposed
   */
  get isDisposed(): boolean {
    return this.disposed
  }
}

/**
 * Dependency Injection Container
 *
 * Manages service registration and resolution with support for:
 * - Factory functions
 * - Class instantiation
 * - Pre-created instances
 * - Singleton, transient, and scoped lifetimes
 *
 * @example
 * ```typescript
 * const container = new Container()
 *
 * // Register a singleton factory
 * container.register('logger', { factory: () => new Logger(), lifetime: 'singleton' })
 *
 * // Register a class
 * container.register('userService', { class: UserService })
 *
 * // Register an instance
 * container.register('config', { instance: { apiUrl: 'https://api.example.com' } })
 *
 * // Register a scoped service
 * container.register('requestContext', {
 *   factory: () => ({ requestId: Date.now() }),
 *   lifetime: 'scoped'
 * })
 *
 * // Resolve services
 * const logger = container.resolve<Logger>('logger')
 * const userService = container.resolve<UserService>('userService')
 *
 * // Create a scope for scoped services
 * const scope = container.createScope()
 * const ctx = scope.resolve<RequestContext>('requestContext')
 * scope.dispose()
 * ```
 */
export class Container {
  private services = new Map<string, ServiceDescriptor<any>>()
  private registrations = new Map<string, OptimizedRegistration<any>>()
  private instances = new Map<string, any>()

  /**
   * Performance tracking hook - set by container-perf.ts
   * @internal
   */
  _onResolve?: (name: string, startTime: number, endTime: number) => void

  /**
   * Register a service with the container
   *
   * @param name - Unique name for the service
   * @param descriptor - Service descriptor defining how to create the service
   * @throws {Error} If descriptor is invalid (no factory, class, or instance)
   *
   * @example
   * ```typescript
   * // Register with factory
   * container.register('db', { factory: () => new Database(config) })
   *
   * // Register with class
   * container.register('cache', { class: RedisCache, singleton: true })
   *
   * // Register instance
   * container.register('settings', { instance: appSettings })
   * ```
   */
  register<T>(name: string, descriptor: ServiceDescriptor<T>): void {
    const hasInstance = 'instance' in descriptor
    if (!descriptor.factory && !descriptor.class && !hasInstance) {
      throw new Error(
        `Invalid service descriptor for '${name}': must provide factory, class, or instance`
      )
    }

    this.services.set(name, descriptor)

    // Pre-compute lifetime for O(1) lookup during resolution
    const registration: OptimizedRegistration<T> = {
      descriptor,
      lifetime: getLifetime(descriptor),
      hasInstance,
    }
    this.registrations.set(name, registration)

    // If an instance is provided directly, store it immediately
    if (hasInstance) {
      this.instances.set(name, descriptor.instance)
    } else {
      // Clear any cached instance when re-registering
      this.instances.delete(name)
    }
  }

  /**
   * Resolve a service by name
   *
   * For scoped services, you should use createScope() and resolve through the scope.
   * Resolving a scoped service directly from the container will create a new instance
   * each time (like transient behavior).
   *
   * @param name - Name of the service to resolve
   * @returns The resolved service instance
   * @throws {ServiceResolutionError} If service is not registered or resolution fails
   *
   * @example
   * ```typescript
   * const db = container.resolve<Database>('db')
   * const cache = container.resolve<CacheService>('cache')
   * ```
   */
  resolve<T>(name: string): T {
    const startTime = this._onResolve ? performance.now() : 0

    // Use pre-computed registration for O(1) lookup
    const registration = this.registrations.get(name)

    if (!registration) {
      throw new ServiceResolutionError(name, 'Service not registered')
    }

    const { descriptor, lifetime } = registration

    // Fast path: return cached instance for singletons
    // Using Map.get with undefined check is faster than has() + get()
    const cached = this.instances.get(name)
    if (cached !== undefined && lifetime === 'singleton') {
      if (this._onResolve) {
        this._onResolve(name, startTime, performance.now())
      }
      return cached as T
    }

    // Create new instance
    const instance = createInstance<T>(name, descriptor)

    // Cache singleton instances
    if (lifetime === 'singleton') {
      this.instances.set(name, instance)
    }

    if (this._onResolve) {
      this._onResolve(name, startTime, performance.now())
    }

    return instance
  }

  /**
   * Get the service descriptor for a registered service
   *
   * @param name - Name of the service
   * @returns The service descriptor, or undefined if not registered
   */
  getDescriptor<T>(name: string): ServiceDescriptor<T> | undefined {
    return this.services.get(name) as ServiceDescriptor<T> | undefined
  }

  /**
   * Get the optimized registration for a service
   * @internal Used by Scope for optimized resolution
   */
  getOptimizedRegistration<T>(name: string): OptimizedRegistration<T> | undefined {
    return this.registrations.get(name) as OptimizedRegistration<T> | undefined
  }

  /**
   * Create a new scope for resolving scoped services
   *
   * Scoped services are like singletons but limited to the scope's lifetime.
   * Each scope maintains its own cache of scoped service instances.
   *
   * @returns A new Scope instance
   *
   * @example
   * ```typescript
   * // Register a scoped service
   * container.register('requestContext', {
   *   factory: () => ({ requestId: Date.now() }),
   *   lifetime: 'scoped'
   * })
   *
   * // Create a scope for each request
   * const scope = container.createScope()
   *
   * // Resolve scoped services within the scope
   * const ctx = scope.resolve<RequestContext>('requestContext')
   *
   * // Clean up when done
   * scope.dispose()
   * ```
   */
  createScope(): Scope {
    return new Scope(this)
  }

  /**
   * Check if a service is registered
   *
   * @param name - Name of the service to check
   * @returns true if the service is registered
   *
   * @example
   * ```typescript
   * if (container.has('optionalService')) {
   *   const service = container.resolve('optionalService')
   * }
   * ```
   */
  has(name: string): boolean {
    return this.services.has(name)
  }

  /**
   * Clear all registrations and cached instances
   *
   * Useful for testing or resetting the container state.
   *
   * @example
   * ```typescript
   * afterEach(() => {
   *   container.clear()
   * })
   * ```
   */
  clear(): void {
    this.services.clear()
    this.registrations.clear()
    this.instances.clear()
  }

  /**
   * Unregister a specific service
   *
   * @param name - Name of the service to unregister
   * @returns true if the service was registered and removed
   *
   * @example
   * ```typescript
   * container.unregister('temporaryService')
   * ```
   */
  unregister(name: string): boolean {
    const existed = this.services.delete(name)
    this.registrations.delete(name)
    this.instances.delete(name)
    return existed
  }

  /**
   * Register a lazy service that defers initialization until first access
   *
   * Lazy services are useful for expensive resources that may not always be needed.
   * The factory is only called when the service is first resolved.
   *
   * @param name - Unique name for the service
   * @param factory - Factory function to create the service (called lazily)
   *
   * @example
   * ```typescript
   * // Register a lazy database connection
   * container.registerLazy('database', () => {
   *   console.log('Initializing database...')
   *   return new Database(config)
   * })
   *
   * // Database is not initialized yet
   * console.log('App started')
   *
   * // First resolve triggers initialization
   * const db = container.resolve<Database>('database')
   * // Output: "Initializing database..."
   * ```
   */
  registerLazy<T>(name: string, factory: () => T): void {
    const lazy = new LazyService(factory)
    this.register(name, {
      factory: () => lazy.value,
      lifetime: 'singleton',
    })
  }

  /**
   * Get the names of all registered services
   *
   * @returns Array of registered service names
   *
   * @example
   * ```typescript
   * const services = container.getRegisteredServices()
   * console.log('Registered:', services.join(', '))
   * ```
   */
  getRegisteredServices(): string[] {
    return Array.from(this.services.keys())
  }

  /**
   * Check the health of a specific service
   *
   * Services without a healthCheck function are always considered healthy.
   * The health check function can be synchronous or asynchronous.
   *
   * @param serviceName - Name of the service to check
   * @returns HealthCheckResult with the service's health status
   * @throws {ServiceResolutionError} If the service is not registered
   *
   * @example
   * ```typescript
   * container.register('database', {
   *   factory: () => new Database(),
   *   healthCheck: async () => await db.ping()
   * })
   *
   * const result = await container.checkHealth('database')
   * console.log(result.healthy ? 'DB is up' : 'DB is down')
   * ```
   */
  async checkHealth(serviceName: string): Promise<HealthCheckResult> {
    const descriptor = this.services.get(serviceName)

    if (!descriptor) {
      throw new ServiceResolutionError(serviceName, 'Service not registered')
    }

    // Services without healthCheck are always considered healthy
    if (!descriptor.healthCheck) {
      return {
        healthy: true,
        service: serviceName,
        message: 'No health check configured',
      }
    }

    const startTime = performance.now()

    try {
      const result = await descriptor.healthCheck()
      const latencyMs = performance.now() - startTime

      return {
        healthy: result,
        service: serviceName,
        latencyMs,
        message: result ? undefined : 'Health check returned false',
      }
    } catch (error) {
      const latencyMs = performance.now() - startTime

      return {
        healthy: false,
        service: serviceName,
        latencyMs,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * Check the health of all registered services
   *
   * Runs health checks for all registered services in parallel.
   * Services without a healthCheck function are always considered healthy.
   *
   * @returns Array of HealthCheckResult for all registered services
   *
   * @example
   * ```typescript
   * const results = await container.checkAllHealth()
   * const unhealthy = results.filter(r => !r.healthy)
   * if (unhealthy.length > 0) {
   *   console.log('Unhealthy services:', unhealthy.map(r => r.service))
   * }
   * ```
   */
  async checkAllHealth(): Promise<HealthCheckResult[]> {
    const serviceNames = this.getRegisteredServices()
    const results = await Promise.all(serviceNames.map((name) => this.checkHealth(name)))
    return results
  }
}

/**
 * Default global container instance
 *
 * Use this for application-wide dependency injection, or create
 * separate Container instances for isolated contexts (e.g., testing).
 *
 * @example
 * ```typescript
 * import { container } from './infra/container'
 *
 * // Register services at application startup
 * container.register('logger', { factory: () => new Logger() })
 *
 * // Resolve services anywhere in the application
 * const logger = container.resolve<Logger>('logger')
 * ```
 */
export const container = new Container()
