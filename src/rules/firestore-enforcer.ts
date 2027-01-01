/**
 * Firestore Rules Enforcer
 *
 * Integration layer between Firebase Security Rules and Firestore operations.
 * This module evaluates read rules against the appropriate context and enforces
 * access control decisions.
 */

import { RulesEvaluator, type AuthContext, type EvaluatorContext } from './evaluator.js'
import { matchPath } from './path-matcher.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Security rule configuration structure
 */
export interface SecurityRule {
  pattern: string
  operations: {
    read?: string  // Expression to evaluate
    write?: string
    create?: string
    update?: string
    delete?: string
  }
}

/**
 * Resource context for rule evaluation
 */
export interface ResourceData {
  data: Record<string, unknown>
  id: string
}

/**
 * FirestoreRulesEnforcer interface
 */
export interface FirestoreRulesEnforcer {
  /**
   * Configure security rules
   */
  setRules(rules: SecurityRule[]): void

  /**
   * Check if a read operation is allowed
   * @param path - Document path
   * @param auth - Authentication context (null if unauthenticated)
   * @param resource - Existing document data (for read rules that check resource.data)
   * @returns true if read is allowed, false otherwise
   */
  canRead(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): boolean

  /**
   * Perform a read with rules enforcement
   * @throws Error if read is denied by rules
   */
  readWithRules(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): Record<string, unknown> | null

  /**
   * Check if a write operation is allowed
   * @param path - Document path
   * @param auth - Authentication context (null if unauthenticated)
   * @param resource - Existing document data (for update/delete rules)
   * @param newData - New document data being written (for create/update rules)
   * @returns true if write is allowed, false otherwise
   */
  canWrite(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): boolean

  /**
   * Check if a create operation is allowed
   * @param path - Document path
   * @param auth - Authentication context (null if unauthenticated)
   * @param newData - New document data being created
   * @returns true if create is allowed, false otherwise
   */
  canCreate(
    path: string,
    auth: AuthContext | null,
    newData?: Record<string, unknown>
  ): boolean

  /**
   * Check if an update operation is allowed
   * @param path - Document path
   * @param auth - Authentication context (null if unauthenticated)
   * @param resource - Existing document data
   * @param newData - New document data after update
   * @returns true if update is allowed, false otherwise
   */
  canUpdate(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): boolean

  /**
   * Check if a delete operation is allowed
   * @param path - Document path
   * @param auth - Authentication context (null if unauthenticated)
   * @param resource - Existing document data
   * @returns true if delete is allowed, false otherwise
   */
  canDelete(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): boolean

  /**
   * Perform a write with rules enforcement
   * @throws Error if write is denied by rules
   */
  writeWithRules(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): void
}

// ============================================================================
// Implementation
// ============================================================================

class FirestoreRulesEnforcerImpl implements FirestoreRulesEnforcer {
  private rules: SecurityRule[] = []
  private evaluator: RulesEvaluator

  constructor() {
    this.evaluator = new RulesEvaluator()
  }

  setRules(rules: SecurityRule[]): void {
    this.rules = rules
  }

