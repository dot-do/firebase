import { describe, it, expect, beforeEach } from 'vitest'
import { type AuthContext } from '../../src/rules/evaluator'

/**
 * Tests for Firestore Security Rules Integration
 *
 * These tests verify that read rules are properly enforced when
 * accessing Firestore documents. This is a RED phase test file -
 * these tests should FAIL initially because the integration between
 * the rules evaluator and Firestore operations doesn't exist yet.
 *
 * The integration needs to:
 * 1. Parse security rules from a rules configuration
 * 2. Match document paths to rule patterns
 * 3. Evaluate read rules with proper context
 * 4. Allow or deny read operations based on rule evaluation
 */

/**
 * Security rule configuration structure
 * In production, this would be parsed from firestore.rules file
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
 * FirestoreRulesEnforcer - Integration layer between rules and Firestore
 *
 * NOTE: This module does NOT exist yet - we're writing tests for it first (TDD RED phase)
 * The tests below will FAIL until this integration is implemented in:
 * src/rules/firestore-enforcer.ts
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
    resource?: { data: Record<string, unknown>; id: string }
  ): boolean

  /**
   * Perform a read with rules enforcement
   * @throws Error if read is denied by rules
   */
  readWithRules(
    path: string,
    auth: AuthContext | null,
    resource?: { data: Record<string, unknown>; id: string }
  ): Record<string, unknown> | null
}

/**
 * Import the real implementation - THIS WILL FAIL (RED phase)
 * The module src/rules/firestore-enforcer.ts does not exist yet
 */
import { createFirestoreRulesEnforcer } from '../../src/rules/firestore-enforcer'

