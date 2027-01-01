/**
 * Firebase Storage Rules Enforcer Tests
 *
 * Tests for the integration between Firebase Security Rules and Storage operations.
 * Verifies that the StorageRulesEnforcer correctly evaluates rules for read, write,
 * and delete operations on storage objects.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  StorageRulesEnforcer,
  createStorageRulesEnforcer,
  type StorageRulesConfig,
  type StorageResource,
} from '../../src/storage/rules-enforcer'
import type { AuthContext } from '../../src/rules/evaluator'

// ============================================================================
// Test Constants
// ============================================================================

const TEST_PROJECT = 'test-project'
const TEST_BUCKET = 'test-project.appspot.com'

// ============================================================================
// Test Rules
// ============================================================================

const openRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if true;
    }
  }
}
`

const authenticatedRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if request.auth != null;
    }
  }
}
`

const userPathRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
`

const publicReadPrivateWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /public/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
    }
    match /private/{allPaths=**} {
      allow read, write: if request.auth != null;
    }
  }
}
`

const contentTypeRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /images/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.contentType.matches('image/.*');
    }
  }
}
`

const sizeRestrictedRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /uploads/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.size < 5000000;
    }
  }
}
`

const denyAllRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
`

// ============================================================================
// Helper Functions
// ============================================================================

function createAuthContext(uid: string, email?: string): AuthContext {
  return {
    uid,
    token: {
      email,
      email_verified: !!email,
    },
  }
}

function createStorageResource(
  path: string,
  options?: Partial<StorageResource>
): StorageResource {
  return {
    name: path,
    bucket: TEST_BUCKET,
    size: options?.size ?? 1024,
    contentType: options?.contentType ?? 'application/octet-stream',
    generation: options?.generation ?? 1,
    metageneration: options?.metageneration ?? 1,
    metadata: options?.metadata ?? {},
    crc32c: options?.crc32c ?? 'AAAA',
    md5Hash: options?.md5Hash ?? 'AAAA',
    etag: options?.etag ?? '"etag"',
    timeCreated: options?.timeCreated ?? Date.now(),
    updated: options?.updated ?? Date.now(),
  }
}

// ============================================================================
// Tests
// ============================================================================

describe('StorageRulesEnforcer', () => {
  describe('Constructor and Configuration', () => {
    it('should create an enforcer with valid rules', () => {
      const enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
      expect(enforcer).toBeDefined()
      expect(enforcer.getBucket()).toBe(TEST_BUCKET)
    })

    it('should allow setting a custom bucket', () => {
      const enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
        bucket: 'custom-bucket',
      })
      expect(enforcer.getBucket()).toBe('custom-bucket')
    })

    it('should throw on invalid rules', () => {
      expect(() => {
        new StorageRulesEnforcer({
          rules: 'invalid rules syntax',
          projectId: TEST_PROJECT,
        })
      }).toThrow(/Failed to parse/)
    })

    it('should use factory function to create enforcer', () => {
      const enforcer = createStorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
      expect(enforcer).toBeInstanceOf(StorageRulesEnforcer)
    })
  })

  describe('Open Rules (allow all)', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow unauthenticated read', async () => {
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(true)
    })

    it('should allow unauthenticated write', async () => {
      const result = await enforcer.canWrite('test/file.txt')
      expect(result).toBe(true)
    })

    it('should allow unauthenticated delete', async () => {
      const result = await enforcer.canDelete('test/file.txt')
      expect(result).toBe(true)
    })

    it('should allow authenticated read', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('test/file.txt', auth)
      expect(result).toBe(true)
    })
  })

  describe('Deny All Rules', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: denyAllRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny unauthenticated read', async () => {
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(false)
    })

    it('should deny unauthenticated write', async () => {
      const result = await enforcer.canWrite('test/file.txt')
      expect(result).toBe(false)
    })

    it('should deny authenticated read', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('test/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should deny authenticated write', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('test/file.txt', auth)
      expect(result).toBe(false)
    })
  })

  describe('Authenticated Rules (require auth)', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: authenticatedRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny unauthenticated read', async () => {
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(false)
    })

    it('should deny unauthenticated write', async () => {
      const result = await enforcer.canWrite('test/file.txt')
      expect(result).toBe(false)
    })

    it('should allow authenticated read', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('test/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow authenticated write', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('test/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow authenticated delete', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canDelete('test/file.txt', auth)
      expect(result).toBe(true)
    })
  })

  describe('User Path Rules (owner-based access)', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: userPathRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow owner to read their files', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('users/user123/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to write their files', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('users/user123/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to delete their files', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canDelete('users/user123/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should deny reading other users files', async () => {
      const auth = createAuthContext('user456')
      const result = await enforcer.canRead('users/user123/profile.jpg', auth)
      expect(result).toBe(false)
    })

    it('should deny writing other users files', async () => {
      const auth = createAuthContext('user456')
      const result = await enforcer.canWrite('users/user123/profile.jpg', auth)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated access to user files', async () => {
      const result = await enforcer.canRead('users/user123/profile.jpg')
      expect(result).toBe(false)
    })

    it('should handle nested paths within user directory', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('users/user123/documents/report.pdf', auth)
      expect(result).toBe(true)
    })
  })

  describe('Public Read Private Write Rules', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: publicReadPrivateWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow unauthenticated read on public path', async () => {
      const result = await enforcer.canRead('public/images/logo.png')
      expect(result).toBe(true)
    })

    it('should deny unauthenticated write on public path', async () => {
      const result = await enforcer.canWrite('public/images/logo.png')
      expect(result).toBe(false)
    })

    it('should allow authenticated write on public path', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('public/images/logo.png', auth)
      expect(result).toBe(true)
    })

    it('should deny unauthenticated read on private path', async () => {
      const result = await enforcer.canRead('private/secrets/config.json')
      expect(result).toBe(false)
    })

    it('should allow authenticated read on private path', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('private/secrets/config.json', auth)
      expect(result).toBe(true)
    })

    it('should allow authenticated write on private path', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('private/secrets/config.json', auth)
      expect(result).toBe(true)
    })
  })

  describe('Rules with Resource Access (content type)', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: contentTypeRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow unauthenticated read on images path', async () => {
      const result = await enforcer.canRead('images/photo.jpg')
      expect(result).toBe(true)
    })

    it('should allow write with valid image content type', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/photo.jpg', {
        contentType: 'image/jpeg',
      })
      const result = await enforcer.canWrite('images/photo.jpg', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write with image/png content type', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/logo.png', {
        contentType: 'image/png',
      })
      const result = await enforcer.canWrite('images/logo.png', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny write without authentication', async () => {
      const resource = createStorageResource('images/photo.jpg', {
        contentType: 'image/jpeg',
      })
      const result = await enforcer.canWrite('images/photo.jpg', undefined, resource)
      expect(result).toBe(false)
    })
  })

  describe('Update Rules Dynamically', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow read before rule update', async () => {
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(true)
    })

    it('should deny read after updating to authenticated rules', async () => {
      enforcer.updateRules(authenticatedRules)
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(false)
    })

    it('should allow read after updating back to open rules', async () => {
      enforcer.updateRules(authenticatedRules)
      enforcer.updateRules(openRules)
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(true)
    })

    it('should throw on invalid rule update', () => {
      expect(() => {
        enforcer.updateRules('invalid rules')
      }).toThrow(/Failed to parse/)
    })
  })

  describe('Path Normalization', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should handle paths with leading slash', async () => {
      const result = await enforcer.canRead('/test/file.txt')
      expect(result).toBe(true)
    })

    it('should handle paths without leading slash', async () => {
      const result = await enforcer.canRead('test/file.txt')
      expect(result).toBe(true)
    })

    it('should handle deeply nested paths', async () => {
      const result = await enforcer.canRead('a/b/c/d/e/f/g.txt')
      expect(result).toBe(true)
    })

    it('should handle single file paths', async () => {
      const result = await enforcer.canRead('file.txt')
      expect(result).toBe(true)
    })
  })

  describe('No Matching Rules', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      // Rules that only match specific paths
      enforcer = new StorageRulesEnforcer({
        rules: userPathRules, // Only matches /users/{userId}/**
        projectId: TEST_PROJECT,
      })
    })

    it('should deny access to paths not covered by rules', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('other/path/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should deny write to paths not covered by rules', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('documents/file.txt', auth)
      expect(result).toBe(false)
    })
  })

  describe('Bucket Management', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: openRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should return correct bucket name', () => {
      expect(enforcer.getBucket()).toBe(TEST_BUCKET)
    })

    it('should allow setting bucket name', () => {
      enforcer.setBucket('new-bucket')
      expect(enforcer.getBucket()).toBe('new-bucket')
    })
  })

  describe('Firestore Rules (should not match)', () => {
    it('should not extract rules from Firestore service', () => {
      const firestoreRules = `
        rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /{document=**} {
              allow read, write: if true;
            }
          }
        }
      `

      const enforcer = new StorageRulesEnforcer({
        rules: firestoreRules,
        projectId: TEST_PROJECT,
      })

      // No storage rules should be extracted, so deny all
      expect(enforcer.canRead('test/file.txt')).resolves.toBe(false)
    })
  })
})

describe('Storage Rules Integration', () => {
  describe('storage rules with user authentication', () => {
    it('should enforce user-based storage access', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: userPathRules,
        projectId: TEST_PROJECT,
      })

      const userAuth = createAuthContext('alice')

      // Alice can access her own files
      expect(await enforcer.canRead('users/alice/avatar.png', userAuth)).toBe(true)
      expect(await enforcer.canWrite('users/alice/avatar.png', userAuth)).toBe(true)
      expect(await enforcer.canDelete('users/alice/avatar.png', userAuth)).toBe(true)

      // Alice cannot access Bob's files
      expect(await enforcer.canRead('users/bob/avatar.png', userAuth)).toBe(false)
      expect(await enforcer.canWrite('users/bob/avatar.png', userAuth)).toBe(false)
      expect(await enforcer.canDelete('users/bob/avatar.png', userAuth)).toBe(false)
    })
  })

  describe('storage rules with mixed public/private access', () => {
    it('should handle different access levels for different paths', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: publicReadPrivateWriteRules,
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')

      // Public assets - anyone can read
      expect(await enforcer.canRead('public/assets/logo.png')).toBe(true)
      expect(await enforcer.canRead('public/assets/logo.png', auth)).toBe(true)

      // Public assets - only authenticated can write
      expect(await enforcer.canWrite('public/assets/logo.png')).toBe(false)
      expect(await enforcer.canWrite('public/assets/logo.png', auth)).toBe(true)

      // Private data - only authenticated users
      expect(await enforcer.canRead('private/data/config.json')).toBe(false)
      expect(await enforcer.canRead('private/data/config.json', auth)).toBe(true)
      expect(await enforcer.canWrite('private/data/config.json', auth)).toBe(true)
    })
  })
})
