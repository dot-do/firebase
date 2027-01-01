/**
 * Firebase Storage Rules Enforcer
 *
 * Integration layer between Firebase Security Rules and Storage operations.
 * This module evaluates storage rules against the appropriate context and enforces
 * access control decisions for read, write, and delete operations.
 *
 * @see https://firebase.google.com/docs/storage/security
 */

import {
  RulesEvaluator,
  type AuthContext,
  type EvaluatorContext,
  type StorageResourceContext,
} from '../rules/evaluator.js'
import { parseRules, type RulesFileNode, type MatchBlockNode, type AllowStatementNode } from '../rules/parser.js'
import { matchPath } from '../rules/path-matcher.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for the storage rules enforcer
 */
export interface StorageRulesConfig {
  /** Firebase Security Rules (raw DSL string) */
  rules: string
  /** Firebase project ID */
  projectId: string
  /** Storage bucket name (default: "{projectId}.appspot.com") */
  bucket?: string
}

/**
 * Security rule configuration for storage
 */
export interface StorageSecurityRule {
  /** Path pattern (e.g., "/b/{bucket}/o/{allPaths=**}") */
  pattern: string
  /** Operation expressions */
  operations: {
    read?: string
    write?: string
    create?: string
    update?: string
    delete?: string
  }
}

/**
 * Storage resource data for rule evaluation
 */
export interface StorageResource {
  /** Full path of the resource */
  name: string
  /** Storage bucket name */
  bucket: string
  /** File size in bytes */
  size: number
  /** MIME type (e.g., "image/jpeg") */
  contentType: string
  /** Generation number */
  generation?: number
  /** Metadata generation number */
  metageneration?: number
  /** Custom metadata */
  metadata?: Record<string, string>
  /** CRC32C hash */
  crc32c?: string
  /** MD5 hash */
  md5Hash?: string
  /** ETag */
  etag?: string
  /** Creation timestamp in milliseconds */
  timeCreated?: number
  /** Last update timestamp in milliseconds */
  updated?: number
}

/**
 * Result of rule evaluation
 */
export interface StorageRuleEvaluationResult {
  /** Whether the operation is allowed */
  allowed: boolean
  /** Reason for denial (if applicable) */
  reason?: string
}

// ============================================================================
// Storage Rules Enforcer Implementation
// ============================================================================

/**
 * Enforces Firebase Security Rules for storage operations.
 *
 * This class parses storage security rules and evaluates them against
 * storage operations (read, write, delete) with the appropriate context.
 *
 * @example
 * ```typescript
 * const enforcer = new StorageRulesEnforcer({
 *   rules: `
 *     rules_version = '2';
 *     service firebase.storage {
 *       match /b/{bucket}/o {
 *         match /{allPaths=**} {
 *           allow read, write: if request.auth != null;
 *         }
 *       }
 *     }
 *   `,
 *   projectId: 'my-project'
 * });
 *
 * const canRead = await enforcer.canRead('users/123/profile.jpg', { uid: 'user123', token: {} });
 * ```
 */
export class StorageRulesEnforcer {
  private evaluator: RulesEvaluator
  private rules: StorageSecurityRule[] = []
  private config: StorageRulesConfig
  private bucket: string

  constructor(config: StorageRulesConfig) {
    this.config = config
    this.evaluator = new RulesEvaluator()
    this.bucket = config.bucket || `${config.projectId}.appspot.com`
    this.updateRules(config.rules)
  }

  /**
   * Check if a read operation is allowed
   *
   * @param path - Storage object path (e.g., "users/123/profile.jpg")
   * @param auth - Authentication context (null if unauthenticated)
   * @returns Promise resolving to true if read is allowed, false otherwise
   */
  async canRead(path: string, auth?: AuthContext): Promise<boolean> {
    return this.evaluateOperation('read', path, auth ?? null)
  }

  /**
   * Check if a write operation is allowed
   *
   * @param path - Storage object path
   * @param auth - Authentication context
   * @param resource - Storage resource data (for existing object, or new data being written)
   * @returns Promise resolving to true if write is allowed, false otherwise
   */
  async canWrite(
    path: string,
    auth?: AuthContext,
    resource?: StorageResource
  ): Promise<boolean> {
    return this.evaluateOperation('write', path, auth ?? null, resource)
  }

  /**
   * Check if a delete operation is allowed
   *
   * @param path - Storage object path
   * @param auth - Authentication context
   * @returns Promise resolving to true if delete is allowed, false otherwise
   */
  async canDelete(path: string, auth?: AuthContext): Promise<boolean> {
    return this.evaluateOperation('delete', path, auth ?? null)
  }

