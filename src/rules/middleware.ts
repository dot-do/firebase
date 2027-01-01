/**
 * Firebase Security Rules Middleware
 *
 * This module provides middleware for evaluating security rules on Firestore operations.
 * It wraps a FirestoreAdapter to automatically enforce security rules on all operations.
 */

import type { FirestoreAdapter, FirestoreDocument, GetOptions, SetOptions, DeleteOptions } from '../firestore/adapter.js'
import type { Value } from '../firestore/values.js'
import { createFirestoreRulesEnforcer, type SecurityRule, type ResourceData } from './firestore-enforcer.js'
import type { AuthContext } from './evaluator.js'
import { parseRules, type RulesFileNode, type MatchBlockNode, type AllowStatementNode } from './parser.js'
import { RuleCache, type CacheKey, type CacheStats } from './rule-cache.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for rule middleware
 */
export interface RuleMiddlewareConfig {
  /** Security rules definition (raw DSL string or parsed structure) */
  rules: string
  /** Firebase project ID */
  projectId: string
  /** Database ID (default: "(default)") */
  databaseId?: string
  /** Enable caching of rule evaluation results (default: true) */
  enableCache?: boolean
  /** Cache TTL in milliseconds (default: 60000ms / 1 minute) */
  cacheTTL?: number
}

/**
 * Context for rule evaluation
 */
export interface RuleContext {
  /** Authentication context */
  auth?: { uid: string; token: object }
  /** Resource data (existing document) */
  resource?: { data: object }
  /** Request data (for writes) */
  request?: { method: string; path: string; data: object }
}

/**
 * Operation types supported by rules
 */
export type Operation = 'read' | 'write' | 'create' | 'update' | 'delete' | 'list'

/**
 * Result of rule evaluation
 */
export interface RuleEvaluationResult {
  /** Whether the operation is allowed */
  allowed: boolean
  /** Reason for denial (if applicable) */
  reason?: string
}

// ============================================================================
// Rule Middleware Implementation
// ============================================================================

/**
 * Middleware class for evaluating security rules on Firestore operations
 */
export class RuleMiddleware {
  private enforcer: ReturnType<typeof createFirestoreRulesEnforcer>
  private config: Required<Omit<RuleMiddlewareConfig, 'enableCache' | 'cacheTTL'>> & {
    enableCache: boolean
    cacheTTL: number
  }
  private currentAuth: AuthContext | null = null
  private cache: RuleCache | null = null

  constructor(config: RuleMiddlewareConfig) {
    const enableCache = config.enableCache !== false // Default to true
    const cacheTTL = config.cacheTTL ?? 60000 // Default 1 minute

    this.config = {
      ...config,
      databaseId: config.databaseId || '(default)',
      enableCache,
      cacheTTL,
    }

    this.enforcer = createFirestoreRulesEnforcer()

    // Initialize cache if enabled
    if (enableCache) {
      this.cache = new RuleCache(cacheTTL)
    }

    this.updateRules(config.rules)
  }

  /**
   * Set the authentication context for subsequent operations
   */
  setAuth(auth: AuthContext | null): void {
    this.currentAuth = auth
  }

