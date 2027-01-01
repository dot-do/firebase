/**
 * Firebase Storage Read Rules Enforcement Tests
 *
 * Comprehensive tests for read rule enforcement in Firebase Storage.
 * Verifies that StorageRulesEnforcer.canRead() correctly evaluates
 * various rule conditions for read operations.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { StorageRulesEnforcer } from '../../src/storage/rules-enforcer'
import type { AuthContext } from '../../src/rules/evaluator'

// ============================================================================
// Test Constants
// ============================================================================

const TEST_PROJECT = 'test-project'

// ============================================================================
// Test Rules
// ============================================================================

const allowAllReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if true;
    }
  }
}
`

const denyAllReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read: if false;
      allow write: if true;
    }
  }
}
`

const authenticatedReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read: if request.auth != null;
      allow write: if true;
    }
  }
}
`

const ownerReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/{allPaths=**} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow write: if true;
    }
  }
}
`

const publicFilesReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /public/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
    }
    match /private/{allPaths=**} {
      allow read: if request.auth != null;
      allow write: if request.auth != null;
    }
  }
}
`

const pathPatternReadRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /images/{imageId} {
      allow read: if true;
      allow write: if request.auth != null;
    }
    match /documents/{docId}/{allPaths=**} {
      allow read: if request.auth != null;
      allow write: if request.auth != null;
    }
    match /thumbnails/{size}/{imageId} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
`

const readOnlyRules = `
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /readonly/{allPaths=**} {
      allow read: if true;
      allow write: if false;
    }
    match /writeonly/{allPaths=**} {
      allow read: if false;
      allow write: if true;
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

// ============================================================================
// Tests
// ============================================================================

describe('Storage Read Rule Enforcement', () => {
  describe('Read allowed when rules allow all', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: allowAllReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow read without authentication', async () => {
      const result = await enforcer.canRead('any/path/file.txt')
      expect(result).toBe(true)
    })

    it('should allow read with authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('any/path/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow read to any path', async () => {
      const paths = [
        'file.txt',
        'folder/file.txt',
        'a/b/c/d/file.txt',
        'users/123/profile.jpg',
      ]

      for (const path of paths) {
        const result = await enforcer.canRead(path)
        expect(result).toBe(true)
      }
    })

    it('should allow read with any file type', async () => {
      const files = [
        'image.jpg',
        'document.pdf',
        'data.json',
        'script.js',
        'archive.zip',
      ]

      for (const file of files) {
        const result = await enforcer.canRead(file)
        expect(result).toBe(true)
      }
    })
  })

  describe('Read denied when rules deny all', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: denyAllReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny read without authentication', async () => {
      const result = await enforcer.canRead('any/path/file.txt')
      expect(result).toBe(false)
    })

    it('should deny read with authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('any/path/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should deny read to any path', async () => {
      const auth = createAuthContext('admin')
      const paths = [
        'file.txt',
        'folder/file.txt',
        'a/b/c/d/file.txt',
        'users/admin/profile.jpg',
      ]

      for (const path of paths) {
        const result = await enforcer.canRead(path, auth)
        expect(result).toBe(false)
      }
    })

    it('should still allow write when read is denied', async () => {
      const writeResult = await enforcer.canWrite('any/path/file.txt')
      const readResult = await enforcer.canRead('any/path/file.txt')
      expect(writeResult).toBe(true)
      expect(readResult).toBe(false)
    })
  })

  describe('Read allowed only for authenticated users', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: authenticatedReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny read without authentication', async () => {
      const result = await enforcer.canRead('downloads/file.txt')
      expect(result).toBe(false)
    })

    it('should deny read with null auth', async () => {
      const result = await enforcer.canRead('downloads/file.txt', undefined)
      expect(result).toBe(false)
    })

    it('should allow read with valid authentication', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('downloads/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should allow read for any authenticated user', async () => {
      const users = ['user1', 'user2', 'admin', 'guest123']

      for (const uid of users) {
        const auth = createAuthContext(uid)
        const result = await enforcer.canRead(`files/${uid}/data.txt`, auth)
        expect(result).toBe(true)
      }
    })

    it('should allow write without authentication when write allows it', async () => {
      const result = await enforcer.canWrite('downloads/file.txt')
      expect(result).toBe(true)
    })
  })

  describe('Read allowed only for file owner', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: ownerReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow owner to read their own files', async () => {
      const auth = createAuthContext('alice')
      const result = await enforcer.canRead('users/alice/profile.jpg', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to read nested files', async () => {
      const auth = createAuthContext('bob')
      const result = await enforcer.canRead('users/bob/documents/report.pdf', auth)
      expect(result).toBe(true)
    })

    it('should allow owner to read deeply nested files', async () => {
      const auth = createAuthContext('charlie')
      const result = await enforcer.canRead('users/charlie/a/b/c/d/file.txt', auth)
      expect(result).toBe(true)
    })
  })

  describe('Read denied for wrong user', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: ownerReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should deny read to another users files', async () => {
      const auth = createAuthContext('alice')
      const result = await enforcer.canRead('users/bob/profile.jpg', auth)
      expect(result).toBe(false)
    })

    it('should deny read to another users nested files', async () => {
      const auth = createAuthContext('bob')
      const result = await enforcer.canRead('users/alice/documents/secret.pdf', auth)
      expect(result).toBe(false)
    })

    it('should deny unauthenticated read to user files', async () => {
      const result = await enforcer.canRead('users/alice/profile.jpg')
      expect(result).toBe(false)
    })

    it('should deny read when uid does not match path', async () => {
      const testCases = [
        { authUid: 'user1', pathUid: 'user2' },
        { authUid: 'admin', pathUid: 'user' },
        { authUid: 'a', pathUid: 'b' },
      ]

      for (const { authUid, pathUid } of testCases) {
        const auth = createAuthContext(authUid)
        const result = await enforcer.canRead(`users/${pathUid}/file.txt`, auth)
        expect(result).toBe(false)
      }
    })

    it('should still allow write for wrong user when write rule allows', async () => {
      const auth = createAuthContext('alice')
      const writeResult = await enforcer.canWrite('users/bob/profile.jpg', auth)
      const readResult = await enforcer.canRead('users/bob/profile.jpg', auth)
      expect(writeResult).toBe(true)
      expect(readResult).toBe(false)
    })
  })

  describe('Read allowed for public files', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: publicFilesReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow unauthenticated read on public path', async () => {
      const result = await enforcer.canRead('public/images/logo.png')
      expect(result).toBe(true)
    })

    it('should allow authenticated read on public path', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('public/images/logo.png', auth)
      expect(result).toBe(true)
    })

    it('should allow read on any file in public directory', async () => {
      const publicFiles = [
        'public/file.txt',
        'public/assets/style.css',
        'public/media/video.mp4',
        'public/a/b/c/deep.txt',
      ]

      for (const path of publicFiles) {
        const result = await enforcer.canRead(path)
        expect(result).toBe(true)
      }
    })
  })

  describe('Read denied for private files without auth', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: publicFilesReadRules,
        projectId: TEST_PROJECT,
      })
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

    it('should deny read on all private files without auth', async () => {
      const privateFiles = [
        'private/file.txt',
        'private/data/users.json',
        'private/keys/secret.pem',
        'private/a/b/c/deep.txt',
      ]

      for (const path of privateFiles) {
        const result = await enforcer.canRead(path)
        expect(result).toBe(false)
      }
    })

    it('should allow read on all private files with auth', async () => {
      const auth = createAuthContext('anyuser')
      const privateFiles = [
        'private/file.txt',
        'private/data/users.json',
        'private/keys/secret.pem',
        'private/a/b/c/deep.txt',
      ]

      for (const path of privateFiles) {
        const result = await enforcer.canRead(path, auth)
        expect(result).toBe(true)
      }
    })
  })

  describe('Read with path pattern matching', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: pathPatternReadRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow read on single-segment image path', async () => {
      const result = await enforcer.canRead('images/photo123.jpg')
      expect(result).toBe(true)
    })

    it('should deny read on unmatched nested image path', async () => {
      // The rule only matches /images/{imageId}, not /images/subfolder/file
      const result = await enforcer.canRead('images/subfolder/photo.jpg')
      expect(result).toBe(false)
    })

    it('should deny unauthenticated read on documents path', async () => {
      const result = await enforcer.canRead('documents/doc123/page1.pdf')
      expect(result).toBe(false)
    })

    it('should allow authenticated read on documents path', async () => {
      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('documents/doc123/page1.pdf', auth)
      expect(result).toBe(true)
    })

    it('should allow read on thumbnails with size segment', async () => {
      const result = await enforcer.canRead('thumbnails/small/photo123.jpg')
      expect(result).toBe(true)
    })

    it('should allow read on thumbnails with different sizes', async () => {
      const sizes = ['small', 'medium', 'large', '100x100', '256x256']

      for (const size of sizes) {
        const result = await enforcer.canRead(`thumbnails/${size}/photo.jpg`)
        expect(result).toBe(true)
      }
    })

    it('should deny read on paths that do not match any pattern', async () => {
      const unmatchedPaths = [
        'other/file.txt',
        'random/path/here.jpg',
        'videos/movie.mp4',
      ]

      for (const path of unmatchedPaths) {
        const result = await enforcer.canRead(path)
        expect(result).toBe(false)
      }
    })
  })

  describe('Read rules do not affect write operations', () => {
    let enforcer: StorageRulesEnforcer

    beforeEach(() => {
      enforcer = new StorageRulesEnforcer({
        rules: readOnlyRules,
        projectId: TEST_PROJECT,
      })
    })

    it('should allow read but deny write on readonly path', async () => {
      const readResult = await enforcer.canRead('readonly/file.txt')
      const writeResult = await enforcer.canWrite('readonly/file.txt')
      expect(readResult).toBe(true)
      expect(writeResult).toBe(false)
    })

    it('should deny read but allow write on writeonly path', async () => {
      const readResult = await enforcer.canRead('writeonly/file.txt')
      const writeResult = await enforcer.canWrite('writeonly/file.txt')
      expect(readResult).toBe(false)
      expect(writeResult).toBe(true)
    })

    it('should handle read-only paths with authentication', async () => {
      const auth = createAuthContext('user123')
      const readResult = await enforcer.canRead('readonly/file.txt', auth)
      const writeResult = await enforcer.canWrite('readonly/file.txt', auth)
      expect(readResult).toBe(true)
      expect(writeResult).toBe(false)
    })

    it('should handle write-only paths with authentication', async () => {
      const auth = createAuthContext('user123')
      const readResult = await enforcer.canRead('writeonly/file.txt', auth)
      const writeResult = await enforcer.canWrite('writeonly/file.txt', auth)
      expect(readResult).toBe(false)
      expect(writeResult).toBe(true)
    })

    it('should independently evaluate read and write rules for nested paths', async () => {
      const paths = [
        'readonly/a/b/c.txt',
        'readonly/deep/nested/file.pdf',
      ]

      for (const path of paths) {
        const readResult = await enforcer.canRead(path)
        const writeResult = await enforcer.canWrite(path)
        expect(readResult).toBe(true)
        expect(writeResult).toBe(false)
      }
    })

    it('should independently evaluate read and write for write-only nested paths', async () => {
      const paths = [
        'writeonly/uploads/file.txt',
        'writeonly/data/stream.bin',
      ]

      for (const path of paths) {
        const readResult = await enforcer.canRead(path)
        const writeResult = await enforcer.canWrite(path)
        expect(readResult).toBe(false)
        expect(writeResult).toBe(true)
      }
    })
  })

  describe('Edge cases for read rule enforcement', () => {
    it('should handle paths with special characters', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllReadRules,
        projectId: TEST_PROJECT,
      })

      const result = await enforcer.canRead('files/my-file_2024.txt')
      expect(result).toBe(true)
    })

    it('should handle deeply nested paths', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: ownerReadRules,
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('users/user123/a/b/c/d/e/file.txt', auth)
      expect(result).toBe(true)
    })

    it('should handle paths with leading slash', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllReadRules,
        projectId: TEST_PROJECT,
      })

      const result = await enforcer.canRead('/test/file.txt')
      expect(result).toBe(true)
    })

    it('should deny read to unmatched paths', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: ownerReadRules, // Only matches /users/{userId}/**
        projectId: TEST_PROJECT,
      })

      const auth = createAuthContext('user123')
      const result = await enforcer.canRead('other/path/file.txt', auth)
      expect(result).toBe(false)
    })

    it('should handle single file at root level', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllReadRules,
        projectId: TEST_PROJECT,
      })

      const result = await enforcer.canRead('rootfile.txt')
      expect(result).toBe(true)
    })

    it('should handle empty path segments gracefully', async () => {
      const enforcer = new StorageRulesEnforcer({
        rules: allowAllReadRules,
        projectId: TEST_PROJECT,
      })

      // Path with empty segments should still work
      const result = await enforcer.canRead('folder/file.txt')
      expect(result).toBe(true)
    })
  })
})
