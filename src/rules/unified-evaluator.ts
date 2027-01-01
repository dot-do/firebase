/**
 * Unified Rule Evaluator for Firebase Security Rules
 *
 * This module provides a unified approach for evaluating security rules
 * across both Firestore and Storage resource types. It abstracts away the
 * differences between the two systems while providing a consistent API.
 */

import {
  RulesEvaluator,
  type AuthContext,
  type EvaluatorContext,
  type ResourceContext,
  type StorageResourceContext,
} from './evaluator.js'
import { parseRules, type RulesFileNode, type MatchBlockNode, type AllowStatementNode } from './parser.js'
import { matchPath } from './path-matcher.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Resource type for rule evaluation - either Firestore or Storage
 */
export type ResourceType = 'firestore' | 'storage'

/**
 * Unified context for rule evaluation across Firestore and Storage
 */
export interface UnifiedRuleContext {
  /** The type of resource being accessed */
  resourceType: ResourceType
  /** The operation being performed (read, write, create, update, delete, list, get) */
  operation: string
  /** The path to the resource */
  path: string
  /** Authentication context (optional - unauthenticated if not provided) */
  auth?: { uid: string; token: object }
  /** Existing resource data (for reads and updates) */
  resource?: object
  /** Request data (for writes - the data being written) */
  request?: { data: object }
}

/**
 * Result of unified rule evaluation
 */
export interface UnifiedRuleResult {
  /** Whether the operation is allowed */
  allowed: boolean
  /** Reason for denial (if applicable) */
  reason?: string
}

/**
 * Internal security rule representation
 */
interface InternalSecurityRule {
  pattern: string
  service: 'cloud.firestore' | 'firebase.storage'
  operations: {
    read?: string
    write?: string
    create?: string
    update?: string
    delete?: string
    get?: string
    list?: string
  }
}

// ============================================================================
// Unified Rule Evaluator
// ============================================================================

/**
 * UnifiedRuleEvaluator provides a single evaluator for both Firestore and Storage rules.
 *
 * This class unifies the rule evaluation approach by:
 * 1. Parsing rules once and extracting both Firestore and Storage rules
 * 2. Providing a single evaluate() method that works for both resource types
 * 3. Handling the differences in context (Firestore resource vs Storage resource)
 *
 * @example
 * ```typescript
 * const evaluator = new UnifiedRuleEvaluator(rulesSource)
 *
 * // Evaluate Firestore rule
 * const firestoreResult = await evaluator.evaluate({
 *   resourceType: 'firestore',
 *   operation: 'read',
 *   path: '/databases/(default)/documents/users/123',
 *   auth: { uid: '123', token: {} }
 * })
 *
 * // Evaluate Storage rule
 * const storageResult = await evaluator.evaluate({
 *   resourceType: 'storage',
 *   operation: 'read',
 *   path: '/b/my-bucket/o/users/123/profile.jpg',
 *   auth: { uid: '123', token: {} }
 * })
 * ```
 */
export class UnifiedRuleEvaluator {
  private evaluator: RulesEvaluator
  private firestoreRules: InternalSecurityRule[] = []
  private storageRules: InternalSecurityRule[] = []
  private rawRules: string

  /**
   * Creates a new UnifiedRuleEvaluator
   *
   * @param rules - Firebase Security Rules source string
   */
  constructor(rules: string) {
    this.evaluator = new RulesEvaluator()
    this.rawRules = rules
    this.parseAndExtractRules(rules)
  }

  /**
   * Evaluate rules for any resource type
   *
   * @param context - The unified rule context
   * @returns Promise resolving to the evaluation result
   */
  async evaluate(context: UnifiedRuleContext): Promise<UnifiedRuleResult> {
    try {
      const { resourceType, operation, path, auth, resource, request } = context

      // Select the appropriate rule set based on resource type
      const rules = resourceType === 'firestore' ? this.firestoreRules : this.storageRules

      // Find matching rule
      const matchingRule = this.findMatchingRule(rules, path)

      if (!matchingRule) {
        return {
          allowed: false,
          reason: `No matching rule found for ${resourceType} path: ${path}`,
        }
      }

      // Get the expression for the operation
      let expression = this.getOperationExpression(matchingRule, operation)

      if (!expression) {
        return {
          allowed: false,
          reason: `No ${operation} rule defined for path: ${path}`,
        }
      }

      // Substitute wildcard values in the expression
      // This allows expressions like `request.auth.uid == userId` to work
      expression = this.substituteWildcards(expression, matchingRule.wildcards)

      // Build the evaluation context based on resource type
      const evalContext = this.buildEvaluationContext(context, matchingRule.wildcards)

      // Evaluate the expression
      const result = this.evaluator.evaluate(expression, evalContext)

      if (result === true) {
        return { allowed: true }
      }

      return {
        allowed: false,
        reason: `PERMISSION_DENIED: ${operation} operation not allowed on ${path}`,
      }
    } catch (error) {
      return {
        allowed: false,
        reason: error instanceof Error ? error.message : 'Unknown error during rule evaluation',
      }
    }
  }