  /**
   * Evaluate rules for an operation
   */
  async evaluate(
    operation: Operation,
    path: string,
    context: RuleContext
  ): Promise<RuleEvaluationResult> {
    try {
      // Normalize the path to full format
      const fullPath = this.normalizePath(path)

      // Build auth context
      const auth: AuthContext | null = context.auth
        ? {
            uid: context.auth.uid,
            token: context.auth.token as Record<string, unknown>,
          }
        : this.currentAuth

      // Check cache for read operations (only cache reads as writes may have side effects)
      // Note: We only cache operations that don't depend on resource data for consistency
      const canUseCache = this.cache && (operation === 'read' || operation === 'list') && !context.resource
      const cacheKey: CacheKey | undefined = canUseCache
        ? {
            operation,
            path: fullPath,
            authUid: auth?.uid ?? undefined,
          }
        : undefined

      // Try to get from cache
      if (cacheKey) {
        const cached = this.cache!.get(cacheKey)
        if (cached) {
          if (!cached.result) {
            return {
              allowed: false,
              reason: `PERMISSION_DENIED: Missing or insufficient permissions for ${operation} operation on ${path}`,
            }
          }
          return { allowed: true }
        }
      }

      // Build resource data
      const resource: ResourceData | undefined = context.resource
        ? {
            data: context.resource.data as Record<string, unknown>,
            id: this.extractDocumentId(fullPath),
          }
        : undefined

      // Build request data for writes
      const newData: Record<string, unknown> | undefined = context.request?.data as
        | Record<string, unknown>
        | undefined

      let allowed = false

      switch (operation) {
        case 'read':
          allowed = this.enforcer.canRead(fullPath, auth, resource)
          break
        case 'list':
          // List is treated as a read operation
          allowed = this.enforcer.canRead(fullPath, auth, resource)
          break
        case 'write':
          allowed = this.enforcer.canWrite(fullPath, auth, resource, newData)
          break
        case 'create':
          allowed = this.enforcer.canCreate(fullPath, auth, newData)
          break
        case 'update':
          allowed = this.enforcer.canUpdate(fullPath, auth, resource, newData)
          break
        case 'delete':
          allowed = this.enforcer.canDelete(fullPath, auth, resource)
          break
      }

      // Store result in cache
      if (cacheKey) {
        this.cache!.set(cacheKey, allowed)
      }

      if (!allowed) {
        return {
          allowed: false,
          reason: `PERMISSION_DENIED: Missing or insufficient permissions for ${operation} operation on ${path}`,
        }
      }

      return { allowed: true }
    } catch (error) {
      return {
        allowed: false,
        reason:
          error instanceof Error
            ? error.message
            : 'Unknown error during rule evaluation',
      }
    }
  }

  /**
   * Wrap a Firestore adapter with rule checking
   */
  wrapAdapter(adapter: FirestoreAdapter): FirestoreAdapter {
    const middleware = this

    return {
      // Pass through config
      config: adapter.config,

      // Wrap get with read rule check
      async get(path: string, options?: GetOptions) {
        const doc = await adapter.get(path, options)

        const resource: ResourceData | undefined = doc?.fields
          ? {
              data: middleware.firestoreFieldsToPlainObject(doc.fields),
              id: middleware.extractDocumentId(path),
            }
          : undefined

        const result = await middleware.evaluate('read', path, {
          auth: middleware.currentAuth
            ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
            : undefined,
          resource: resource
            ? { data: resource.data }
            : undefined,
        })

        if (!result.allowed) {
          throw new Error(result.reason || 'PERMISSION_DENIED')
        }

        return doc
      },

      // Wrap getAll with read rule checks
      async getAll(paths: string[], options?: GetOptions) {
        const docs = await adapter.getAll(paths, options)

        // Check each document
        for (let i = 0; i < docs.length; i++) {
          const doc = docs[i]
          const path = paths[i]

          if (doc) {
            const resource: ResourceData = {
              data: middleware.firestoreFieldsToPlainObject(doc.fields || {}),
              id: middleware.extractDocumentId(path),
            }

            const result = await middleware.evaluate('read', path, {
              auth: middleware.currentAuth
                ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
                : undefined,
              resource: { data: resource.data },
            })

            if (!result.allowed) {
              throw new Error(result.reason || 'PERMISSION_DENIED')
            }
          }
        }

        return docs
      },

      // Wrap set with write/create rule check
      async set(path: string, fields: Record<string, Value>, options?: SetOptions) {
        // Get existing document
        const existing = await adapter.get(path)

        const operation: Operation = existing ? 'write' : 'create'

        const resource: ResourceData | undefined = existing?.fields
          ? {
              data: middleware.firestoreFieldsToPlainObject(existing.fields),
              id: middleware.extractDocumentId(path),
            }
          : undefined

        const newData = middleware.firestoreFieldsToPlainObject(fields)

        const result = await middleware.evaluate(operation, path, {
          auth: middleware.currentAuth
            ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
            : undefined,
          resource: resource ? { data: resource.data } : undefined,
          request: {
            method: operation,
            path,
            data: newData,
          },
        })

        if (!result.allowed) {
          throw new Error(result.reason || 'PERMISSION_DENIED')
        }

        return adapter.set(path, fields, options)
      },

      // Wrap update with update rule check
      async update(
        path: string,
        fields: Record<string, Value>,
        options?: Omit<SetOptions, 'merge'>
      ) {
        // Get existing document
        const existing = await adapter.get(path)

        if (!existing) {
          throw new Error('Document does not exist')
        }

        const resource: ResourceData = {
          data: middleware.firestoreFieldsToPlainObject(existing.fields || {}),
          id: middleware.extractDocumentId(path),
        }

        const newData = middleware.firestoreFieldsToPlainObject(fields)

        const result = await middleware.evaluate('update', path, {
          auth: middleware.currentAuth
            ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
            : undefined,
          resource: { data: resource.data },
          request: {
            method: 'update',
            path,
            data: newData,
          },
        })

        if (!result.allowed) {
          throw new Error(result.reason || 'PERMISSION_DENIED')
        }

        return adapter.update(path, fields, options)
      },

      // Wrap delete with delete rule check
      async delete(path: string, options?: DeleteOptions) {
        // Get existing document
        const existing = await adapter.get(path)

        if (!existing) {
          return false
        }

        const resource: ResourceData = {
          data: middleware.firestoreFieldsToPlainObject(existing.fields || {}),
          id: middleware.extractDocumentId(path),
        }

        const result = await middleware.evaluate('delete', path, {
          auth: middleware.currentAuth
            ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
            : undefined,
          resource: { data: resource.data },
        })

        if (!result.allowed) {
          throw new Error(result.reason || 'PERMISSION_DENIED')
        }

        return adapter.delete(path, options)
      },

      // Pass through query (note: query rules are complex, simplified here)
      async query(query, options) {
        return adapter.query(query, options)
      },

      // Wrap list with read rule checks
      async list(collectionPath, options) {
        const docs = await adapter.list(collectionPath, options)

        // Check read permission for each document
        for (const doc of docs) {
          const resource: ResourceData = {
            data: middleware.firestoreFieldsToPlainObject(doc.fields || {}),
            id: middleware.extractDocumentId(doc.name),
          }

          const result = await middleware.evaluate('list', doc.name, {
            auth: middleware.currentAuth
              ? { uid: middleware.currentAuth.uid, token: middleware.currentAuth.token }
              : undefined,
            resource: { data: resource.data },
          })

          if (!result.allowed) {
            throw new Error(result.reason || 'PERMISSION_DENIED')
          }
        }

        return docs
      },

      // Pass through other methods
      batch: () => adapter.batch(),
      commit: (writes, options) => adapter.commit(writes, options),
      beginTransaction: (options) => adapter.beginTransaction(options),
      rollback: (transactionId) => adapter.rollback(transactionId),
      runTransaction: (updateFunction, options) => adapter.runTransaction(updateFunction, options),
      exists: (path) => adapter.exists(path),
      clear: () => adapter.clear(),
      count: (collectionPath) => adapter.count(collectionPath),
      close: () => adapter.close(),
    }
  }