  canRead(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): boolean {
    // Find matching rule
    const matchingRule = this.findMatchingRule(path)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // No read operation defined = deny
    if (!matchingRule.rule.operations.read) {
      return false
    }

    // Evaluate the read rule expression
    try {
      const context = this.buildContext(path, auth, resource, matchingRule.wildcards)
      const result = this.evaluator.evaluate(matchingRule.rule.operations.read, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  readWithRules(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): Record<string, unknown> | null {
    if (!this.canRead(path, auth, resource)) {
      throw new Error('PERMISSION_DENIED: Missing or insufficient permissions.')
    }

    return resource?.data ?? null
  }

  canWrite(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): boolean {
    // Find matching rule
    const matchingRule = this.findMatchingRule(path)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // Check for write operation first, then fall back to create/update/delete
    const writeExpression = matchingRule.rule.operations.write

    // No write operation defined = deny
    if (!writeExpression) {
      return false
    }

    // Evaluate the write rule expression
    try {
      const context = this.buildWriteContext(path, auth, resource, newData, 'update', matchingRule.wildcards)
      const result = this.evaluator.evaluate(writeExpression, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  canCreate(
    path: string,
    auth: AuthContext | null,
    newData?: Record<string, unknown>
  ): boolean {
    // Find matching rule
    const matchingRule = this.findMatchingRule(path)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // Check for create operation first, then fall back to write
    const createExpression = matchingRule.rule.operations.create ?? matchingRule.rule.operations.write

    // No create/write operation defined = deny
    if (!createExpression) {
      return false
    }

    // Evaluate the create rule expression
    try {
      const context = this.buildWriteContext(path, auth, undefined, newData, 'create', matchingRule.wildcards)
      const result = this.evaluator.evaluate(createExpression, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  canUpdate(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): boolean {
    // Find matching rule
    const matchingRule = this.findMatchingRule(path)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // Check for update operation first, then fall back to write
    const updateExpression = matchingRule.rule.operations.update ?? matchingRule.rule.operations.write

    // No update/write operation defined = deny
    if (!updateExpression) {
      return false
    }

    // Evaluate the update rule expression
    try {
      const context = this.buildWriteContext(path, auth, resource, newData, 'update', matchingRule.wildcards)
      const result = this.evaluator.evaluate(updateExpression, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  canDelete(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData
  ): boolean {
    // Find matching rule
    const matchingRule = this.findMatchingRule(path)

    // No matching rule = deny
    if (!matchingRule) {
      return false
    }

    // Check for delete operation first, then fall back to write
    const deleteExpression = matchingRule.rule.operations.delete ?? matchingRule.rule.operations.write

    // No delete/write operation defined = deny
    if (!deleteExpression) {
      return false
    }

    // Evaluate the delete rule expression
    try {
      const context = this.buildWriteContext(path, auth, resource, undefined, 'delete', matchingRule.wildcards)
      const result = this.evaluator.evaluate(deleteExpression, context)
      return result === true
    } catch {
      // On error, deny access
      return false
    }
  }

  writeWithRules(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>
  ): void {
    if (!this.canWrite(path, auth, resource, newData)) {
      throw new Error('PERMISSION_DENIED: Missing or insufficient permissions.')
    }
  }

  /**
   * Find the first rule that matches the given path
   */
  private findMatchingRule(path: string): { rule: SecurityRule; wildcards: Record<string, string> } | null {
    for (const rule of this.rules) {
      const result = matchPath(rule.pattern, path)
      if (result.matches) {
        return { rule, wildcards: result.wildcards }
      }
    }
    return null
  }

  /**
   * Build the evaluator context from auth and resource
   */
  private buildContext(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    _wildcards?: Record<string, string>
  ): EvaluatorContext {
    return {
      request: {
        auth,
        resource: {
          data: resource?.data ?? {},
        },
        method: 'get',
        path,
        time: new Date(),
      },
      resource: resource
        ? {
            data: resource.data,
            id: resource.id,
            __name__: path,
          }
        : null,
      database: 'default',
    }
  }

  /**
   * Build the evaluator context for write operations
   * Includes request.resource for the incoming data
   */
  private buildWriteContext(
    path: string,
    auth: AuthContext | null,
    resource?: ResourceData,
    newData?: Record<string, unknown>,
    method: 'create' | 'update' | 'delete' = 'update',
    _wildcards?: Record<string, string>
  ): EvaluatorContext {
    return {
      request: {
        auth,
        resource: {
          data: newData ?? {},
        },
        method,
        path,
        time: new Date(),
      },
      resource: resource
        ? {
            data: resource.data,
            id: resource.id,
            __name__: path,
          }
        : null,
      database: 'default',
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Creates a new FirestoreRulesEnforcer instance
 */
export function createFirestoreRulesEnforcer(): FirestoreRulesEnforcer {
  return new FirestoreRulesEnforcerImpl()
}
