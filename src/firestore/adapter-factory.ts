/**
 * Firestore Adapter Factory
 *
 * Provides a factory pattern for creating Firestore adapters.
 * This allows for flexible adapter selection based on configuration
 * while maintaining a consistent interface across different backends.
 *
 * @module firestore/adapter-factory
 */

import type { FirestoreAdapter } from './adapter.js'
import { createFirestoreAdapter } from './adapter.js'
import { SQLiteFirestoreAdapter } from './sqlite-adapter.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Supported adapter types
 */
export type AdapterType = 'memory' | 'sqlite' | 'durable-object'

/**
 * Configuration options for creating a Firestore adapter
 */
export interface AdapterConfig {
  /** The type of adapter to create */
  type: AdapterType

  /** Firebase project ID (required for all adapters) */
  projectId?: string

  /** Database ID (default: "(default)") */
  databaseId?: string

  // SQLite-specific options
  /** Path to the SQLite database file (required for 'sqlite' type) */
  databasePath?: string

  // Durable Object-specific options
  /** Durable Object namespace binding name */
  doNamespace?: string

  /** Durable Object ID */
  doId?: string
}

/**
 * Result of creating an adapter with metadata
 */
export interface CreateAdapterResult {
  /** The created adapter instance */
  adapter: FirestoreAdapter | SQLiteFirestoreAdapter

  /** The adapter type that was created */
  type: AdapterType

  /** Whether the adapter requires initialization */
  requiresInit: boolean
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Creates a Firestore adapter based on the provided configuration.
 *
 * This factory function abstracts the creation of different adapter types,
 * allowing consumers to switch between backends without changing their code.
 *
 * @param config - Configuration specifying the adapter type and options
 * @returns A FirestoreAdapter or SQLiteFirestoreAdapter instance
 * @throws Error if the adapter type is unknown or required options are missing
 *
 * @example
 * ```typescript
 * // Create an in-memory adapter for testing
 * const memoryAdapter = createAdapter({ type: 'memory' })
 *
 * // Create a SQLite adapter for persistence
 * const sqliteAdapter = createAdapter({
 *   type: 'sqlite',
 *   databasePath: './firestore.db'
 * })
 *
 * // Create a SQLite adapter with in-memory database
 * const inMemorySqlite = createAdapter({
 *   type: 'sqlite',
 *   databasePath: ':memory:'
 * })
 * ```
 */
export function createAdapter(config: AdapterConfig): FirestoreAdapter | SQLiteFirestoreAdapter {
  switch (config.type) {
    case 'memory':
      return createMemoryAdapter(config)

    case 'sqlite':
      return createSqliteAdapter(config)

    case 'durable-object':
      return createDurableObjectAdapter(config)

    default:
      throw new Error(`Unknown adapter type: ${(config as AdapterConfig).type}`)
  }
}

/**
 * Creates an adapter with additional metadata about the creation result.
 *
 * This is useful when you need to know if the adapter requires initialization
 * or other post-creation setup.
 *
 * @param config - Configuration specifying the adapter type and options
 * @returns An object containing the adapter and metadata
 *
 * @example
 * ```typescript
 * const { adapter, type, requiresInit } = createAdapterWithMetadata({
 *   type: 'sqlite',
 *   databasePath: './firestore.db'
 * })
 *
 * if (requiresInit) {
 *   await (adapter as SQLiteFirestoreAdapter).initialize()
 * }
 * ```
 */
export function createAdapterWithMetadata(config: AdapterConfig): CreateAdapterResult {
  const adapter = createAdapter(config)

  return {
    adapter,
    type: config.type,
    requiresInit: config.type === 'sqlite',
  }
}

// ============================================================================
// Adapter Creators
// ============================================================================

/**
 * Creates an in-memory Firestore adapter.
 *
 * The memory adapter stores all data in memory and is suitable for:
 * - Local development
 * - Testing
 * - Emulator environments
 *
 * Data is lost when the process exits.
 */
function createMemoryAdapter(config: AdapterConfig): FirestoreAdapter {
  return createFirestoreAdapter({
    projectId: config.projectId || 'default-project',
    databaseId: config.databaseId || '(default)',
    type: 'memory',
  })
}

/**
 * Creates a SQLite-backed Firestore adapter.
 *
 * The SQLite adapter provides persistent storage and is suitable for:
 * - Local development with data persistence
 * - Single-node deployments
 * - Testing with real database behavior
 *
 * @throws Error if databasePath is not provided
 */
function createSqliteAdapter(config: AdapterConfig): SQLiteFirestoreAdapter {
  if (!config.databasePath) {
    throw new Error(
      'SQLite adapter requires a databasePath. Use ":memory:" for in-memory SQLite or provide a file path.'
    )
  }

  return new SQLiteFirestoreAdapter(config.databasePath)
}

/**
 * Creates a Durable Object-backed Firestore adapter.
 *
 * The Durable Object adapter is designed for Cloudflare Workers environments
 * and provides distributed, strongly-consistent storage.
 *
 * @throws Error - Durable Object adapter is not yet implemented
 */
function createDurableObjectAdapter(_config: AdapterConfig): never {
  throw new Error(
    'Durable Object adapter not yet implemented. ' +
    'See src/storage/database-do.ts for the Durable Object storage pattern.'
  )
}

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Type guard to check if a value is an AdapterConfig
 */
export function isAdapterConfig(value: unknown): value is AdapterConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as AdapterConfig).type === 'string' &&
    ['memory', 'sqlite', 'durable-object'].includes((value as AdapterConfig).type)
  )
}

/**
 * Type guard to check if an adapter is a SQLiteFirestoreAdapter
 */
export function isSQLiteAdapter(
  adapter: FirestoreAdapter | SQLiteFirestoreAdapter
): adapter is SQLiteFirestoreAdapter {
  return adapter instanceof SQLiteFirestoreAdapter
}

/**
 * Type guard to check if an adapter is a FirestoreAdapter (memory adapter)
 */
export function isMemoryAdapter(
  adapter: FirestoreAdapter | SQLiteFirestoreAdapter
): adapter is FirestoreAdapter {
  return !isSQLiteAdapter(adapter)
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Gets the default configuration for an adapter type
 */
export function getDefaultConfig(type: AdapterType): Partial<AdapterConfig> {
  switch (type) {
    case 'memory':
      return {
        type: 'memory',
        projectId: 'default-project',
        databaseId: '(default)',
      }

    case 'sqlite':
      return {
        type: 'sqlite',
        databasePath: ':memory:',
      }

    case 'durable-object':
      return {
        type: 'durable-object',
      }

    default:
      return { type }
  }
}

/**
 * Validates an adapter configuration and returns any errors
 */
export function validateConfig(config: AdapterConfig): string[] {
  const errors: string[] = []

  if (!config.type) {
    errors.push('Adapter type is required')
  } else if (!['memory', 'sqlite', 'durable-object'].includes(config.type)) {
    errors.push(`Invalid adapter type: ${config.type}`)
  }

  if (config.type === 'sqlite' && !config.databasePath) {
    errors.push('SQLite adapter requires a databasePath')
  }

  if (config.type === 'durable-object') {
    if (!config.doNamespace) {
      errors.push('Durable Object adapter requires a doNamespace')
    }
  }

  return errors
}
