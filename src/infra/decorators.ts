/**
 * @fileoverview Decorator-based Dependency Injection Registration
 *
 * Provides decorators for automatic service registration with the DI container.
 * Uses TypeScript's experimental decorator support to enable declarative
 * dependency injection patterns.
 *
 * @example
 * ```typescript
 * @Injectable()
 * class LoggerService {
 *   log(message: string) {
 *     console.log(message)
 *   }
 * }
 *
 * @Injectable({ lifetime: 'transient' })
 * class RequestHandler {
 *   constructor(@Inject('logger') private logger: LoggerService) {}
 * }
 *
 * // Auto-register all decorated classes
 * registerDecorated(container, [LoggerService, RequestHandler])
 * ```
 */

import { type Lifetime, type ServiceClass, Container } from './container.js'

/**
 * Symbol key for storing injectable metadata on a class
 */
export const INJECTABLE_METADATA = Symbol('injectable')

/**
 * Symbol key for storing inject metadata on a class (constructor parameter dependencies)
 */
export const INJECT_METADATA = Symbol('inject')

/**
 * Metadata stored on classes decorated with @Injectable
 */
export interface InjectableMetadata {
  /** Service lifetime: 'singleton', 'transient', or 'scoped' */
  lifetime: Lifetime
  /** Optional custom service name (defaults to class name) */
  name?: string
}

/**
 * Options for the @Injectable decorator
 */
export interface InjectableOptions {
  /** Service lifetime (default: 'singleton') */
  lifetime?: Lifetime
  /** Custom service name (default: class name) */
  name?: string
}

/**
 * Decorator that marks a class as injectable and configures its lifetime.
 *
 * When applied to a class, this decorator stores metadata that can be used
 * to automatically register the class with a DI container.
 *
 * @param options - Configuration options for the injectable service
 * @returns ClassDecorator that adds injectable metadata to the class
 *
 * @example
 * ```typescript
 * // Default singleton lifetime
 * @Injectable()
 * class SingletonService {}
 *
 * // Transient lifetime
 * @Injectable({ lifetime: 'transient' })
 * class TransientService {}
 *
 * // Scoped lifetime with custom name
 * @Injectable({ lifetime: 'scoped', name: 'requestContext' })
 * class RequestContextService {}
 * ```
 */
export function Injectable(options?: InjectableOptions): ClassDecorator {
  return function <TFunction extends Function>(target: TFunction): TFunction {
    const metadata: InjectableMetadata = {
      lifetime: options?.lifetime ?? 'singleton',
      name: options?.name,
    }

    // Store metadata on the class constructor
    Reflect.defineProperty(target, INJECTABLE_METADATA, {
      value: metadata,
      enumerable: false,
      configurable: false,
      writable: false,
    })

    return target
  }
}

/**
 * Decorator that marks a constructor parameter as a dependency to be injected.
 *
 * When applied to a constructor parameter, this decorator stores the service
 * name that should be resolved from the container when instantiating the class.
 *
 * @param serviceName - Name of the service to inject from the container
 * @returns ParameterDecorator that adds injection metadata
 *
 * @example
 * ```typescript
 * @Injectable()
 * class UserService {
 *   constructor(
 *     @Inject('database') private db: Database,
 *     @Inject('logger') private logger: Logger
 *   ) {}
 * }
 * ```
 */
export function Inject(serviceName: string): ParameterDecorator {
  return function (
    target: Object,
    propertyKey: string | symbol | undefined,
    parameterIndex: number
  ): void {
    // Get existing injection metadata or create new map
    const existingMetadata = getInjectMetadata(target) ?? new Map<number, string>()

    // Store the service name for this parameter index
    existingMetadata.set(parameterIndex, serviceName)

    // Store metadata on the class constructor
    Reflect.defineProperty(target, INJECT_METADATA, {
      value: existingMetadata,
      enumerable: false,
      configurable: true, // Allow updates for multiple @Inject decorators
      writable: false,
    })
  }
}

/**
 * Retrieves injectable metadata from a decorated class.
 *
 * @param target - The class constructor to retrieve metadata from
 * @returns The injectable metadata, or undefined if not decorated
 *
 * @example
 * ```typescript
 * @Injectable({ lifetime: 'transient' })
 * class MyService {}
 *
 * const metadata = getInjectableMetadata(MyService)
 * console.log(metadata?.lifetime) // 'transient'
 * ```
 */