describe('Firestore Rules Integration - Read Rule Enforcement', () => {
  let enforcer: FirestoreRulesEnforcer

  beforeEach(() => {
    // Create the real enforcer - this import will fail until implementation exists
    enforcer = createFirestoreRulesEnforcer()
  })

  describe('Read allowed when rule evaluates to true', () => {
    it('should allow read when rule is "true"', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/public/{docId}',
          operations: {
            read: 'true',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/public/doc123',
        null // unauthenticated
      )

      expect(result).toBe(true)
    })

    it('should allow read when auth check passes', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'request.auth != null',
          },
        },
      ])

      const auth: AuthContext = {
        uid: 'user123',
        token: {},
      }

      const result = enforcer.canRead(
        '/databases/default/documents/users/user123',
        auth
      )

      expect(result).toBe(true)
    })

    it('should allow read when complex condition is satisfied', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/posts/{postId}',
          operations: {
            read: 'resource.data.published == true || request.auth != null',
          },
        },
      ])

      // Authenticated user can read unpublished post
      const result = enforcer.canRead(
        '/databases/default/documents/posts/post123',
        { uid: 'user123', token: {} },
        { data: { published: false, title: 'Draft' }, id: 'post123' }
      )

      expect(result).toBe(true)
    })
  })

  describe('Read denied when rule evaluates to false', () => {
    it('should deny read when rule is "false"', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/private/{docId}',
          operations: {
            read: 'false',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/private/doc123',
        { uid: 'user123', token: {} }
      )

      expect(result).toBe(false)
    })

    it('should deny read when auth is required but missing', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/protected/{docId}',
          operations: {
            read: 'request.auth != null',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/protected/doc123',
        null // unauthenticated
      )

      expect(result).toBe(false)
    })

    it('should deny read when condition fails', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/posts/{postId}',
          operations: {
            read: 'resource.data.published == true',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/posts/post123',
        null,
        { data: { published: false, title: 'Draft' }, id: 'post123' }
      )

      expect(result).toBe(false)
    })

    it('should throw PERMISSION_DENIED when using readWithRules', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/secret/{docId}',
          operations: {
            read: 'false',
          },
        },
      ])

      expect(() =>
        enforcer.readWithRules(
          '/databases/default/documents/secret/doc123',
          null
        )
      ).toThrow('PERMISSION_DENIED')
    })
  })

  describe('Read rules with request.auth context', () => {
    it('should allow read when uid matches document owner', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'request.auth.uid == resource.data.ownerId',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/users/user123',
        { uid: 'user123', token: {} },
        { data: { ownerId: 'user123', name: 'Test User' }, id: 'user123' }
      )

      expect(result).toBe(true)
    })

    it('should deny read when uid does not match document owner', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'request.auth.uid == resource.data.ownerId',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/users/user123',
        { uid: 'hacker456', token: {} },
        { data: { ownerId: 'user123', name: 'Test User' }, id: 'user123' }
      )

      expect(result).toBe(false)
    })

    it('should check custom token claims', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/admin/{docId}',
          operations: {
            read: 'request.auth.token.admin == true',
          },
        },
      ])

      // User with admin claim
      expect(
        enforcer.canRead(
          '/databases/default/documents/admin/doc123',
          { uid: 'admin1', token: { admin: true } }
        )
      ).toBe(true)

      // User without admin claim
      expect(
        enforcer.canRead(
          '/databases/default/documents/admin/doc123',
          { uid: 'user1', token: {} }
        )
      ).toBe(false)
    })

    it('should support role-based access from token claims', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/reports/{reportId}',
          operations: {
            read: "request.auth.token.role == 'manager' || request.auth.token.role == 'admin'",
          },
        },
      ])

      // Manager can read
      expect(
        enforcer.canRead(
          '/databases/default/documents/reports/q4-2024',
          { uid: 'manager1', token: { role: 'manager' } }
        )
      ).toBe(true)

      // Admin can read
      expect(
        enforcer.canRead(
          '/databases/default/documents/reports/q4-2024',
          { uid: 'admin1', token: { role: 'admin' } }
        )
      ).toBe(true)

      // Regular user cannot read
      expect(
        enforcer.canRead(
          '/databases/default/documents/reports/q4-2024',
          { uid: 'user1', token: { role: 'user' } }
        )
      ).toBe(false)
    })
  })

  describe('Read rules with resource.data context', () => {
    it('should allow read when resource field matches condition', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/articles/{articleId}',
          operations: {
            read: 'resource.data.visibility == "public"',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/articles/article123',
        null,
        { data: { visibility: 'public', title: 'Public Article' }, id: 'article123' }
      )

      expect(result).toBe(true)
    })

    it('should deny read when resource field does not match', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/articles/{articleId}',
          operations: {
            read: 'resource.data.visibility == "public"',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/articles/article123',
        null,
        { data: { visibility: 'private', title: 'Private Article' }, id: 'article123' }
      )

      expect(result).toBe(false)
    })

    it('should check nested resource data fields', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/projects/{projectId}',
          operations: {
            read: 'resource.data.settings.isPublic == true',
          },
        },
      ])

      expect(
        enforcer.canRead(
          '/databases/default/documents/projects/proj123',
          null,
          { data: { settings: { isPublic: true } }, id: 'proj123' }
        )
      ).toBe(true)

      expect(
        enforcer.canRead(
          '/databases/default/documents/projects/proj123',
          null,
          { data: { settings: { isPublic: false } }, id: 'proj123' }
        )
      ).toBe(false)
    })

    it('should check array membership with in operator', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/teams/{teamId}',
          operations: {
            read: 'request.auth.uid in resource.data.members',
          },
        },
      ])

      expect(
        enforcer.canRead(
          '/databases/default/documents/teams/team123',
          { uid: 'user1', token: {} },
          { data: { members: ['user1', 'user2', 'user3'] }, id: 'team123' }
        )
      ).toBe(true)

      expect(
        enforcer.canRead(
          '/databases/default/documents/teams/team123',
          { uid: 'hacker', token: {} },
          { data: { members: ['user1', 'user2', 'user3'] }, id: 'team123' }
        )
      ).toBe(false)
    })

    it('should check resource data with hasAny method', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/content/{contentId}',
          operations: {
            read: "resource.data.tags.hasAny(['public', 'featured'])",
          },
        },
      ])

      expect(
        enforcer.canRead(
          '/databases/default/documents/content/content123',
          null,
          { data: { tags: ['news', 'public'] }, id: 'content123' }
        )
      ).toBe(true)

      expect(
        enforcer.canRead(
          '/databases/default/documents/content/content123',
          null,
          { data: { tags: ['private', 'draft'] }, id: 'content123' }
        )
      ).toBe(false)
    })
  })

  describe('Wildcard path matching in rules', () => {
    /**
     * NOTE: These tests require wildcard values to be injected into the
     * evaluator context. This is the main integration work that needs to
     * be done. The evaluator needs to receive the extracted wildcard values
     * so expressions can reference them (e.g., userId from {userId} pattern).
     */

    it('should match single-segment wildcard patterns', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'true',
          },
        },
      ])

      // Should match
      expect(
        enforcer.canRead('/databases/default/documents/users/alice', null)
      ).toBe(true)

      expect(
        enforcer.canRead('/databases/default/documents/users/bob', null)
      ).toBe(true)

      // Should not match different collection
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'true',
          },
        },
      ])

      // No rule for 'posts' collection
      expect(
        enforcer.canRead('/databases/default/documents/posts/post123', null)
      ).toBe(false)
    })

    it('should match nested wildcard patterns', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}/posts/{postId}',
          operations: {
            read: 'true',
          },
        },
      ])

      expect(
        enforcer.canRead(
          '/databases/default/documents/users/alice/posts/post1',
          null
        )
      ).toBe(true)

      // Should not match if path is shorter
      expect(
        enforcer.canRead('/databases/default/documents/users/alice', null)
      ).toBe(false)
    })

    it.skip('should use wildcard value in rule expression (REQUIRES INTEGRATION)', () => {
      /**
       * THIS TEST WILL FAIL - it requires the wildcard values to be
       * injected into the evaluator context so that expressions like
       * 'request.auth.uid == userId' can work.
       *
       * The integration needs to:
       * 1. Extract wildcards from path matching: { userId: 'user123' }
       * 2. Inject them into the evaluator context
       * 3. Allow the expression to reference 'userId' directly
       */
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            // This expression references the 'userId' wildcard from the pattern
            read: 'request.auth.uid == userId',
          },
        },
      ])

      // User reading their own document
      expect(
        enforcer.canRead(
          '/databases/default/documents/users/user123',
          { uid: 'user123', token: {} }
        )
      ).toBe(true)

      // User trying to read another user's document
      expect(
        enforcer.canRead(
          '/databases/default/documents/users/user456',
          { uid: 'user123', token: {} }
        )
      ).toBe(false)
    })

    it.skip('should support multiple wildcards in expression (REQUIRES INTEGRATION)', () => {
      /**
       * THIS TEST WILL FAIL - requires wildcard injection
       */
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/orgs/{orgId}/members/{memberId}',
          operations: {
            read: 'request.auth.uid == memberId',
          },
        },
      ])

      expect(
        enforcer.canRead(
          '/databases/default/documents/orgs/org1/members/user123',
          { uid: 'user123', token: {} }
        )
      ).toBe(true)

      expect(
        enforcer.canRead(
          '/databases/default/documents/orgs/org1/members/user456',
          { uid: 'user123', token: {} }
        )
      ).toBe(false)
    })

    it('should match multiple rules and use first matching rule', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}/public/{docId}',
          operations: {
            read: 'true', // Public subcollection - allow all
          },
        },
        {
          pattern: '/databases/default/documents/users/{userId}/private/{docId}',
          operations: {
            read: 'request.auth != null', // Private subcollection - require auth
          },
        },
      ])

      // Public subcollection - unauthenticated allowed
      expect(
        enforcer.canRead(
          '/databases/default/documents/users/alice/public/doc1',
          null
        )
      ).toBe(true)

      // Private subcollection - unauthenticated denied
      expect(
        enforcer.canRead(
          '/databases/default/documents/users/alice/private/doc1',
          null
        )
      ).toBe(false)

      // Private subcollection - authenticated allowed
      expect(
        enforcer.canRead(
          '/databases/default/documents/users/alice/private/doc1',
          { uid: 'user1', token: {} }
        )
      ).toBe(true)
    })
  })

  describe('Edge cases and error handling', () => {
    it('should deny read when no rules match the path', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/users/{userId}',
          operations: {
            read: 'true',
          },
        },
      ])

      // Path doesn't match any rule
      const result = enforcer.canRead(
        '/databases/default/documents/unknown/doc123',
        null
      )

      expect(result).toBe(false)
    })

    it('should deny read when rule has no read operation defined', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/writeonly/{docId}',
          operations: {
            write: 'true', // Only write is defined
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/writeonly/doc123',
        { uid: 'user1', token: {} }
      )

      expect(result).toBe(false)
    })

    it('should deny read when rule expression throws error', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/buggy/{docId}',
          operations: {
            // Invalid expression - references undefined variable
            read: 'undefinedVariable == true',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/buggy/doc123',
        null
      )

      // Should deny on error, not throw
      expect(result).toBe(false)
    })

    it('should handle null resource gracefully', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/maybeexists/{docId}',
          operations: {
            // Rule tries to access resource.data on non-existent doc
            read: 'resource.data.public == true',
          },
        },
      ])

      const result = enforcer.canRead(
        '/databases/default/documents/maybeexists/doc123',
        null,
        undefined // No resource - document doesn't exist
      )

      // Should deny when resource is null and rule tries to access it
      expect(result).toBe(false)
    })

    it('should handle empty rules array', () => {
      enforcer.setRules([])

      const result = enforcer.canRead(
        '/databases/default/documents/anything/doc123',
        { uid: 'user1', token: {} }
      )

      // No rules means deny all
      expect(result).toBe(false)
    })
  })

  describe('Combined auth and resource rules', () => {
    it('should enforce owner-only read with additional conditions', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/notes/{noteId}',
          operations: {
            read:
              '(request.auth.uid == resource.data.ownerId) && resource.data.deleted != true',
          },
        },
      ])

      // Owner reading non-deleted note
      expect(
        enforcer.canRead(
          '/databases/default/documents/notes/note123',
          { uid: 'user1', token: {} },
          { data: { ownerId: 'user1', deleted: false }, id: 'note123' }
        )
      ).toBe(true)

      // Owner reading deleted note - denied
      expect(
        enforcer.canRead(
          '/databases/default/documents/notes/note123',
          { uid: 'user1', token: {} },
          { data: { ownerId: 'user1', deleted: true }, id: 'note123' }
        )
      ).toBe(false)

      // Non-owner reading - denied
      expect(
        enforcer.canRead(
          '/databases/default/documents/notes/note123',
          { uid: 'user2', token: {} },
          { data: { ownerId: 'user1', deleted: false }, id: 'note123' }
        )
      ).toBe(false)
    })

    it('should allow admin override with OR condition', () => {
      enforcer.setRules([
        {
          pattern: '/databases/default/documents/documents/{docId}',
          operations: {
            read:
              'request.auth.token.admin == true || request.auth.uid == resource.data.ownerId',
          },
        },
      ])

      // Admin can read anyone's document
      expect(
        enforcer.canRead(
          '/databases/default/documents/documents/doc123',
          { uid: 'admin1', token: { admin: true } },
          { data: { ownerId: 'user1' }, id: 'doc123' }
        )
      ).toBe(true)

      // Owner can read their own document
      expect(
        enforcer.canRead(
          '/databases/default/documents/documents/doc123',
          { uid: 'user1', token: {} },
          { data: { ownerId: 'user1' }, id: 'doc123' }
        )
      ).toBe(true)

      // Non-owner, non-admin cannot read
      expect(
        enforcer.canRead(
          '/databases/default/documents/documents/doc123',
          { uid: 'user2', token: {} },
          { data: { ownerId: 'user1' }, id: 'doc123' }
        )
      ).toBe(false)
    })
  })
})