  /**
   * Update the security rules
   *
   * @param rules - New Firebase Security Rules source string
   */
  updateRules(rules: string): void {
    this.rawRules = rules
    this.firestoreRules = []
    this.storageRules = []
    this.parseAndExtractRules(rules)
  }

  /**
   * Get the raw rules string
   */
  getRawRules(): string {
    return this.rawRules
  }

  /**
   * Get the underlying rules evaluator for advanced use cases
   */
  getEvaluator(): RulesEvaluator {
    return this.evaluator
  }

  // ============================================================================
  // Private Helper Methods
  // ============================================================================

  /**
   * Parse rules and extract Firestore and Storage rules separately
   */
  private parseAndExtractRules(rules: string): void {
    const ast = parseRules(rules)

    for (const service of ast.services) {
      if (service.service === 'cloud.firestore') {
        this.extractRulesFromService(service.body, '', 'cloud.firestore', this.firestoreRules)
      } else if (service.service === 'firebase.storage') {
        this.extractRulesFromService(service.body, '', 'firebase.storage', this.storageRules)
      }
    }
  }

  /**
   * Extract rules from a service body recursively
   */
  private extractRulesFromService(
    body: MatchBlockNode[],
    basePath: string,
    service: 'cloud.firestore' | 'firebase.storage',
    rules: InternalSecurityRule[]
  ): void {
    for (const block of body) {
      this.processMatchBlock(block, basePath, service, rules)
    }
  }

