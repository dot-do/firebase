import { describe, it, expect, beforeEach } from 'vitest'
import {
  createEvaluator,
  type StorageResourceContext,
  type EvaluatorContext,
  type RulesEvaluator,
} from '../../src/rules/evaluator'

/**
 * Tests for Storage Security Rules resource.* variables
 *
 * These tests verify that the rules evaluator correctly handles storage-specific
 * resource properties:
 * - resource.name        // Full path of the resource
 * - resource.bucket      // Storage bucket name
 * - resource.size        // File size in bytes
 * - resource.contentType // MIME type
 * - resource.generation  // Generation number
 * - resource.metageneration // Metadata generation
 * - resource.metadata    // Custom metadata map
 * - resource.crc32c      // CRC32C hash
 * - resource.md5Hash     // MD5 hash
 * - resource.etag        // Entity tag
 * - resource.timeCreated // Creation timestamp
 * - resource.updated     // Last update timestamp
 */

describe('Storage Security Rules resource.* variables', () => {
  let evaluator: RulesEvaluator

  beforeEach(() => {
    evaluator = createEvaluator()
  })

  // Helper to create a storage resource context
  function createStorageResource(overrides: Partial<StorageResourceContext> = {}): StorageResourceContext {
    return {
      name: 'users/123/profile.jpg',
      bucket: 'my-app.appspot.com',
      size: 1024000, // 1MB
      contentType: 'image/jpeg',
      generation: 1704067200000,
      metageneration: 1,
      metadata: {
        uploadedBy: 'user123',
        description: 'Profile picture',
      },
      crc32c: 'AAAAAA==',
      md5Hash: 'd41d8cd98f00b204e9800998ecf8427e',
      etag: 'CJDp7M3u2PICEAE=',
      timeCreated: 1704067200000,
      updated: 1704067200000,
      ...overrides,
    }
  }

  // Helper to create a context with storage resource
  function createStorageContext(storageResource: StorageResourceContext | null): EvaluatorContext {
    return {
      request: {
        auth: {
          uid: 'user123',
          token: {},
        },
        resource: { data: {} },
        method: 'create',
        path: '/b/my-app.appspot.com/o/users/123/profile.jpg',
        time: new Date(),
      },
      resource: null,
      database: 'default',
      storageResource,
    }
  }

  describe('resource.name - Full path of the resource', () => {
    it('should access resource.name', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.name', context)
      expect(result).toBe('users/123/profile.jpg')
    })

    it('should compare resource.name with a string', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate("resource.name == 'users/123/profile.jpg'", context)
      expect(result).toBe(true)
    })

    it('should use resource.name in pattern matching', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate("resource.name.matches('^users/[^/]+/.*')", context)
      expect(result).toBe(true)
    })
  })

  describe('resource.bucket - Storage bucket name', () => {
    it('should access resource.bucket', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.bucket', context)
      expect(result).toBe('my-app.appspot.com')
    })

    it('should validate bucket name in rules', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate("resource.bucket == 'my-app.appspot.com'", context)
      expect(result).toBe(true)
    })
  })

  describe('resource.size - File size in bytes', () => {
    it('should access resource.size', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.size', context)
      expect(result).toBe(1024000)
    })

    it('should enforce maximum file size limits', () => {
      const context = createStorageContext(createStorageResource({ size: 5 * 1024 * 1024 }))
      // 5MB file, check if it's under 10MB limit
      const result = evaluator.evaluate('resource.size < 10 * 1024 * 1024', context)
      expect(result).toBe(true)
    })

    it('should reject files over size limit', () => {
      const context = createStorageContext(createStorageResource({ size: 15 * 1024 * 1024 }))
      // 15MB file, check if it's under 10MB limit
      const result = evaluator.evaluate('resource.size < 10 * 1024 * 1024', context)
      expect(result).toBe(false)
    })
  })

  describe('resource.contentType - MIME type', () => {
    it('should access resource.contentType', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.contentType', context)
      expect(result).toBe('image/jpeg')
    })

    it('should validate image content types', () => {
      const context = createStorageContext(createStorageResource({ contentType: 'image/png' }))
      const result = evaluator.evaluate("resource.contentType.matches('^image/.*')", context)
      expect(result).toBe(true)
    })

    it('should reject non-image content types when images required', () => {
      const context = createStorageContext(createStorageResource({ contentType: 'application/pdf' }))
      const result = evaluator.evaluate("resource.contentType.matches('^image/.*')", context)
      expect(result).toBe(false)
    })

    it('should check for specific content types', () => {
      const context = createStorageContext(createStorageResource({ contentType: 'image/jpeg' }))
      const result = evaluator.evaluate(
        "resource.contentType == 'image/jpeg' || resource.contentType == 'image/png'",
        context
      )
      expect(result).toBe(true)
    })
  })

  describe('resource.generation - Generation number', () => {
    it('should access resource.generation', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.generation', context)
      expect(result).toBe(1704067200000)
    })

    it('should compare generation numbers', () => {
      const context = createStorageContext(createStorageResource({ generation: 12345 }))
      const result = evaluator.evaluate('resource.generation > 10000', context)
      expect(result).toBe(true)
    })
  })

  describe('resource.metageneration - Metadata generation', () => {
    it('should access resource.metageneration', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.metageneration', context)
      expect(result).toBe(1)
    })

    it('should detect first version of metadata', () => {
      const context = createStorageContext(createStorageResource({ metageneration: 1 }))
      const result = evaluator.evaluate('resource.metageneration == 1', context)
      expect(result).toBe(true)
    })
  })

  describe('resource.metadata - Custom metadata map', () => {
    it('should access resource.metadata', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.metadata', context)
      expect(result).toEqual({
        uploadedBy: 'user123',
        description: 'Profile picture',
      })
    })

    it('should access specific metadata fields', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.metadata.uploadedBy', context)
      expect(result).toBe('user123')
    })

    it('should validate metadata ownership', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate(
        'resource.metadata.uploadedBy == request.auth.uid',
        context
      )
      expect(result).toBe(true)
    })

    it('should handle missing metadata fields', () => {
      const context = createStorageContext(createStorageResource({ metadata: {} }))
      const result = evaluator.evaluate('resource.metadata.nonexistent', context)
      expect(result).toBeNull()
    })
  })

  describe('resource.crc32c - CRC32C hash', () => {
    it('should access resource.crc32c', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.crc32c', context)
      expect(result).toBe('AAAAAA==')
    })
  })

  describe('resource.md5Hash - MD5 hash', () => {
    it('should access resource.md5Hash', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.md5Hash', context)
      expect(result).toBe('d41d8cd98f00b204e9800998ecf8427e')
    })
  })

  describe('resource.etag - Entity tag', () => {
    it('should access resource.etag', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.etag', context)
      expect(result).toBe('CJDp7M3u2PICEAE=')
    })
  })

  describe('resource.timeCreated - Creation timestamp', () => {
    it('should access resource.timeCreated', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.timeCreated', context)
      expect(result).toBe(1704067200000)
    })

    it('should compare creation time with current time', () => {
      const context = createStorageContext(createStorageResource({ timeCreated: Date.now() - 3600000 }))
      // File was created more than 30 minutes ago
      const result = evaluator.evaluate('resource.timeCreated < request.time', context)
      // request.time is a Date object, so this comparison is valid
      expect(typeof result).toBe('boolean')
    })
  })

  describe('resource.updated - Last update timestamp', () => {
    it('should access resource.updated', () => {
      const context = createStorageContext(createStorageResource())
      const result = evaluator.evaluate('resource.updated', context)
      expect(result).toBe(1704067200000)
    })

    it('should check if file was recently updated', () => {
      const recentTime = Date.now() - 60000 // 1 minute ago
      const context = createStorageContext(createStorageResource({ updated: recentTime }))
      const result = evaluator.evaluate('resource.updated > 0', context)
      expect(result).toBe(true)
    })
  })

  describe('Complex storage rules expressions', () => {
    it('should evaluate combined size and content type check', () => {
      const context = createStorageContext(createStorageResource({
        size: 2 * 1024 * 1024, // 2MB
        contentType: 'image/png',
      }))
      // Allow images under 5MB
      const result = evaluator.evaluate(
        "resource.contentType.matches('^image/.*') && resource.size < 5 * 1024 * 1024",
        context
      )
      expect(result).toBe(true)
    })

    it('should evaluate user ownership with file type restriction', () => {
      const context = createStorageContext(createStorageResource({
        metadata: { uploadedBy: 'user123' },
        contentType: 'image/jpeg',
      }))
      // User can only upload their own images
      const result = evaluator.evaluate(
        "request.auth != null && resource.metadata.uploadedBy == request.auth.uid && resource.contentType.matches('^image/.*')",
        context
      )
      expect(result).toBe(true)
    })

    it('should handle authenticated write with size limit', () => {
      const context = createStorageContext(createStorageResource({
        size: 1024 * 1024, // 1MB
      }))
      // Authenticated users can upload files up to 10MB
      const result = evaluator.evaluate(
        'request.auth != null && resource.size <= 10 * 1024 * 1024',
        context
      )
      expect(result).toBe(true)
    })

    it('should validate path matches user ID', () => {
      const context = createStorageContext(createStorageResource({
        name: 'users/user123/uploads/photo.jpg',
      }))
      // File path should start with the authenticated user's ID
      const result = evaluator.evaluate(
        "resource.name.matches('^users/' + request.auth.uid + '/.*')",
        context
      )
      expect(result).toBe(true)
    })
  })

  describe('Null storage resource handling', () => {
    it('should return null when storageResource is null', () => {
      const context = createStorageContext(null)
      const result = evaluator.evaluate('resource', context)
      expect(result).toBeNull()
    })

    it('should handle null-safe access to storage resource properties', () => {
      const context = createStorageContext(null)
      // Accessing properties on null resource should not throw
      expect(() => evaluator.evaluate('resource.name', context)).not.toThrow()
    })
  })

  describe('Firestore resource fallback', () => {
    it('should use Firestore resource when storageResource is undefined', () => {
      const context: EvaluatorContext = {
        request: {
          auth: {
            uid: 'user123',
            token: {},
          },
          resource: { data: {} },
          method: 'get',
          path: '/databases/default/documents/posts/123',
          time: new Date(),
        },
        resource: {
          data: { title: 'Test Post' },
          id: '123',
          __name__: 'posts/123',
        },
        database: 'default',
        // storageResource is undefined, so Firestore resource should be used
      }

      const result = evaluator.evaluate('resource.data.title', context)
      expect(result).toBe('Test Post')
    })
  })
})