export function getInjectableMetadata(target: any): InjectableMetadata | undefined {
  if (target && typeof target === 'function' && INJECTABLE_METADATA in target) {
    return target[INJECTABLE_METADATA] as InjectableMetadata
  }
  return undefined
}

/**
 * Retrieves injection metadata (constructor parameter dependencies) from a decorated class.
 *
 * @param target - The class constructor to retrieve metadata from
 * @returns Map of parameter index to service name, or undefined if no @Inject decorators
 *
 * @example
 * ```typescript
 * @Injectable()
 * class MyService {
 *   constructor(@Inject('db') db: Database, @Inject('log') log: Logger) {}
 * }
 *
 * const injectMeta = getInjectMetadata(MyService)
 * console.log(injectMeta?.get(0)) // 'db'
 * console.log(injectMeta?.get(1)) // 'log'
 * ```
 */
export function getInjectMetadata(target: any): Map<number, string> | undefined {
  if (target && typeof target === 'function' && INJECT_METADATA in target) {
    return target[INJECT_METADATA] as Map<number, string>
  }
  return undefined
}

/**
 * Creates a factory function for a class that resolves its @Inject dependencies.
 *
 * @param container - The DI container to resolve dependencies from
 * @param target - The class constructor
 * @returns A factory function that creates instances with resolved dependencies
 */
function createInjectedFactory<T>(
  container: Container,
  target: ServiceClass<T>
): () => T {
  return () => {
    const injectMetadata = getInjectMetadata(target)

    if (!injectMetadata || injectMetadata.size === 0) {
      // No dependencies to inject
      return new target()
    }

    // Build array of constructor arguments
    const args: any[] = []
    const maxIndex = Math.max(...injectMetadata.keys())

    for (let i = 0; i <= maxIndex; i++) {
      const serviceName = injectMetadata.get(i)
      if (serviceName !== undefined) {
        args[i] = container.resolve(serviceName)
      } else {
        args[i] = undefined
      }
    }

    return new target(...args)
  }
}

/**
 * Registers a single decorated class with the container.
 *
 * The class must be decorated with @Injectable. If the class has constructor
 * parameters decorated with @Inject, those dependencies will be resolved
 * from the container when instantiating.
 *
 * @param container - The DI container to register with
 * @param target - The decorated class to register
 * @throws {Error} If the class is not decorated with @Injectable
 *
 * @example
 * ```typescript
 * @Injectable({ lifetime: 'transient' })
 * class MyService {
 *   constructor(@Inject('logger') private logger: Logger) {}
 * }
 *
 * registerClass(container, MyService)
 * const service = container.resolve<MyService>('MyService')
 * ```
 */
export function registerClass<T>(container: Container, target: ServiceClass<T>): void {
  const metadata = getInjectableMetadata(target)

  if (!metadata) {
    throw new Error(
      `Class '${target.name}' is not decorated with @Injectable. ` +
        `Add @Injectable() decorator to register it with the container.`
    )
  }

  const serviceName = metadata.name ?? target.name
  const factory = createInjectedFactory(container, target)

  container.register(serviceName, {
    factory,
    lifetime: metadata.lifetime,
  })
}

/**
 * Registers multiple decorated classes with the container.
 *
 * Convenience function for registering multiple @Injectable classes at once.
 * Classes are registered in the order provided, so ensure dependencies are
 * listed before dependents if they need to be available during registration.
 *
 * @param container - The DI container to register with
 * @param classes - Array of decorated classes to register
 *
 * @example
 * ```typescript
 * @Injectable()
 * class LoggerService {}
 *
 * @Injectable({ lifetime: 'transient' })
 * class UserService {
 *   constructor(@Inject('LoggerService') private logger: LoggerService) {}
 * }
 *
 * registerDecorated(container, [LoggerService, UserService])
 * ```
 */
export function registerDecorated(
  container: Container,
  classes: ServiceClass<any>[]
): void {
  for (const cls of classes) {
    registerClass(container, cls)
  }
}

/**
 * Checks if a class is decorated with @Injectable.
 *
 * @param target - The class to check
 * @returns true if the class has @Injectable decorator
 *
 * @example
 * ```typescript
 * @Injectable()
 * class DecoratedClass {}
 *
 * class PlainClass {}
 *
 * isInjectable(DecoratedClass) // true
 * isInjectable(PlainClass)     // false
 * ```
 */
export function isInjectable(target: any): boolean {
  return getInjectableMetadata(target) !== undefined
}