  /**
   * Update the security rules
   *
   * @param rules - New security rules DSL string
   */
  updateRules(rules: string): void {
    try {
      const ast = parseRules(rules)
      this.rules = this.extractStorageRules(ast)
    } catch (error) {
      throw new Error(
        `Failed to parse storage security rules: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Get the current bucket name
   */
  getBucket(): string {
    return this.bucket
  }

  /**
   * Set the bucket name
   */
  setBucket(bucket: string): void {
    this.bucket = bucket
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  /**
   * Evaluate an operation against the security rules
   */
  private evaluateOperation(
    operation: 'read' | 'write' | 'create' | 'update' | 'delete',
    path: string,
    auth: AuthContext | null,
    resource?: StorageResource
  ): boolean {
    // Normalize the path (remove leading slash if present)
    const normalizedPath = path.startsWith('/') ? path.slice(1) : path

    // Find matching rule
    const matchingRule = this.findMatchingRule(normalizedPath)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // Get the expression for this operation
    // For write, check specific operations first, then fall back to generic write
    let expression: string | undefined
    if (operation === 'write') {
      expression = matchingRule.rule.operations.write
    } else if (operation === 'create') {
      expression = matchingRule.rule.operations.create ?? matchingRule.rule.operations.write
    } else if (operation === 'update') {
      expression = matchingRule.rule.operations.update ?? matchingRule.rule.operations.write
    } else if (operation === 'delete') {
      expression = matchingRule.rule.operations.delete ?? matchingRule.rule.operations.write
    } else {
      expression = matchingRule.rule.operations.read
    }

    // No expression for this operation = deny
    if (!expression) {
      return false
    }

    // Substitute path wildcards in the expression
    // This allows rules like `request.auth.uid == userId` where userId is a path variable
    expression = this.substituteWildcards(expression, matchingRule.wildcards)

    // Build evaluation context
    const context = this.buildContext(
      normalizedPath,
      auth,
      resource,
      matchingRule.wildcards
    )

    // Evaluate the expression
    try {
      const result = this.evaluator.evaluate(expression, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  /**
   * Substitute path wildcard variables in an expression with their actual values.
   * This handles rules like `request.auth.uid == userId` where userId comes from the path.
   */
  private substituteWildcards(expression: string, wildcards: Record<string, string>): string {
    let result = expression
    for (const [name, value] of Object.entries(wildcards)) {
      // Only substitute standalone identifiers, not parts of member expressions
      // Use word boundaries to avoid replacing parts of words
      // Match the variable name only when it's:
      // 1. At the start/end of string or surrounded by non-word chars
      // 2. Not preceded/followed by a dot (to avoid replacing in member expressions like request.userId)
      // 3. Not inside a string literal
      const regex = new RegExp(`(?<![.\\w])${name}(?![.\\w])`, 'g')
      result = result.replace(regex, `"${value}"`)
    }
    return result
  }

  /**
   * Find the first rule that matches the given path
   */
  private findMatchingRule(
    path: string
  ): { rule: StorageSecurityRule; wildcards: Record<string, string> } | null {
    for (const rule of this.rules) {
      const result = matchPath(rule.pattern, path)
      if (result.matches) {
        return { rule, wildcards: result.wildcards }
      }
    }
    return null
  }

  /**
   * Build the evaluator context for storage operations
   */
  private buildContext(
    path: string,
    auth: AuthContext | null,
    resource?: StorageResource,
    wildcards?: Record<string, string>
  ): EvaluatorContext {
    // Build storage resource context
    const storageResource: StorageResourceContext | null = resource
      ? {
          name: resource.name,
          bucket: resource.bucket,
          size: resource.size,
          contentType: resource.contentType,
          generation: resource.generation ?? 1,
          metageneration: resource.metageneration ?? 1,
          metadata: resource.metadata ?? {},
          crc32c: resource.crc32c ?? '',
          md5Hash: resource.md5Hash ?? '',
          etag: resource.etag ?? '',
          timeCreated: resource.timeCreated ?? Date.now(),
          updated: resource.updated ?? Date.now(),
        }
      : null

    return {
      request: {
        auth,
        resource: {
          data: resource
            ? {
                size: resource.size,
                contentType: resource.contentType,
                metadata: resource.metadata ?? {},
                ...wildcards,
              }
            : wildcards ?? {},
        },
        method: 'get',
        path: `/b/${this.bucket}/o/${path}`,
        time: new Date(),
      },
      resource: null, // Firestore resource (not used for storage)
      storageResource, // Storage-specific resource
      database: 'default',
    }
  }

  /**
   * Extract storage security rules from parsed AST
   */
  private extractStorageRules(ast: RulesFileNode): StorageSecurityRule[] {
    const rules: StorageSecurityRule[] = []

    // Find storage service declaration
    const storageService = ast.services.find((s) => s.service === 'firebase.storage')

    if (!storageService) {
      return rules
    }

    // Process match blocks
    const processMatchBlock = (block: MatchBlockNode, basePath: string = '') => {
      // Construct path by concatenating with raw path from the block
      let pathPattern = basePath
      if (block.path.raw) {
        const rawPath = block.path.raw.startsWith('/') ? block.path.raw.slice(1) : block.path.raw
        pathPattern = basePath ? `${basePath}/${rawPath}` : rawPath
      }

      // Extract allow statements from this block
      const operations: StorageSecurityRule['operations'] = {}

      for (const item of block.body) {
        if (item.type === 'AllowStatement') {
          const allowStmt = item as AllowStatementNode
          for (const op of allowStmt.operations) {
            // Convert allow operation to expression string
            const condition = allowStmt.condition
              ? this.expressionToString(allowStmt.condition)
              : 'true'
            operations[op as keyof typeof operations] = condition
          }
        } else if (item.type === 'MatchBlock') {
          // Recursively process nested match blocks
          processMatchBlock(item as MatchBlockNode, pathPattern)
        }
      }

      // Only add if there are operations
      if (Object.keys(operations).length > 0) {
        // For storage rules, paths typically start with /b/{bucket}/o/
        // Normalize to just the object path part
        let normalizedPattern = pathPattern

        // Remove /b/{bucket}/o/ prefix if present
        const bucketPrefix = /^b\/\{[^}]+\}\/o\/?/
        if (bucketPrefix.test(normalizedPattern)) {
          normalizedPattern = normalizedPattern.replace(bucketPrefix, '')
        }

        rules.push({
          pattern: normalizedPattern,
          operations,
        })
      }
    }

    for (const block of storageService.body) {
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
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Creates a new StorageRulesEnforcer instance
 *
 * @param config - Configuration for the enforcer
 * @returns A new StorageRulesEnforcer instance
 */
export function createStorageRulesEnforcer(config: StorageRulesConfig): StorageRulesEnforcer {
  return new StorageRulesEnforcer(config)
}