  /**
   * Process a match block and extract rules
   */
  private processMatchBlock(
    block: MatchBlockNode,
    basePath: string,
    service: 'cloud.firestore' | 'firebase.storage',
    rules: InternalSecurityRule[]
  ): void {
    // Construct path
    let pathPattern = basePath
    if (block.path.raw) {
      const rawPath = block.path.raw.startsWith('/') ? block.path.raw.substring(1) : block.path.raw
      pathPattern = basePath ? `${basePath}/${rawPath}` : `/${rawPath}`
    }

    // Extract allow statements
    const operations: InternalSecurityRule['operations'] = {}

    for (const item of block.body) {
      if (item.type === 'AllowStatement') {
        const allowStmt = item as AllowStatementNode
        for (const op of allowStmt.operations) {
          const condition = allowStmt.condition
            ? this.expressionToString(allowStmt.condition)
            : 'true'
          operations[op] = condition
        }
      } else if (item.type === 'MatchBlock') {
        // Recursively process nested match blocks
        this.processMatchBlock(item as MatchBlockNode, pathPattern, service, rules)
      }
    }

    // Add rule if there are operations
    if (Object.keys(operations).length > 0) {
      rules.push({
        pattern: pathPattern.replace(/\/+/g, '/'),
        service,
        operations,
      })
    }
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
      case 'ArrayLiteral':
        const elements = expr.elements.map((el: any) => this.expressionToString(el)).join(', ')
        return `[${elements}]`
      default:
        return 'true'
    }
  }

  /**
   * Find the first matching rule for a given path
   */
  private findMatchingRule(
    rules: InternalSecurityRule[],
    path: string
  ): { rule: InternalSecurityRule; wildcards: Record<string, string> } | null {
    for (const rule of rules) {
      const result = matchPath(rule.pattern, path)
      if (result.matches) {
        return { rule, wildcards: result.wildcards }
      }
    }
    return null
  }

  /**
   * Get the expression for a specific operation from a rule
   */
  private getOperationExpression(
    match: { rule: InternalSecurityRule; wildcards: Record<string, string> },
    operation: string
  ): string | undefined {
    const ops = match.rule.operations

    // Direct operation match
    if (ops[operation as keyof typeof ops]) {
      return ops[operation as keyof typeof ops]
    }

    // Fall back to broader operations
    // read encompasses get and list
    if ((operation === 'get' || operation === 'list') && ops.read) {
      return ops.read
    }

    // write encompasses create, update, delete
    if ((operation === 'create' || operation === 'update' || operation === 'delete') && ops.write) {
      return ops.write
    }

    return undefined
  }

  /**
   * Build the evaluation context based on resource type
   */
  private buildEvaluationContext(
    context: UnifiedRuleContext,
    wildcards: Record<string, string>
  ): EvaluatorContext {
    const { resourceType, operation, path, auth, resource, request } = context

    // Build auth context
    const authContext: AuthContext | null = auth
      ? {
          uid: auth.uid,
          token: auth.token as Record<string, unknown>,
        }
      : null

    // Map operation to request method
    const methodMap: Record<string, 'get' | 'list' | 'create' | 'update' | 'delete'> = {
      read: 'get',
      get: 'get',
      list: 'list',
      write: 'update',
      create: 'create',
      update: 'update',
      delete: 'delete',
    }
    const method = methodMap[operation] || 'get'

    // Base evaluation context
    const baseContext: EvaluatorContext = {
      request: {
        auth: authContext,
        resource: {
          data: (request?.data as Record<string, unknown>) || {},
        },
        method,
        path,
        time: new Date(),
      },
      resource: null,
      database: 'default',
    }

    if (resourceType === 'firestore') {
      // Firestore resource context
      if (resource) {
        const resourceData = resource as Record<string, unknown>
        baseContext.resource = {
          data: resourceData.data as Record<string, unknown> || resourceData,
          id: this.extractDocumentId(path),
          __name__: path,
        }
      }
    } else {
      // Storage resource context
      if (resource) {
        const storageResource = resource as Partial<StorageResourceContext>
        baseContext.storageResource = {
          name: storageResource.name || path,
          bucket: storageResource.bucket || 'default',
          size: storageResource.size || 0,
          contentType: storageResource.contentType || 'application/octet-stream',
          generation: storageResource.generation || 1,
          metageneration: storageResource.metageneration || 1,
          metadata: storageResource.metadata || {},
          crc32c: storageResource.crc32c || '',
          md5Hash: storageResource.md5Hash || '',
          etag: storageResource.etag || '',
          timeCreated: storageResource.timeCreated || Date.now(),
          updated: storageResource.updated || Date.now(),
        }
      } else {
        // Default storage resource for new uploads
        baseContext.storageResource = null
      }
    }

    return baseContext
  }

  /**
   * Extract document ID from path
   */
  private extractDocumentId(path: string): string {
    const parts = path.split('/')
    return parts[parts.length - 1]
  }

  /**
   * Substitute wildcard values in an expression
   *
   * This replaces wildcard identifiers (like `userId`) with their
   * actual string values from the path match. This allows expressions
   * like `request.auth.uid == userId` to work correctly.
   *
   * The substitution is careful to only replace standalone identifiers,
   * not substrings of larger identifiers (e.g., `userId` but not `userIdValue`)
   */
  private substituteWildcards(expression: string, wildcards: Record<string, string>): string {
    let result = expression

    for (const [name, value] of Object.entries(wildcards)) {
      // Use word boundaries to avoid replacing partial matches
      // Replace the wildcard identifier with its quoted string value
      const pattern = new RegExp(`\\b${this.escapeRegex(name)}\\b`, 'g')
      result = result.replace(pattern, `"${this.escapeStringValue(value)}"`)
    }

    return result
  }

  /**
   * Escape special regex characters in a string
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  /**
   * Escape special characters in a string value for use in expression
   */
  private escapeStringValue(str: string): string {
    return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Creates a new UnifiedRuleEvaluator instance
 *
 * @param rules - Firebase Security Rules source string
 * @returns A new UnifiedRuleEvaluator instance
 *
 * @example
 * ```typescript
 * const evaluator = createUnifiedRuleEvaluator(`
 *   rules_version = '2';
 *   service cloud.firestore {
 *     match /databases/{database}/documents {
 *       match /users/{userId} {
 *         allow read, write: if request.auth.uid == userId;
 *       }
 *     }
 *   }
 * `)
 *
 * const result = await evaluator.evaluate({
 *   resourceType: 'firestore',
 *   operation: 'read',
 *   path: '/databases/(default)/documents/users/123',
 *   auth: { uid: '123', token: {} }
 * })
 * ```
 */
export function createUnifiedRuleEvaluator(rules: string): UnifiedRuleEvaluator {
  return new UnifiedRuleEvaluator(rules)
}
