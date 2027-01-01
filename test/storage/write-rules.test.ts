/**
 * Firebase Storage Write Rules Enforcement Tests
 *
 * Comprehensive tests for write rule enforcement in Firebase Storage.
 * Verifies that StorageRulesEnforcer.canWrite() correctly evaluates
 * various rule conditions for write operations.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  StorageRulesEnforcer,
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

const allowAllWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if true;
    }
  }
}
`

const denyAllWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read: if true;
      allow write: if false;
    }
  }
}
`

const authenticatedWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
`

const ownerWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
`

const contentTypeRestrictedRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /images/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.contentType.matches('image/.*');
    }
    match /documents/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.contentType.matches('application/pdf');
    }
  }
}
`

const sizeLimitRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /uploads/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.size < 5242880;
    }
    match /thumbnails/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.size < 102400;
    }
  }
}
`

const metadataValidationRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /validated/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null && resource.metadata.category != null;
    }
  }
}
`

const deleteFollowsWriteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /protected/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
    }
    match /readonly/{allPaths=**} {
      allow read: if true;
      allow write: if false;
    }
  }
}
`

const separateDeleteRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /mixed/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
      allow delete: if false;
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

describe('Storage Write Rule Enforcement', () => {
  describe('Write allowed when rules allow all', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: allowAllWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow write without authentication', async () => {
      const result = await enforcer.canWrite('any/path/file.txt')
      expect(result).toBe(true)
    })

    it('should allow write with authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('any/path/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow write to any path', async () => {
      const paths = [
        'file.txt',
        'folder/file.txt',
        'a/b/c/d/file.txt',
        'users/123/profile.jpg',
      ]

      for (const path of paths) {
        const result = await enforcer.canWrite(path)
        expect(result).toBe(true)
      }
    })

    it('should allow write with any resource', async () => {
      const resource = createStorageResource('test.bin', {
        size: 1000000,
        contentType: 'application/octet-stream',
      })
      const result = await enforcer.canWrite('test.bin', undefined, resource)
      expect(result).toBe(true)
    })
  })

  describe('Write denied when rules deny all', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: denyAllWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny write without authentication', async () => {
      const result = await enforcer.canWrite('any/path/file.txt')
      expect(result).toBe(false)
    })

    it('should deny write with authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('any/path/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should deny write to any path', async () => {
      const auth = createAuthContext('admin')
      const paths = [
        'file.txt',
        'folder/file.txt',
        'a/b/c/d/file.txt',
        'users/admin/profile.jpg',
      ]

      for (const path of paths) {
        const result = await enforcer.canWrite(path, auth)
        expect(result).toBe(false)
      }
    })

    it('should still allow read when write is denied', async () => {
      const readResult = await enforcer.canRead('any/path/file.txt')
      const writeResult = await enforcer.canWrite('any/path/file.txt')
      expect(readResult).toBe(true)
      expect(writeResult).toBe(false)
    })
  })

  describe('Write allowed only for authenticated users', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: authenticatedWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny write without authentication', async () => {
      const result = await enforcer.canWrite('uploads/file.txt')
      expect(result).toBe(false)
    })

    it('should deny write with null auth', async () => {
      const result = await enforcer.canWrite('uploads/file.txt', undefined)
      expect(result).toBe(false)
    })

    it('should allow write with valid authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('uploads/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow write for any authenticated user', async () => {
      const users = ['user1', 'user2', 'admin', 'guest123']

      for (const uid of users) {
        const auth = createAuthContext(uid)
        const result = await enforcer.canWrite(`files/${uid}/data.txt`, auth)
        expect(result).toBe(true)
      }
    })

    it('should allow read without authentication', async () => {
      const result = await enforcer.canRead('uploads/file.txt')
      expect(result).toBe(true)
    })
  })

  describe('Write allowed only for file owner', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: ownerWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow owner to write their own files', async () => {
      const auth = createAuthContext('alice')
      const result = await enforcer.canWrite('users/alice/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to write nested files', async () => {
      const auth = createAuthContext('bob')
      const result = await enforcer.canWrite('users/bob/documents/report.pdf', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to create new files in their directory', async () => {
      const auth = createAuthContext('charlie')
      const resource = createStorageResource('users/charlie/newfile.txt', {
        size: 500,
        contentType: 'text/plain',
      })
      const result = await enforcer.canWrite('users/charlie/newfile.txt', auth, resource)
      expect(result).toBe(true)
    })
  })

  describe('Write denied for wrong user', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: ownerWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny write to another users files', async () => {
      const auth = createAuthContext('alice')
      const result = await enforcer.canWrite('users/bob/profile.jpg', auth)
      expect(result).toBe(false)
    })

    it('should deny write to another users nested files', async () => {
      const auth = createAuthContext('bob')
      const result = await enforcer.canWrite('users/alice/documents/secret.pdf', auth)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated write to user files', async () => {
      const result = await enforcer.canWrite('users/alice/profile.jpg')
      expect(result).toBe(false)
    })

    it('should deny write when uid does not match path', async () => {
      const testCases = [
        { authUid: 'user1', pathUid: 'user2' },
        { authUid: 'admin', pathUid: 'user' },
        { authUid: 'a', pathUid: 'b' },
      ]

      for (const { authUid, pathUid } of testCases) {
        const auth = createAuthContext(authUid)
        const result = await enforcer.canWrite(`users/${pathUid}/file.txt`, auth)
        expect(result).toBe(false)
      }
    })
  })

  describe('Write with content type restrictions', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: contentTypeRestrictedRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow write with matching image content type (image/jpeg)', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/photo.jpg', {
        contentType: 'image/jpeg',
      })
      const result = await enforcer.canWrite('images/photo.jpg', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write with matching image content type (image/png)', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/logo.png', {
        contentType: 'image/png',
      })
      const result = await enforcer.canWrite('images/logo.png', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write with matching image content type (image/gif)', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/animation.gif', {
        contentType: 'image/gif',
      })
      const result = await enforcer.canWrite('images/animation.gif', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write with matching PDF content type', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('documents/report.pdf', {
        contentType: 'application/pdf',
      })
      const result = await enforcer.canWrite('documents/report.pdf', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny write with non-matching content type in images path', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/file.txt', {
        contentType: 'text/plain',
      })
      const result = await enforcer.canWrite('images/file.txt', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny write with non-matching content type in documents path', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('documents/file.txt', {
        contentType: 'text/plain',
      })
      const result = await enforcer.canWrite('documents/file.txt', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny write with application/octet-stream in images path', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('images/unknown.bin', {
        contentType: 'application/octet-stream',
      })
      const result = await enforcer.canWrite('images/unknown.bin', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated write even with valid content type', async () => {
      const resource = createStorageResource('images/photo.jpg', {
        contentType: 'image/jpeg',
      })
      const result = await enforcer.canWrite('images/photo.jpg', undefined, resource)
      expect(result).toBe(false)
    })
  })

  describe('Write with size limit restrictions', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: sizeLimitRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow write under 5MB limit for uploads', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/file.bin', {
        size: 1024 * 1024, // 1MB
      })
      const result = await enforcer.canWrite('uploads/file.bin', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write at boundary minus one byte for uploads', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/file.bin', {
        size: 5242879, // 5MB - 1 byte
      })
      const result = await enforcer.canWrite('uploads/file.bin', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny write at exactly 5MB for uploads', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/file.bin', {
        size: 5242880, // Exactly 5MB
      })
      const result = await enforcer.canWrite('uploads/file.bin', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny write over 5MB limit for uploads', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/large.bin', {
        size: 10 * 1024 * 1024, // 10MB
      })
      const result = await enforcer.canWrite('uploads/large.bin', auth, resource)
      expect(result).toBe(false)
    })

    it('should allow write under 100KB limit for thumbnails', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('thumbnails/thumb.jpg', {
        size: 50 * 1024, // 50KB
      })
      const result = await enforcer.canWrite('thumbnails/thumb.jpg', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny write over 100KB limit for thumbnails', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('thumbnails/large-thumb.jpg', {
        size: 200 * 1024, // 200KB
      })
      const result = await enforcer.canWrite('thumbnails/large-thumb.jpg', auth, resource)
      expect(result).toBe(false)
    })

    it('should allow zero-size file write', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/empty.txt', {
        size: 0,
      })
      const result = await enforcer.canWrite('uploads/empty.txt', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny unauthenticated write even under size limit', async () => {
      const resource = createStorageResource('uploads/small.txt', {
        size: 100,
      })
      const result = await enforcer.canWrite('uploads/small.txt', undefined, resource)
      expect(result).toBe(false)
    })
  })

  describe('Write with metadata validation', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: metadataValidationRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow write with required metadata present', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('validated/file.txt', {
        metadata: { category: 'documents' },
      })
      const result = await enforcer.canWrite('validated/file.txt', auth, resource)
      expect(result).toBe(true)
    })

    it('should allow write with additional metadata fields', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('validated/file.txt', {
        metadata: {
          category: 'images',
          author: 'user123',
          description: 'A test file',
        },
      })
      const result = await enforcer.canWrite('validated/file.txt', auth, resource)
      expect(result).toBe(true)
    })

    it('should deny write without required metadata', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('validated/file.txt', {
        metadata: {},
      })
      const result = await enforcer.canWrite('validated/file.txt', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny write with missing category metadata', async () => {
      const auth = createAuthContext('user123')
      const resource = createStorageResource('validated/file.txt', {
        metadata: { author: 'user123' }, // Missing 'category'
      })
      const result = await enforcer.canWrite('validated/file.txt', auth, resource)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated write with valid metadata', async () => {
      const resource = createStorageResource('validated/file.txt', {
        metadata: { category: 'documents' },
      })
      const result = await enforcer.canWrite('validated/file.txt', undefined, resource)
      expect(result).toBe(false)
    })
  })

  describe('Delete follows write rules', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: deleteFollowsWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow delete when write rule allows for authenticated user', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canDelete('protected/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should deny delete when write rule allows but user is unauthenticated', async () => {
      const result = await enforcer.canDelete('protected/file.txt')
      expect(result).toBe(false)
    })

    it('should deny delete when write rule denies', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canDelete('readonly/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should deny delete for unauthenticated users on readonly path', async () => {
      const result = await enforcer.canDelete('readonly/file.txt')
      expect(result).toBe(false)
    })

    it('should consistently follow write rules for delete operations', async () => {
      const auth = createAuthContext('user123')

      // Protected path: write allowed for auth, delete should be allowed
      const writeProtected = await enforcer.canWrite('protected/file.txt', auth)
      const deleteProtected = await enforcer.canDelete('protected/file.txt', auth)
      expect(writeProtected).toBe(true)
      expect(deleteProtected).toBe(true)

      // Readonly path: write denied, delete should be denied
      const writeReadonly = await enforcer.canWrite('readonly/file.txt', auth)
      const deleteReadonly = await enforcer.canDelete('readonly/file.txt', auth)
      expect(writeReadonly).toBe(false)
      expect(deleteReadonly).toBe(false)
    })
  })

  describe('Separate delete rules', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: separateDeleteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow write but deny delete with separate rules', async () => {
      const auth = createAuthContext('user123')
      const writeResult = await enforcer.canWrite('mixed/file.txt', auth)
      const deleteResult = await enforcer.canDelete('mixed/file.txt', auth)
      expect(writeResult).toBe(true)
      expect(deleteResult).toBe(false)
    })

    it('should still allow read with mixed permissions', async () => {
      const readResult = await enforcer.canRead('mixed/file.txt')
      expect(readResult).toBe(true)
    })
  })

  describe('Owner-based write rules with delete', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: ownerWriteRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow owner to delete their own files', async () => {
      const auth = createAuthContext('alice')
      const result = await enforcer.canDelete('users/alice/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should deny deleting another users files', async () => {
      const auth = createAuthContext('bob')
      const result = await enforcer.canDelete('users/alice/profile.jpg', auth)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated delete', async () => {
      const result = await enforcer.canDelete('users/alice/profile.jpg')
      expect(result).toBe(false)
    })
  })

  describe('Edge cases for write rule enforcement', () => {
    it('should handle paths with special characters', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllWriteRules,
        projectId: TEST_PROJECT,
      })

      const result = await enforcer.canWrite('files/my-file_2024.txt')
      expect(result).toBe(true)
    })

    it('should handle deeply nested paths', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: ownerWriteRules,
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('users/user123/a/b/c/d/e/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should handle paths with leading slash', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllWriteRules,
        projectId: TEST_PROJECT,
      })

      const result = await enforcer.canWrite('/test/file.txt')
      expect(result).toBe(true)
    })

    it('should deny write to unmatched paths', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: ownerWriteRules, // Only matches /users/{userId}/**
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')
      const result = await enforcer.canWrite('other/path/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should handle empty metadata gracefully', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: authenticatedWriteRules,
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')
      const resource = createStorageResource('uploads/file.txt', {
        metadata: {},
      })
      const result = await enforcer.canWrite('uploads/file.txt', auth, resource)
      expect(result).toBe(true)
    })
  })
})
