/**
 * R2 Storage Download Tests
 *
 * Tests for R2 storage file download functionality.
 * These tests verify the get method implementation for R2 storage.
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

const TEST_BUCKET = 'test-download-bucket'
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
// R2 Download Tests
// ============================================================================

describe('R2 Storage Download', () => {
  let storage: R2Storage

  beforeEach(() => {
    clearR2InMemoryStorage()
    storage = new R2StorageAdapter(DEFAULT_CONFIG)
  })

  afterEach(() => {
    clearR2InMemoryStorage()
  })

  // ==========================================================================
  // Download Existing File
  // ==========================================================================

  describe('downloading existing file', () => {
    it('should download existing file and return data and metadata', async () => {
      const path = 'downloads/existing.txt'
      const content = 'Hello, R2 Download!'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result).not.toBeNull()
      expect(result!.data).toBeInstanceOf(Buffer)
      expect(result!.metadata).toBeDefined()
      expect(result!.metadata.key).toBe(path)
    })

    it('should return correct data content', async () => {
      const path = 'downloads/content.txt'
      const content = 'This is the file content to download'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result).not.toBeNull()
      expect(result!.data.toString()).toBe(content)
    })

    it('should return Buffer data type', async () => {
      const path = 'downloads/buffer.txt'
      const content = Buffer.from('Buffer content')

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result).not.toBeNull()
      expect(Buffer.isBuffer(result!.data)).toBe(true)
    })
  })

  // ==========================================================================
  // Download Non-existent File
  // ==========================================================================

  describe('downloading non-existent file', () => {
    it('should return null for non-existent file', async () => {
      const result = await storage.get('downloads/does-not-exist.txt')

      expect(result).toBeNull()
    })

    it('should return null for deleted file', async () => {
      const path = 'downloads/deleted.txt'

      await storage.upload(path, 'temporary content')
      await storage.delete(path)
      const result = await storage.get(path)

      expect(result).toBeNull()
    })

    it('should return null for file in non-existent directory', async () => {
      const result = await storage.get('non/existent/path/file.txt')

      expect(result).toBeNull()
    })
  })

  // ==========================================================================
  // Downloaded Data Matches Uploaded Data
  // ==========================================================================

  describe('downloaded data matches uploaded data', () => {
    it('should return exact same text content', async () => {
      const path = 'downloads/text-match.txt'
      const content = 'Exact content to verify'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.data.toString()).toBe(content)
    })

    it('should return exact same binary data', async () => {
      const path = 'downloads/binary-match.bin'
      const binaryData = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd])

      await storage.upload(path, binaryData)
      const result = await storage.get(path)

      expect(Buffer.compare(result!.data, binaryData)).toBe(0)
    })

    it('should preserve binary data integrity for all byte values', async () => {
      const path = 'downloads/all-bytes.bin'
      const allBytes = Buffer.alloc(256)
      for (let i = 0; i < 256; i++) {
        allBytes[i] = i
      }

      await storage.upload(path, allBytes)
      const result = await storage.get(path)

      expect(result!.data.length).toBe(256)
      expect(Buffer.compare(result!.data, allBytes)).toBe(0)
    })

    it('should match large file content', async () => {
      const path = 'downloads/large-match.bin'
      // 1MB of deterministic data
      const largeData = Buffer.alloc(1024 * 1024)
      for (let i = 0; i < largeData.length; i++) {
        largeData[i] = i % 256
      }

      await storage.upload(path, largeData)
      const result = await storage.get(path)

      expect(result!.data.length).toBe(largeData.length)
      expect(Buffer.compare(result!.data, largeData)).toBe(0)
    })

    it('should handle empty file', async () => {
      const path = 'downloads/empty.txt'

      await storage.upload(path, '')
      const result = await storage.get(path)

      expect(result).not.toBeNull()
      expect(result!.data.length).toBe(0)
      expect(result!.data.toString()).toBe('')
    })

    it('should preserve UTF-8 encoded content', async () => {
      const path = 'downloads/utf8.txt'
      const content = 'Hello World - Special chars: @#$%^&*()'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.data.toString('utf-8')).toBe(content)
    })
  })

  // ==========================================================================
  // Metadata Includes Required Fields
  // ==========================================================================

  describe('metadata includes contentType, size, etag', () => {
    it('should include contentType in metadata', async () => {
      const path = 'downloads/typed.json'
      const content = '{"key": "value"}'

      await storage.upload(path, content, { contentType: 'application/json' })
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentType).toBe('application/json')
    })

    it('should include size in metadata', async () => {
      const path = 'downloads/sized.txt'
      const content = 'Known size content'
      const expectedSize = Buffer.from(content).length

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(expectedSize)
    })

    it('should include etag in metadata', async () => {
      const path = 'downloads/etag.txt'
      const content = 'Content for etag'

      await storage.upload(path, content)
      const result = await storage.get(path)

      expect(result!.metadata.etag).toBeDefined()
      expect(result!.metadata.etag.length).toBeGreaterThan(0)
    })

    it('should include key in metadata', async () => {
      const path = 'downloads/key-test.txt'

      await storage.upload(path, 'content')
      const result = await storage.get(path)

      expect(result!.metadata.key).toBe(path)
    })

    it('should include uploaded timestamp in metadata', async () => {
      const path = 'downloads/timestamp.txt'

      await storage.upload(path, 'content')
      const result = await storage.get(path)

      expect(result!.metadata.uploaded).toBeInstanceOf(Date)
    })

    it('should return correct size for binary files', async () => {
      const path = 'downloads/binary-size.bin'
      const binaryData = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04])

      await storage.upload(path, binaryData)
      const result = await storage.get(path)

      expect(result!.metadata.size).toBe(5)
    })

    it('should return default content type when not specified', async () => {
      const path = 'downloads/default-type.dat'

      await storage.upload(path, Buffer.from([0x00, 0x01]))
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentType).toBe('application/octet-stream')
    })
  })

  // ==========================================================================
  // Custom Metadata is Preserved
  // ==========================================================================

  describe('custom metadata is preserved', () => {
    it('should preserve single custom metadata field', async () => {
      const path = 'downloads/meta-single.txt'
      const metadata = { author: 'Test Author' }

      await storage.upload(path, 'content', { metadata })
      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual(metadata)
    })

    it('should preserve multiple custom metadata fields', async () => {
      const path = 'downloads/meta-multiple.txt'
      const metadata = {
        author: 'Test Author',
        version: '2.0.0',
        department: 'Engineering',
        project: 'Firebase',
      }

      await storage.upload(path, 'content', { metadata })
      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual(metadata)
    })

    it('should preserve custom metadata with special characters', async () => {
      const path = 'downloads/meta-special.txt'
      const metadata = {
        description: 'Contains: special; characters! And spaces.',
        note: 'More text here',
      }

      await storage.upload(path, 'content', { metadata })
      const result = await storage.get(path)

      expect(result!.metadata.customMetadata?.description).toBe(metadata.description)
      expect(result!.metadata.customMetadata?.note).toBe(metadata.note)
    })

    it('should handle empty custom metadata object', async () => {
      const path = 'downloads/meta-empty.txt'

      await storage.upload(path, 'content', { metadata: {} })
      const result = await storage.get(path)

      expect(result!.metadata.customMetadata).toEqual({})
    })

    it('should handle no custom metadata', async () => {
      const path = 'downloads/meta-none.txt'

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
  // HTTP Metadata Preservation
  // ==========================================================================

  describe('HTTP metadata is preserved', () => {
    it('should preserve cache control header', async () => {
      const path = 'downloads/cache.txt'
      const cacheControl = 'public, max-age=3600'

      await storage.upload(path, 'content', { cacheControl })
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.cacheControl).toBe(cacheControl)
    })

    it('should preserve content disposition header', async () => {
      const path = 'downloads/disposition.txt'
      const contentDisposition = 'attachment; filename="download.txt"'

      await storage.upload(path, 'content', { contentDisposition })
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentDisposition).toBe(contentDisposition)
    })

    it('should preserve content encoding header', async () => {
      const path = 'downloads/encoding.gz'
      const data = Buffer.from([0x1f, 0x8b]) // gzip magic bytes

      await storage.upload(path, data, { contentEncoding: 'gzip' })
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentEncoding).toBe('gzip')
    })

    it('should preserve all HTTP metadata options', async () => {
      const path = 'downloads/all-http.txt'

      await storage.upload(path, 'content', {
        contentType: 'text/plain',
        cacheControl: 'no-cache',
        contentDisposition: 'inline',
        contentEncoding: 'identity',
      })
      const result = await storage.get(path)

      expect(result!.metadata.httpMetadata?.contentType).toBe('text/plain')
      expect(result!.metadata.httpMetadata?.cacheControl).toBe('no-cache')
      expect(result!.metadata.httpMetadata?.contentDisposition).toBe('inline')
      expect(result!.metadata.httpMetadata?.contentEncoding).toBe('identity')
    })
  })

  // ==========================================================================
  // Multiple Downloads
  // ==========================================================================

  describe('multiple downloads', () => {
    it('should download same file multiple times', async () => {
      const path = 'downloads/repeat.txt'
      const content = 'Repeatable content'

      await storage.upload(path, content)

      const result1 = await storage.get(path)
      const result2 = await storage.get(path)
      const result3 = await storage.get(path)

      expect(result1!.data.toString()).toBe(content)
      expect(result2!.data.toString()).toBe(content)
      expect(result3!.data.toString()).toBe(content)
    })

    it('should download different files independently', async () => {
      const files = [
        { path: 'downloads/file1.txt', content: 'Content 1' },
        { path: 'downloads/file2.txt', content: 'Content 2' },
        { path: 'downloads/file3.txt', content: 'Content 3' },
      ]

      for (const file of files) {
        await storage.upload(file.path, file.content)
      }

      for (const file of files) {
        const result = await storage.get(file.path)
        expect(result!.data.toString()).toBe(file.content)
      }
    })

    it('should download updated file content after overwrite', async () => {
      const path = 'downloads/overwritten.txt'

      await storage.upload(path, 'Original content')
      const original = await storage.get(path)
      expect(original!.data.toString()).toBe('Original content')

      await storage.upload(path, 'Updated content')
      const updated = await storage.get(path)
      expect(updated!.data.toString()).toBe('Updated content')
    })
  })
})