  /**
   * Update the security rules
   */
  updateRules(rules: string): void {
    try {
      // Parse the rules DSL
      const ast = parseRules(rules)

      // Convert AST to SecurityRule format
      const securityRules = this.extractSecurityRules(ast)

      // Update the enforcer
      this.enforcer.setRules(securityRules)

      // Clear cache when rules change
      if (this.cache) {
        this.cache.clear()
      }
    } catch (error) {
      throw new Error(
        `Failed to parse security rules: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Invalidate cache entries for a path pattern
   * @param pattern - Path pattern to invalidate (supports wildcards)
   */
  invalidateCache(pattern?: string): void {
    if (this.cache) {
      this.cache.invalidate(pattern)
    }
  }

  /**
   * Clear the entire cache
   */
  clearCache(): void {
    if (this.cache) {
      this.cache.clear()
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): CacheStats | null {
    if (this.cache) {
      return this.cache.stats()
    }
    return null
  }

  /**
   * Check if caching is enabled
   */
  isCacheEnabled(): boolean {
    return this.cache !== null
  }

  // ============================================================================
  // Private Helper Methods
  // ============================================================================

  /**
   * Extract security rules from parsed AST
   */
  private extractSecurityRules(ast: RulesFileNode): SecurityRule[] {
    const rules: SecurityRule[] = []

    // Find Firestore service declaration
    const firestoreService = ast.services.find((s) => s.service === 'cloud.firestore')

    if (!firestoreService) {
      return rules
    }

    // Process match blocks
    const processMatchBlock = (block: MatchBlockNode, basePath: string = '') => {
      // Construct path by concatenating with raw path from the block
      let pathPattern = basePath
      if (block.path.raw) {
        // Remove leading slash if basePath already ends with one
        const rawPath = block.path.raw.startsWith('/') ? block.path.raw.substring(1) : block.path.raw
        pathPattern = basePath ? `${basePath}/${rawPath}` : `/${rawPath}`
      }

      // Extract allow statements from this block
      const operations: SecurityRule['operations'] = {}

      for (const item of block.body) {
        if (item.type === 'AllowStatement') {
          const allowStmt = item as AllowStatementNode
          for (const op of allowStmt.operations) {
            // Convert allow operation to expression
            const condition = allowStmt.condition
              ? this.expressionToString(allowStmt.condition)
              : 'true'
            operations[op] = condition
          }
        } else if (item.type === 'MatchBlock') {
          // Recursively process nested match blocks
          processMatchBlock(item as MatchBlockNode, pathPattern)
        }
      }

      // Only add if there are operations
      if (Object.keys(operations).length > 0) {
        const normalizedPattern = this.normalizePattern(pathPattern)
        rules.push({
          pattern: normalizedPattern,
          operations,
        })
      }
    }

    for (const block of firestoreService.body) {
      if (block.type === 'MatchBlock') {
        processMatchBlock(block)
      }
    }

    return rules
  }

  /**
   * Convert expression node to string
   */
  private expressionToString(expr: any): string {
    // Simple stringification - in production this should be more robust
    if (!expr) return 'true'

    switch (expr.type) {
      case 'BooleanLiteral':
        return String(expr.value)
      case 'StringLiteral':
        return `"${expr.value}"`
      case 'NumberLiteral':
        return String(expr.value)
      case 'NullLiteral':
        return 'null'
      case 'Identifier':
        return expr.name
      case 'MemberExpression':
        return `${this.expressionToString(expr.object)}.${expr.property.name || this.expressionToString(expr.property)}`
      case 'BinaryExpression':
        return `${this.expressionToString(expr.left)} ${expr.operator} ${this.expressionToString(expr.right)}`
      case 'UnaryExpression':
        return `${expr.operator}${this.expressionToString(expr.argument)}`
      case 'CallExpression':
        const args = expr.arguments.map((arg: any) => this.expressionToString(arg)).join(', ')
        return `${this.expressionToString(expr.callee)}(${args})`
      default:
        return 'true'
    }
  }

  /**
   * Normalize path pattern to match enforcer format
   */
  private normalizePattern(pattern: string): string {
    // Remove duplicate slashes
    pattern = pattern.replace(/\/+/g, '/')

    // Pattern from AST already has /databases/{database}/documents format
    // We just need to ensure it's clean
    return pattern
  }

  /**
   * Normalize document path to enforcer format (without projects/ prefix)
   */
  private normalizePath(path: string): string {
    // If path starts with projects/, remove that prefix
    if (path.startsWith('projects/')) {
      // Extract the part after projects/{projectId}
      const match = path.match(/^projects\/[^/]+(.*)$/)
      if (match) {
        return match[1]
      }
    }

    // If already starts with /databases/, return as-is
    if (path.startsWith('/databases/')) {
      return path
    }

    // Otherwise, add database prefix
    if (path.startsWith('/')) {
      return `/databases/${this.config.databaseId}/documents${path}`
    }

    return `/databases/${this.config.databaseId}/documents/${path}`
  }

  /**
   * Extract document ID from full path
   */
  private extractDocumentId(path: string): string {
    const parts = path.split('/')
    return parts[parts.length - 1]
  }

  /**
   * Convert Firestore Value fields to plain JavaScript object
   */
  private firestoreFieldsToPlainObject(fields: Record<string, Value>): Record<string, unknown> {
    const result: Record<string, unknown> = {}

    for (const [key, value] of Object.entries(fields)) {
      result[key] = this.firestoreValueToPlain(value)
    }

    return result
  }

  /**
   * Convert a single Firestore Value to plain JavaScript value
   */
  private firestoreValueToPlain(value: Value): unknown {
    if ('stringValue' in value) return value.stringValue
    if ('integerValue' in value) return parseInt(value.integerValue, 10)
    if ('doubleValue' in value) return value.doubleValue
    if ('booleanValue' in value) return value.booleanValue
    if ('nullValue' in value) return null
    if ('timestampValue' in value) return new Date(value.timestampValue)
    if ('arrayValue' in value) {
      return value.arrayValue.values?.map((v) => this.firestoreValueToPlain(v)) || []
    }
    if ('mapValue' in value) {
      return this.firestoreFieldsToPlainObject(value.mapValue.fields || {})
    }
    return null
  }
}
