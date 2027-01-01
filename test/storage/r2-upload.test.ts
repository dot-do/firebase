/**
 * R2 Storage Upload Tests
 *
 * RED tests for R2 storage file upload functionality.
 * These tests define the expected API for R2 storage integration.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'

// ============================================================================
// Expected R2 Storage API (to be implemented)
// ============================================================================

/**
 * Options for uploading to R2
 */
export interface R2UploadOptions {
  /** Content type (MIME type) */
  contentType?: string
  /** Custom metadata key-value pairs */
  metadata?: Record<string, string>
  /** Content encoding */
  contentEncoding?: string
  /** Content disposition */
  contentDisposition?: string
  /** Cache control headers */
  cacheControl?: string
  /** MD5 hash for integrity verification */
  md5Hash?: string
}

/**
 * Result of an R2 upload operation
 */
export interface R2UploadResult {
  /** Object key/path in the bucket */
  key: string
  /** Version ID (if versioning enabled) */
  versionId?: string
  /** ETag of uploaded object */
  etag: string
  /** Size in bytes */
  size: number
  /** Upload timestamp */
  uploaded: Date
  /** HTTP status metadata */
  httpMetadata?: {
    contentType?: string
    contentEncoding?: string
    contentDisposition?: string
    cacheControl?: string
  }
  /** Custom metadata */
  customMetadata?: Record<string, string>
}

/**
 * R2 Storage interface for Cloudflare R2 operations
 */
export interface R2Storage {
  /**
   * Upload a file to R2
   *
   * @param path - Object path/key in the bucket
   * @param data - File data as Buffer or string
   * @param options - Upload options
   * @returns Upload result with metadata
   */
  upload(path: string, data: Buffer | string, options?: R2UploadOptions): Promise<R2UploadResult>

  /**
   * Check if an object exists at the given path
   *
   * @param path - Object path/key
   * @returns True if object exists
   */
  exists(path: string): Promise<boolean>

  /**
   * Delete an object from R2
   *
   * @param path - Object path/key
   * @returns True if deleted, false if not found
   */
  delete(path: string): Promise<boolean>

  /**
   * Get object data from R2
   *
   * @param path - Object path/key
   * @returns Object data or null if not found
   */
  get(path: string): Promise<{ data: Buffer; metadata: R2UploadResult } | null>
}

/**
 * Configuration for R2 storage
 */
export interface R2StorageConfig {
  /** R2 bucket name */
  bucket: string
  /** Account ID for Cloudflare R2 */
  accountId?: string
  /** Access key ID for R2 API */
  accessKeyId?: string
  /** Secret access key for R2 API */
  secretAccessKey?: string
  /** Maximum upload size in bytes (default: 100MB) */
  maxUploadSizeBytes?: number
  /** Whether to require authentication */
  requireAuth?: boolean
}

// Import the actual R2StorageAdapter implementation
import {
  R2StorageAdapter,
  clearR2InMemoryStorage,
  type R2Storage as R2StorageImpl,
  type R2StorageConfig as R2StorageConfigImpl,
  type R2UploadOptions as R2UploadOptionsImpl,
  type R2UploadResult as R2UploadResultImpl,
} from '../../src/storage/r2-storage.js'

// ============================================================================
// Test Constants
// ============================================================================

const TEST_BUCKET = 'test-bucket'
const TEST_ACCOUNT_ID = 'test-account-id'

const DEFAULT_CONFIG: R2StorageConfig = {
  bucket: TEST_BUCKET,
  accountId: TEST_ACCOUNT_ID,
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
  maxUploadSizeBytes: 100 * 1024 * 1024, // 100MB
  requireAuth: false,
}

// ============================================================================
// R2 Upload Tests
// ============================================================================

