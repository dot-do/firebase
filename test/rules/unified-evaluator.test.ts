/**
 * Tests for the Unified Rule Evaluator
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  UnifiedRuleEvaluator,
  createUnifiedRuleEvaluator,
  type ResourceType,
  type UnifiedRuleContext,
} from '../../src/rules/unified-evaluator.js'

describe('UnifiedRuleEvaluator', () => {
  const firestoreRules = `
    rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /users/{userId} {
          allow read, write: if request.auth != null && request.auth.uid == userId;
        }
        match /public/{docId} {
          allow read: if true;
          allow write: if request.auth != null;
        }
      }
    }
  `

  const storageRules = `
    rules_version = '2';
    service firebase.storage {
      match /b/{bucket}/o {
        match /users/{userId}/{allPaths=**} {
          allow read, write: if request.auth != null && request.auth.uid == userId;
        }
        match /public/{allPaths=**} {
          allow read: if true;
          allow write: if request.auth != null;
        }
      }
    }
  `

  const combinedRules = `
    rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /users/{userId} {
          allow read, write: if request.auth != null && request.auth.uid == userId;
        }
      }
    }
    service firebase.storage {
      match /b/{bucket}/o {
        match /users/{userId}/{allPaths=**} {
          allow read, write: if request.auth != null && request.auth.uid == userId;
        }
      }
    }
  `

  describe('Firestore Rules Evaluation', () => {
    let evaluator: UnifiedRuleEvaluator

    beforeEach(() => {
      evaluator = createUnifiedRuleEvaluator(firestoreRules)
    })

    it('should allow read when auth uid matches userId', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/users/user123',
        auth: { uid: 'user123', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should deny read when auth uid does not match userId', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/users/user123',
        auth: { uid: 'differentUser', token: {} },
      })

      expect(result.allowed).toBe(false)
    })

    it('should deny read when no auth is provided', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/users/user123',
      })

      expect(result.allowed).toBe(false)
    })

    it('should allow public read without auth', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/public/doc1',
      })

      expect(result.allowed).toBe(true)
    })

    it('should deny public write without auth', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'write',
        path: '/databases/(default)/documents/public/doc1',
      })

      expect(result.allowed).toBe(false)
    })

    it('should allow public write with auth', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'write',
        path: '/databases/(default)/documents/public/doc1',
        auth: { uid: 'anyUser', token: {} },
      })

      expect(result.allowed).toBe(true)
    })
  })

  describe('Storage Rules Evaluation', () => {
    let evaluator: UnifiedRuleEvaluator

    beforeEach(() => {
      evaluator = createUnifiedRuleEvaluator(storageRules)
    })

    it('should allow read when auth uid matches userId', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'storage',
        operation: 'read',
        path: '/b/my-bucket/o/users/user123/profile.jpg',
        auth: { uid: 'user123', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should deny read when auth uid does not match userId', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'storage',
        operation: 'read',
        path: '/b/my-bucket/o/users/user123/profile.jpg',
        auth: { uid: 'differentUser', token: {} },
      })

      expect(result.allowed).toBe(false)
    })

    it('should allow public read without auth', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'storage',
        operation: 'read',
        path: '/b/my-bucket/o/public/image.jpg',
      })

      expect(result.allowed).toBe(true)
    })

    it('should deny public write without auth', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'storage',
        operation: 'write',
        path: '/b/my-bucket/o/public/image.jpg',
      })

      expect(result.allowed).toBe(false)
    })
  })

  describe('Combined Firestore and Storage Rules', () => {
    let evaluator: UnifiedRuleEvaluator

    beforeEach(() => {
      evaluator = createUnifiedRuleEvaluator(combinedRules)
    })

    it('should evaluate Firestore rules correctly', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/users/user123',
        auth: { uid: 'user123', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should evaluate Storage rules correctly', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'storage',
        operation: 'read',
        path: '/b/my-bucket/o/users/user123/file.txt',
        auth: { uid: 'user123', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should deny when no matching rule exists', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/other/doc',
        auth: { uid: 'user123', token: {} },
      })

      expect(result.allowed).toBe(false)
      expect(result.reason).toContain('No matching rule')
    })
  })

  describe('updateRules', () => {
    it('should update rules and apply new rules', async () => {
      const evaluator = createUnifiedRuleEvaluator(`
        rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /docs/{docId} {
              allow read: if false;
            }
          }
        }
      `)

      // Initially denied
      let result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/docs/doc1',
      })
      expect(result.allowed).toBe(false)

      // Update rules
      evaluator.updateRules(`
        rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /docs/{docId} {
              allow read: if true;
            }
          }
        }
      `)

      // Now allowed
      result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'read',
        path: '/databases/(default)/documents/docs/doc1',
      })
      expect(result.allowed).toBe(true)
    })
  })

  describe('Operation Fallback', () => {
    let evaluator: UnifiedRuleEvaluator

    beforeEach(() => {
      evaluator = createUnifiedRuleEvaluator(`
        rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /data/{docId} {
              allow read: if true;
              allow write: if request.auth != null;
            }
          }
        }
      `)
    })

    it('should use read rule for get operation', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'get',
        path: '/databases/(default)/documents/data/doc1',
      })

      expect(result.allowed).toBe(true)
    })

    it('should use read rule for list operation', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'list',
        path: '/databases/(default)/documents/data/doc1',
      })

      expect(result.allowed).toBe(true)
    })

    it('should use write rule for create operation', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'create',
        path: '/databases/(default)/documents/data/doc1',
        auth: { uid: 'user', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should use write rule for update operation', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'update',
        path: '/databases/(default)/documents/data/doc1',
        auth: { uid: 'user', token: {} },
      })

      expect(result.allowed).toBe(true)
    })

    it('should use write rule for delete operation', async () => {
      const result = await evaluator.evaluate({
        resourceType: 'firestore',
        operation: 'delete',
        path: '/databases/(default)/documents/data/doc1',
        auth: { uid: 'user', token: {} },
      })

      expect(result.allowed).toBe(true)
    })
  })

  describe('Factory Function', () => {
    it('should create evaluator using factory function', async () => {
      const evaluator = createUnifiedRuleEvaluator(firestoreRules)
      expect(evaluator).toBeInstanceOf(UnifiedRuleEvaluator)
    })

    it('should have getRawRules method', () => {
      const evaluator = createUnifiedRuleEvaluator(firestoreRules)
      expect(evaluator.getRawRules()).toBe(firestoreRules)
    })

    it('should have getEvaluator method', () => {
      const evaluator = createUnifiedRuleEvaluator(firestoreRules)
      expect(evaluator.getEvaluator()).toBeDefined()
    })
  })
})
