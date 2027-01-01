/**
 * R2 Storage Metadata Tests
 *
 * Tests for R2 storage file metadata retrieval and management.
 * Covers getting metadata, updating metadata, and batch operations.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  R2StorageAdapter,
  clearR2InMemoryStorage,
  type R2Storage,
  type R2StorageConfig,
} from '../../src/storage/r2-storage.js'

// ============================================================================
// Test Constants
// ============================================================================

const TEST_BUCKET = 'test-metadata-bucket'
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
// R2 Metadata Tests
// ============================================================================

describe('R2 Storage Metadata', () => {
  let storage: R2Storage

  beforeEach(() => {
    clearR2InMemoryStorage()
    storage = new R2StorageAdapter(DEFAULT_CONFIG)
  })

  afterEach(() => {
    clearR2InMemoryStorage()
  })

  // ==========================================================================
  // Getting File Metadata
  // ==========================================================================

  describe('getting file metadata', () => {
    it('should retrieve metadata for existing file', async () => {
      const path = 'metadata/file.txt'
      const content = 'File with metadata'

      await storage.upload(path, content, {
        contentType: 'text/plain',
        metadata: { author: 'Test User', version: '1.0' },
      })

      const result = await storage.get(path)

      expect(result).not.toBeNull()
      expect(result!.metadata).toBeDefined()
      expect(result!.metadata.key).toBe(path)
    })

    it('should retrieve size metadata correctly', async () => {
      const path = 'metadata/sized.txt'
      const content = 'Known size content for testing'
      const expectedSize = Buffer.from(content).length

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(expectedSize)
    })

    it('should retrieve content-type metadata', async () => {
      const path = 'metadata/json.json'
      const content = '{"key": "value"}'

      await storage.upload(path, content, {
        contentType: 'application/json',
      })

      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentType).toBe('application/json')
    })

    it('should retrieve last modified timestamp', async () => {
      const path = 'metadata/timestamped.txt'
      const beforeUpload = new Date()

      await storage.upload(path, 'content')

      const result = await storage.get(path)
      const afterUpload = new Date()

      expect(result!.metadata.uploaded).toBeInstanceOf(Date)
      expect(result!.metadata.uploaded.getTime()).toBeGreaterThanOrEqual(beforeUpload.getTime())
      expect(result!.metadata.uploaded.getTime()).toBeLessThanOrEqual(afterUpload.getTime())
    })

    it('should retrieve etag metadata', async () => {
      const path = 'metadata/etag-file.txt'
      const content = 'Content for etag testing'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.metadata.etag).toBeDefined()
      expect(typeof result!.metadata.etag).toBe('string')
      expect(result!.metadata.etag.length).toBeGreaterThan(0)
    })

    it('should retrieve all standard metadata fields', async () => {
      const path = 'metadata/complete.txt'
      const content = 'Complete metadata test'

      await storage.upload(path, content, {
        contentType: 'text/plain',
        cacheControl: 'public, max-age=3600',
      })

      const result = await storage.get(path)

      expect(result!.metadata).toMatchObject({
        key: path,
        size: expect.any(Number),
        etag: expect.any(String),
        uploaded: expect.any(Date),
      })
      expect(result!.metadata.httpMetadata).toBeDefined()
    })

    it('should retrieve metadata for binary files', async () => {
      const path = 'metadata/binary.bin'
      const binaryData = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd])

      await storage.upload(path, binaryData, {
        contentType: 'application/octet-stream',
      })

      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(6)
      expect(result!.metadata.httpMetadata?.contentType).toBe('application/octet-stream')
    })

    it('should retrieve metadata for empty files', async () => {
      const path = 'metadata/empty.txt'

      await storage.upload(path, '')
      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(0)
      expect(result!.metadata.etag).toBeDefined()
    })

    it('should retrieve metadata for large files', async () => {
      const path = 'metadata/large.bin'
      const size = 5 * 1024 * 1024 // 5MB
      const largeData = Buffer.alloc(size)

      await storage.upload(path, largeData)
      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(size)
    })
  })

  // ==========================================================================
  // Metadata for Missing Files
  // ==========================================================================

  describe('metadata for missing files', () => {
    it('should return null for non-existent file', async () => {
      const result = await storage.get('metadata/does-not-exist.txt')

      expect(result).toBeNull()
    })

    it('should return null for deleted file', async () => {
      const path = 'metadata/deleted.txt'

      await storage.upload(path, 'Temporary content')
      await storage.delete(path)

      const result = await storage.get(path)

      expect(result).toBeNull()
    })

    it('should return null for file in non-existent directory', async () => {
      const result = await storage.get('non-existent/path/file.txt')

      expect(result).toBeNull()
    })

    it('should handle exists() check for metadata retrieval', async () => {
      const existingPath = 'metadata/exists.txt'
      const nonExistentPath = 'metadata/not-exists.txt'

      await storage.upload(existingPath, 'content')

      expect(await storage.exists(existingPath)).toBe(true)
      expect(await storage.exists(nonExistentPath)).toBe(false)
    })
  })

  // ==========================================================================
  // Setting/Updating Custom Metadata
  // ==========================================================================

  describe('setting and updating custom metadata', () => {
    it('should set single custom metadata field', async () => {
      const path = 'metadata/custom-single.txt'

      await storage.upload(path, 'content', {
        metadata: { author: 'John Doe' },
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual({ author: 'John Doe' })
    })

    it('should set multiple custom metadata fields', async () => {
      const path = 'metadata/custom-multiple.txt'
      const customMeta = {
        author: 'Jane Smith',
        version: '2.1.0',
        department: 'Engineering',
        project: 'Firebase',
      }

      await storage.upload(path, 'content', {
        metadata: customMeta,
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual(customMeta)
    })

    it('should update custom metadata by re-uploading', async () => {
      const path = 'metadata/update-custom.txt'

      // Upload with initial metadata
      await storage.upload(path, 'content', {
        metadata: { version: '1.0', status: 'draft' },
      })

      // Update metadata by re-uploading
      await storage.upload(path, 'content', {
        metadata: { version: '2.0', status: 'published' },
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual({
        version: '2.0',
        status: 'published',
      })
    })

    it('should replace old metadata completely on update', async () => {
      const path = 'metadata/replace-metadata.txt'

      // Upload with initial metadata
      await storage.upload(path, 'content', {
        metadata: { author: 'Author 1', version: '1.0', tag: 'old' },
      })

      // Update with different metadata (should replace, not merge)
      await storage.upload(path, 'content', {
        metadata: { author: 'Author 2', newField: 'value' },
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual({
        author: 'Author 2',
        newField: 'value',
      })
      expect(result!.metadata.customMetadata).not.toHaveProperty('version')
      expect(result!.metadata.customMetadata).not.toHaveProperty('tag')
    })

    it('should handle empty custom metadata', async () => {
      const path = 'metadata/empty-custom.txt'

      await storage.upload(path, 'content', {
        metadata: {},
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual({})
    })

    it('should handle custom metadata with special characters', async () => {
      const path = 'metadata/special-chars.txt'
      const metadata = {
        description: 'Contains: special; characters! And @#$%',
        note: 'Spaces and unicode',
      }

      await storage.upload(path, 'content', {
        metadata,
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual(metadata)
    })

    it('should preserve custom metadata with long values', async () => {
      const path = 'metadata/long-value.txt'
      const longValue = 'A'.repeat(500)
      const metadata = {
        longField: longValue,
      }

      await storage.upload(path, 'content', {
        metadata,
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata?.longField).toBe(longValue)
    })

    it('should remove custom metadata when re-uploading without metadata', async () => {
      const path = 'metadata/remove-metadata.txt'

      // Upload with metadata
      await storage.upload(path, 'content', {
        metadata: { author: 'Test User' },
      })

      // Re-upload without metadata
      await storage.upload(path, 'content')

      const result = await storage.get(path)

      // Should be undefined or empty object
      expect(
        result!.metadata.customMetadata === undefined ||
          Object.keys(result!.metadata.customMetadata || {}).length === 0
      ).toBe(true)
    })
  })

  // ==========================================================================
  // HTTP Metadata Management
  // ==========================================================================

  describe('HTTP metadata management', () => {
    it('should update content-type metadata', async () => {
      const path = 'metadata/update-type.txt'

      await storage.upload(path, 'content', {
        contentType: 'text/plain',
      })

      const before = await storage.get(path)
      expect(before!.metadata.httpMetadata?.contentType).toBe('text/plain')

      await storage.upload(path, '{"json": true}', {
        contentType: 'application/json',
      })

      const after = await storage.get(path)
      expect(after!.metadata.httpMetadata?.contentType).toBe('application/json')
    })

    it('should update cache-control metadata', async () => {
      const path = 'metadata/update-cache.txt'

      await storage.upload(path, 'content', {
        cacheControl: 'public, max-age=3600',
      })

      const before = await storage.get(path)
      expect(before!.metadata.httpMetadata?.cacheControl).toBe('public, max-age=3600')

      await storage.upload(path, 'content', {
        cacheControl: 'no-cache',
      })

      const after = await storage.get(path)
      expect(after!.metadata.httpMetadata?.cacheControl).toBe('no-cache')
    })

    it('should update content-disposition metadata', async () => {
      const path = 'metadata/update-disposition.txt'

      await storage.upload(path, 'content', {
        contentDisposition: 'inline',
      })

      await storage.upload(path, 'content', {
        contentDisposition: 'attachment; filename="download.txt"',
      })

      const result = await storage.get(path)
      expect(result!.metadata.httpMetadata?.contentDisposition).toBe(
        'attachment; filename="download.txt"'
      )
    })

    it('should update content-encoding metadata', async () => {
      const path = 'metadata/update-encoding.gz'

      await storage.upload(path, Buffer.from([0x1f, 0x8b]), {
        contentEncoding: 'gzip',
      })

      await storage.upload(path, Buffer.from([0x1f, 0x8b]), {
        contentEncoding: 'deflate',
      })

      const result = await storage.get(path)
      expect(result!.metadata.httpMetadata?.contentEncoding).toBe('deflate')
    })

    it('should update all HTTP metadata fields together', async () => {
      const path = 'metadata/update-all-http.txt'

      await storage.upload(path, 'content', {
        contentType: 'text/plain',
        cacheControl: 'public',
        contentDisposition: 'inline',
        contentEncoding: 'identity',
      })

      await storage.upload(path, 'content', {
        contentType: 'application/json',
        cacheControl: 'no-store',
        contentDisposition: 'attachment',
        contentEncoding: 'gzip',
      })

      const result = await storage.get(path)
      expect(result!.metadata.httpMetadata).toMatchObject({
        contentType: 'application/json',
        cacheControl: 'no-store',
        contentDisposition: 'attachment',
        contentEncoding: 'gzip',
      })
    })
  })

  // ==========================================================================
  // Batch Metadata Operations
  // ==========================================================================

  describe('batch metadata operations', () => {
    it('should retrieve metadata for multiple files', async () => {
      const files = [
        { path: 'batch/file1.txt', content: 'Content 1', type: 'text/plain' },
        { path: 'batch/file2.json', content: '{"key": "value"}', type: 'application/json' },
        { path: 'batch/file3.bin', content: Buffer.from([0x00, 0x01]), type: 'application/octet-stream' },
      ]

      // Upload all files
      for (const file of files) {
        await storage.upload(file.path, file.content, {
          contentType: file.type,
        })
      }

      // Retrieve metadata for all files
      const results = await Promise.all(files.map((f) => storage.get(f.path)))

      expect(results).toHaveLength(3)
      results.forEach((result, index) => {
        expect(result).not.toBeNull()
        expect(result!.metadata.key).toBe(files[index].path)
        expect(result!.metadata.httpMetadata?.contentType).toBe(files[index].type)
      })
    })

    it('should retrieve metadata for files in different directories', async () => {
      const paths = [
        'batch/dir1/file.txt',
        'batch/dir2/file.txt',
        'batch/dir3/subdir/file.txt',
      ]

      // Upload files
      for (const path of paths) {
        await storage.upload(path, `Content for ${path}`, {
          metadata: { path },
        })
      }

      // Retrieve metadata for all
      const results = await Promise.all(paths.map((p) => storage.get(p)))

      expect(results).toHaveLength(3)
      results.forEach((result, index) => {
        expect(result!.metadata.customMetadata?.path).toBe(paths[index])
      })
    })

    it('should handle batch operations with some missing files', async () => {
      const existingPath = 'batch/exists.txt'
      const nonExistentPaths = ['batch/not1.txt', 'batch/not2.txt']

      await storage.upload(existingPath, 'content')

      const results = await Promise.all([
        storage.get(existingPath),
        storage.get(nonExistentPaths[0]),
        storage.get(nonExistentPaths[1]),
      ])

      expect(results[0]).not.toBeNull()
      expect(results[1]).toBeNull()
      expect(results[2]).toBeNull()
    })

    it('should update metadata for multiple files', async () => {
      const paths = ['batch/update1.txt', 'batch/update2.txt', 'batch/update3.txt']

      // Initial upload
      for (const path of paths) {
        await storage.upload(path, 'initial', {
          metadata: { version: '1.0' },
        })
      }

      // Batch update
      for (const path of paths) {
        await storage.upload(path, 'updated', {
          metadata: { version: '2.0', updated: 'true' },
        })
      }

      // Verify all updates
      const results = await Promise.all(paths.map((p) => storage.get(p)))

      results.forEach((result) => {
        expect(result!.metadata.customMetadata).toEqual({
          version: '2.0',
          updated: 'true',
        })
      })
    })

    it('should handle concurrent metadata retrievals', async () => {
      const count = 10
      const paths = Array.from({ length: count }, (_, i) => `batch/concurrent${i}.txt`)

      // Upload files
      await Promise.all(
        paths.map((path, index) =>
          storage.upload(path, `Content ${index}`, {
            metadata: { index: index.toString() },
          })
        )
      )

      // Concurrent metadata retrieval
      const results = await Promise.all(paths.map((p) => storage.get(p)))

      expect(results).toHaveLength(count)
      results.forEach((result, index) => {
        expect(result).not.toBeNull()
        expect(result!.metadata.customMetadata?.index).toBe(index.toString())
      })
    })

    it('should verify metadata size matches for batch operations', async () => {
      const files = [
        { path: 'batch/size1.txt', size: 100 },
        { path: 'batch/size2.txt', size: 500 },
        { path: 'batch/size3.txt', size: 1000 },
      ]

      // Upload files with specific sizes
      for (const file of files) {
        const content = Buffer.alloc(file.size, 'x')
        await storage.upload(file.path, content)
      }

      // Retrieve and verify sizes
      const results = await Promise.all(files.map((f) => storage.get(f.path)))

      results.forEach((result, index) => {
        expect(result!.metadata.size).toBe(files[index].size)
      })
    })
  })

  // ==========================================================================
  // ETag Consistency
  // ==========================================================================

  describe('etag consistency', () => {
    it('should generate same etag for identical content', async () => {
      const content = 'Identical content'
      const path1 = 'etag/file1.txt'
      const path2 = 'etag/file2.txt'

      await storage.upload(path1, content)
      await storage.upload(path2, content)

      const result1 = await storage.get(path1)
      const result2 = await storage.get(path2)

      expect(result1!.metadata.etag).toBe(result2!.metadata.etag)
    })

    it('should generate different etag for different content', async () => {
      const path = 'etag/changing.txt'

      await storage.upload(path, 'Content A')
      const result1 = await storage.get(path)

      await storage.upload(path, 'Content B')
      const result2 = await storage.get(path)

      expect(result1!.metadata.etag).not.toBe(result2!.metadata.etag)
    })

    it('should maintain etag stability across retrievals', async () => {
      const path = 'etag/stable.txt'

      await storage.upload(path, 'Stable content')

      const result1 = await storage.get(path)
      const result2 = await storage.get(path)
      const result3 = await storage.get(path)

      expect(result1!.metadata.etag).toBe(result2!.metadata.etag)
      expect(result2!.metadata.etag).toBe(result3!.metadata.etag)
    })

    it('should update etag when content changes', async () => {
      const path = 'etag/update.txt'
      const etags: string[] = []

      // Upload and update multiple times
      for (let i = 0; i < 5; i++) {
        await storage.upload(path, `Content ${i}`)
        const result = await storage.get(path)
        etags.push(result!.metadata.etag)
      }

      // All etags should be different
      const uniqueEtags = new Set(etags)
      expect(uniqueEtags.size).toBe(5)
    })
  })

  // ==========================================================================
  // Metadata Preservation After Operations
  // ==========================================================================

  describe('metadata preservation', () => {
    it('should preserve metadata across multiple reads', async () => {
      const path = 'preserve/multiple-reads.txt'
      const metadata = {
        author: 'Test User',
        version: '1.0',
        project: 'Firebase',
      }

      await storage.upload(path, 'content', { metadata })

      // Multiple reads
      const read1 = await storage.get(path)
      const read2 = await storage.get(path)
      const read3 = await storage.get(path)

      expect(read1!.metadata.customMetadata).toEqual(metadata)
      expect(read2!.metadata.customMetadata).toEqual(metadata)
      expect(read3!.metadata.customMetadata).toEqual(metadata)
    })

    it('should not lose metadata when content is updated', async () => {
      const path = 'preserve/content-update.txt'
      const metadata = { important: 'data' }

      await storage.upload(path, 'original', {
        contentType: 'text/plain',
        metadata,
      })

      await storage.upload(path, 'updated', {
        contentType: 'text/plain',
        metadata,
      })

      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual(metadata)
      expect(result!.data.toString()).toBe('updated')
    })

    it('should preserve HTTP metadata across retrievals', async () => {
      const path = 'preserve/http-meta.txt'
      const httpMeta = {
        contentType: 'text/plain',
        cacheControl: 'public, max-age=3600',
        contentDisposition: 'inline',
      }

      await storage.upload(path, 'content', httpMeta)

      const result1 = await storage.get(path)
      const result2 = await storage.get(path)

      expect(result1!.metadata.httpMetadata?.contentType).toBe(httpMeta.contentType)
      expect(result1!.metadata.httpMetadata?.cacheControl).toBe(httpMeta.cacheControl)
      expect(result2!.metadata.httpMetadata?.contentType).toBe(httpMeta.contentType)
      expect(result2!.metadata.httpMetadata?.cacheControl).toBe(httpMeta.cacheControl)
    })
  })
})