describe('R2 Storage Upload', () => {
  let storage: R2Storage

  beforeEach(() => {
    clearR2InMemoryStorage()
    storage = new R2StorageAdapter(DEFAULT_CONFIG)
  })

  afterEach(() => {
    clearR2InMemoryStorage()
  })

  // ==========================================================================
  // Simple Text File Upload
  // ==========================================================================

  describe('uploading a simple text file', () => {
    it('should upload a text string to R2', async () => {
      const path = 'documents/hello.txt'
      const content = 'Hello, R2 World!'

      const result = await storage.upload(path, content)

      expect(result.key).toBe(path)
      expect(result.size).toBe(Buffer.from(content).length)
      expect(result.etag).toBeDefined()
      expect(result.uploaded).toBeInstanceOf(Date)
    })

    it('should upload a text file with Buffer', async () => {
      const path = 'documents/buffer.txt'
      const content = Buffer.from('Buffer content here')

      const result = await storage.upload(path, content)

      expect(result.key).toBe(path)
      expect(result.size).toBe(content.length)
    })

    it('should store and retrieve the uploaded content', async () => {
      const path = 'documents/retrieve.txt'
      const content = 'Content to retrieve'

      await storage.upload(path, content)
      const retrieved = await storage.get(path)

      expect(retrieved).not.toBeNull()
      expect(retrieved!.data.toString()).toBe(content)
    })

    it('should upload empty string', async () => {
      const path = 'documents/empty.txt'

      const result = await storage.upload(path, '')

      expect(result.key).toBe(path)
      expect(result.size).toBe(0)
    })
  })

  // ==========================================================================
  // Binary Data Upload
  // ==========================================================================

  describe('uploading binary data', () => {
    it('should upload binary data correctly', async () => {
      const path = 'files/binary.bin'
      const binaryData = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd])

      const result = await storage.upload(path, binaryData)

      expect(result.key).toBe(path)
      expect(result.size).toBe(binaryData.length)
    })

    it('should preserve binary data integrity', async () => {
      const path = 'files/integrity.bin'
      const binaryData = Buffer.alloc(256)
      for (let i = 0; i < 256; i++) {
        binaryData[i] = i
      }

      await storage.upload(path, binaryData)
      const retrieved = await storage.get(path)

      expect(retrieved).not.toBeNull()
      expect(Buffer.compare(retrieved!.data, binaryData)).toBe(0)
    })

    it('should upload large binary file', async () => {
      const path = 'files/large.bin'
      // 1MB of random data
      const largeData = Buffer.alloc(1024 * 1024)
      for (let i = 0; i < largeData.length; i++) {
        largeData[i] = Math.floor(Math.random() * 256)
      }

      const result = await storage.upload(path, largeData)

      expect(result.key).toBe(path)
      expect(result.size).toBe(largeData.length)
    })

    it('should handle Buffer with non-ASCII bytes', async () => {
      const path = 'files/unicode.bin'
      // UTF-8 encoded emoji
      const emojiBuffer = Buffer.from('Hello there', 'utf-8')

      const result = await storage.upload(path, emojiBuffer)

      expect(result.key).toBe(path)
      expect(result.size).toBe(emojiBuffer.length)
    })
  })

  // ==========================================================================
  // Upload with Content Type
  // ==========================================================================

  describe('uploading with content type', () => {
    it('should set content type for text/plain', async () => {
      const path = 'typed/document.txt'
      const content = 'Plain text content'

      const result = await storage.upload(path, content, {
        contentType: 'text/plain',
      })

      expect(result.httpMetadata?.contentType).toBe('text/plain')
    })

    it('should set content type for application/json', async () => {
      const path = 'typed/data.json'
      const content = JSON.stringify({ key: 'value' })

      const result = await storage.upload(path, content, {
        contentType: 'application/json',
      })

      expect(result.httpMetadata?.contentType).toBe('application/json')
    })

    it('should set content type for image/png', async () => {
      const path = 'typed/image.png'
      // PNG magic bytes header
      const pngData = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

      const result = await storage.upload(path, pngData, {
        contentType: 'image/png',
      })

      expect(result.httpMetadata?.contentType).toBe('image/png')
    })

    it('should set content type for application/octet-stream', async () => {
      const path = 'typed/binary.bin'
      const data = Buffer.from([0x00, 0x01, 0x02])

      const result = await storage.upload(path, data, {
        contentType: 'application/octet-stream',
      })

      expect(result.httpMetadata?.contentType).toBe('application/octet-stream')
    })

    it('should default to application/octet-stream when no content type specified', async () => {
      const path = 'typed/unknown.dat'
      const data = Buffer.from('unknown data')

      const result = await storage.upload(path, data)

      // Default content type when not specified
      expect(result.httpMetadata?.contentType).toBe('application/octet-stream')
    })
  })

  // ==========================================================================
  // Upload with Custom Metadata
  // ==========================================================================

  describe('uploading with custom metadata', () => {
    it('should store single metadata key-value pair', async () => {
      const path = 'meta/single.txt'
      const content = 'File with metadata'

      const result = await storage.upload(path, content, {
        metadata: { author: 'Test User' },
      })

      expect(result.customMetadata).toEqual({ author: 'Test User' })
    })

    it('should store multiple metadata key-value pairs', async () => {
      const path = 'meta/multiple.txt'
      const content = 'File with multiple metadata'

      const result = await storage.upload(path, content, {
        metadata: {
          author: 'Test User',
          version: '1.0.0',
          department: 'Engineering',
        },
      })

      expect(result.customMetadata).toEqual({
        author: 'Test User',
        version: '1.0.0',
        department: 'Engineering',
      })
    })

    it('should preserve metadata on retrieval', async () => {
      const path = 'meta/retrieve.txt'
      const content = 'File to retrieve with metadata'
      const metadata = { project: 'Firebase', env: 'test' }

      await storage.upload(path, content, { metadata })
      const retrieved = await storage.get(path)

      expect(retrieved?.metadata.customMetadata).toEqual(metadata)
    })

    it('should handle empty metadata object', async () => {
      const path = 'meta/empty.txt'
      const content = 'File with empty metadata'

      const result = await storage.upload(path, content, {
        metadata: {},
      })

      expect(result.customMetadata).toEqual({})
    })

    it('should handle metadata with special characters in values', async () => {
      const path = 'meta/special.txt'
      const content = 'File with special metadata'

      const result = await storage.upload(path, content, {
        metadata: {
          description: 'Contains spaces and: special; characters!',
          unicode: 'Unicode test',
        },
      })

      expect(result.customMetadata?.description).toBe('Contains spaces and: special; characters!')
    })
  })

  // ==========================================================================
  // Upload Path Validation
  // ==========================================================================

  describe('upload path validation', () => {
    it('should accept simple path', async () => {
      const path = 'file.txt'

      const result = await storage.upload(path, 'content')

      expect(result.key).toBe(path)
    })

    it('should accept nested path', async () => {
      const path = 'folder/subfolder/deep/file.txt'

      const result = await storage.upload(path, 'content')

      expect(result.key).toBe(path)
    })

    it('should reject empty path', async () => {
      await expect(storage.upload('', 'content')).rejects.toThrow()
    })

    it('should reject path with only whitespace', async () => {
      await expect(storage.upload('   ', 'content')).rejects.toThrow()
    })

    it('should reject path starting with slash', async () => {
      await expect(storage.upload('/absolute/path.txt', 'content')).rejects.toThrow()
    })

    it('should reject path with double slashes', async () => {
      await expect(storage.upload('folder//file.txt', 'content')).rejects.toThrow()
    })

    it('should reject path ending with slash', async () => {
      await expect(storage.upload('folder/', 'content')).rejects.toThrow()
    })

    it('should accept path with dots', async () => {
      const path = 'folder/file.name.with.dots.txt'

      const result = await storage.upload(path, 'content')

      expect(result.key).toBe(path)
    })

    it('should accept path with dashes and underscores', async () => {
      const path = 'folder-name/file_name.txt'

      const result = await storage.upload(path, 'content')

      expect(result.key).toBe(path)
    })

    it('should reject path with null bytes', async () => {
      await expect(storage.upload('file\x00name.txt', 'content')).rejects.toThrow()
    })

    it('should handle unicode characters in path', async () => {
      const path = 'folder/test-file.txt'

      const result = await storage.upload(path, 'content')

      expect(result.key).toBe(path)
    })
  })

  // ==========================================================================
  // Upload Size Limits
  // ==========================================================================

  describe('upload size limits', () => {
    it('should accept upload within size limit', async () => {
      const path = 'size/within-limit.txt'
      // 1KB file
      const data = Buffer.alloc(1024, 'a')

      const result = await storage.upload(path, data)

      expect(result.size).toBe(1024)
    })

    it('should reject upload exceeding size limit', async () => {
      // Create storage with 1KB limit
      const limitedStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        maxUploadSizeBytes: 1024, // 1KB limit
      })

      const path = 'size/over-limit.txt'
      // 2KB file (exceeds 1KB limit)
      const data = Buffer.alloc(2048, 'a')

      await expect(limitedStorage.upload(path, data)).rejects.toThrow()
    })

    it('should accept upload exactly at size limit', async () => {
      const limitedStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        maxUploadSizeBytes: 1024,
      })

      const path = 'size/exact-limit.txt'
      const data = Buffer.alloc(1024, 'a')

      const result = await limitedStorage.upload(path, data)

      expect(result.size).toBe(1024)
    })

    it('should use default 100MB limit when not specified', async () => {
      const storageWithDefaults = new R2StorageAdapter({
        bucket: TEST_BUCKET,
      })

      const path = 'size/default-limit.txt'
      // 50MB file (under default 100MB limit)
      const data = Buffer.alloc(50 * 1024 * 1024, 'a')

      const result = await storageWithDefaults.upload(path, data)

      expect(result.size).toBe(50 * 1024 * 1024)
    })

    it('should provide meaningful error message for oversized upload', async () => {
      const limitedStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        maxUploadSizeBytes: 100,
      })

      const path = 'size/too-big.txt'
      const data = Buffer.alloc(200, 'a')

      await expect(limitedStorage.upload(path, data)).rejects.toThrow(
        /size.*exceed|too large|limit/i
      )
    })
  })

  // ==========================================================================
  // Overwriting Existing Files
  // ==========================================================================

  describe('overwriting existing files', () => {
    it('should overwrite existing file with same path', async () => {
      const path = 'overwrite/file.txt'

      await storage.upload(path, 'Original content')
      const result = await storage.upload(path, 'New content')

      expect(result.key).toBe(path)

      const retrieved = await storage.get(path)
      expect(retrieved!.data.toString()).toBe('New content')
    })

    it('should update size when overwriting', async () => {
      const path = 'overwrite/size-change.txt'

      await storage.upload(path, 'Short')
      const result = await storage.upload(path, 'Much longer content here')

      expect(result.size).toBe(Buffer.from('Much longer content here').length)
    })

    it('should update metadata when overwriting', async () => {
      const path = 'overwrite/metadata.txt'

      await storage.upload(path, 'content', {
        metadata: { version: '1' },
      })

      const result = await storage.upload(path, 'content', {
        metadata: { version: '2' },
      })

      expect(result.customMetadata).toEqual({ version: '2' })
    })

    it('should generate new etag when overwriting', async () => {
      const path = 'overwrite/etag.txt'

      const first = await storage.upload(path, 'First content')
      const second = await storage.upload(path, 'Different content')

      expect(second.etag).not.toBe(first.etag)
    })

    it('should update upload timestamp when overwriting', async () => {
      const path = 'overwrite/timestamp.txt'

      const first = await storage.upload(path, 'First')
      // Small delay to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10))
      const second = await storage.upload(path, 'Second')

      expect(second.uploaded.getTime()).toBeGreaterThanOrEqual(first.uploaded.getTime())
    })

    it('should update content type when overwriting', async () => {
      const path = 'overwrite/content-type.txt'

      await storage.upload(path, 'text', { contentType: 'text/plain' })
      const result = await storage.upload(path, '{"json": true}', {
        contentType: 'application/json',
      })

      expect(result.httpMetadata?.contentType).toBe('application/json')
    })
  })

  // ==========================================================================
  // Upload Authentication
  // ==========================================================================

  describe('upload authentication', () => {
    it('should allow upload when auth not required', async () => {
      const unauthStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: false,
      })

      const result = await unauthStorage.upload('public/file.txt', 'content')

      expect(result.key).toBe('public/file.txt')
    })

    it('should reject upload when auth required but not provided', async () => {
      const authStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: true,
        accessKeyId: undefined,
        secretAccessKey: undefined,
      })

      await expect(authStorage.upload('private/file.txt', 'content')).rejects.toThrow(
        /auth|credential|unauthorized/i
      )
    })

    it('should allow upload with valid credentials', async () => {
      const authStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: true,
        accessKeyId: 'valid-access-key',
        secretAccessKey: 'valid-secret-key',
      })

      const result = await authStorage.upload('private/file.txt', 'content')

      expect(result.key).toBe('private/file.txt')
    })

    it('should reject upload with invalid credentials', async () => {
      const authStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: true,
        accessKeyId: 'invalid',
        secretAccessKey: 'invalid',
      })

      // In a real implementation, this would validate against R2
      // For now, we expect it to throw on invalid credentials
      await expect(authStorage.upload('private/file.txt', 'content')).rejects.toThrow()
    })

    it('should reject upload when only access key provided', async () => {
      const authStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: true,
        accessKeyId: 'access-key',
        secretAccessKey: undefined,
      })

      await expect(authStorage.upload('private/file.txt', 'content')).rejects.toThrow(
        /auth|credential|secret/i
      )
    })

    it('should reject upload when only secret key provided', async () => {
      const authStorage = new R2StorageAdapter({
        ...DEFAULT_CONFIG,
        requireAuth: true,
        accessKeyId: undefined,
        secretAccessKey: 'secret-key',
      })

      await expect(authStorage.upload('private/file.txt', 'content')).rejects.toThrow(
        /auth|credential|access/i
      )
    })
  })

  // ==========================================================================
  // Additional HTTP Metadata Options
  // ==========================================================================

  describe('additional HTTP metadata options', () => {
    it('should set cache control header', async () => {
      const path = 'http/cached.txt'

      const result = await storage.upload(path, 'content', {
        cacheControl: 'public, max-age=3600',
      })

      expect(result.httpMetadata?.cacheControl).toBe('public, max-age=3600')
    })

    it('should set content disposition header', async () => {
      const path = 'http/download.txt'

      const result = await storage.upload(path, 'content', {
        contentDisposition: 'attachment; filename="download.txt"',
      })

      expect(result.httpMetadata?.contentDisposition).toBe('attachment; filename="download.txt"')
    })

    it('should set content encoding header', async () => {
      const path = 'http/encoded.gz'
      const data = Buffer.from([0x1f, 0x8b]) // gzip magic bytes

      const result = await storage.upload(path, data, {
        contentEncoding: 'gzip',
      })

      expect(result.httpMetadata?.contentEncoding).toBe('gzip')
    })

    it('should set multiple HTTP metadata options', async () => {
      const path = 'http/all-options.txt'

      const result = await storage.upload(path, 'content', {
        contentType: 'text/plain',
        cacheControl: 'no-cache',
        contentDisposition: 'inline',
        contentEncoding: 'identity',
      })

      expect(result.httpMetadata?.contentType).toBe('text/plain')
      expect(result.httpMetadata?.cacheControl).toBe('no-cache')
      expect(result.httpMetadata?.contentDisposition).toBe('inline')
      expect(result.httpMetadata?.contentEncoding).toBe('identity')
    })
  })
})
