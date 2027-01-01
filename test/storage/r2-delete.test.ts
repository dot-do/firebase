/**
 * R2 Storage Delete Tests
 *
 * Tests for R2 storage file deletion functionality.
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
// R2 Delete Tests
// ============================================================================

describe('R2 Storage Delete', () => {
  let storage: R2Storage

  beforeEach(() => {
    clearR2InMemoryStorage()
    storage = new R2StorageAdapter(DEFAULT_CONFIG)
  })

  afterEach(() => {
    clearR2InMemoryStorage()
  })

  // ==========================================================================
  // Basic Delete Operations
  // ==========================================================================

  describe('basic delete operations', () => {
    it('should delete existing file and return true', async () => {
      const path = 'documents/to-delete.txt'
      const content = 'Content to be deleted'

      // Upload file first
      await storage.upload(path, content)

      // Verify file exists
      const existsBefore = await storage.exists(path)
      expect(existsBefore).toBe(true)

      // Delete the file
      const result = await storage.delete(path)

      expect(result).toBe(true)
    })

    it('should return false when deleting non-existent file', async () => {
      const path = 'documents/non-existent.txt'

      const result = await storage.delete(path)

      expect(result).toBe(false)
    })

    it('should verify file is actually removed after delete', async () => {
      const path = 'documents/verify-removal.txt'
      const content = 'Content to verify removal'

      // Upload file
      await storage.upload(path, content)

      // Verify file exists
      expect(await storage.exists(path)).toBe(true)

      // Delete the file
      await storage.delete(path)

      // Verify file no longer exists
      const existsAfter = await storage.exists(path)
      expect(existsAfter).toBe(false)
    })

    it('should return null from get() after delete', async () => {
      const path = 'documents/get-after-delete.txt'
      const content = 'Content to get after delete'

      // Upload file
      await storage.upload(path, content)

      // Verify we can get the file
      const beforeDelete = await storage.get(path)
      expect(beforeDelete).not.toBeNull()
      expect(beforeDelete!.data.toString()).toBe(content)

      // Delete the file
      await storage.delete(path)

      // Verify get returns null
      const afterDelete = await storage.get(path)
      expect(afterDelete).toBeNull()
    })
  })

  // ==========================================================================
  // Delete Path Validation
  // ==========================================================================

  describe('delete path validation', () => {
    it('should reject empty path', async () => {
      await expect(storage.delete('')).rejects.toThrow()
    })

    it('should reject path with only whitespace', async () => {
      await expect(storage.delete('   ')).rejects.toThrow()
    })

    it('should reject path starting with slash', async () => {
      await expect(storage.delete('/absolute/path.txt')).rejects.toThrow()
    })

    it('should reject path with double slashes', async () => {
      await expect(storage.delete('folder//file.txt')).rejects.toThrow()
    })

    it('should reject path ending with slash', async () => {
      await expect(storage.delete('folder/')).rejects.toThrow()
    })

    it('should reject path with null bytes', async () => {
      await expect(storage.delete('file\x00name.txt')).rejects.toThrow()
    })

    it('should accept valid simple path', async () => {
      const path = 'valid-file.txt'
      // Should not throw even if file doesn't exist
      const result = await storage.delete(path)
      expect(result).toBe(false)
    })

    it('should accept valid nested path', async () => {
      const path = 'folder/subfolder/file.txt'
      // Should not throw even if file doesn't exist
      const result = await storage.delete(path)
      expect(result).toBe(false)
    })
  })

  // ==========================================================================
  // Delete with Different File Types
  // ==========================================================================

  describe('delete with different file types', () => {
    it('should delete text file', async () => {
      const path = 'files/text.txt'
      await storage.upload(path, 'Text content')

      const result = await storage.delete(path)

      expect(result).toBe(true)
      expect(await storage.exists(path)).toBe(false)
    })

    it('should delete binary file', async () => {
      const path = 'files/binary.bin'
      const binaryData = Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe])
      await storage.upload(path, binaryData)

      const result = await storage.delete(path)

      expect(result).toBe(true)
      expect(await storage.exists(path)).toBe(false)
    })

    it('should delete file with metadata', async () => {
      const path = 'files/with-metadata.txt'
      await storage.upload(path, 'Content with metadata', {
        contentType: 'text/plain',
        metadata: { author: 'Test User', version: '1.0' },
      })

      const result = await storage.delete(path)

      expect(result).toBe(true)
      expect(await storage.exists(path)).toBe(false)
    })

    it('should delete empty file', async () => {
      const path = 'files/empty.txt'
      await storage.upload(path, '')

      const result = await storage.delete(path)

      expect(result).toBe(true)
      expect(await storage.exists(path)).toBe(false)
    })

    it('should delete large file', async () => {
      const path = 'files/large.bin'
      // 1MB file
      const largeData = Buffer.alloc(1024 * 1024, 'a')
      await storage.upload(path, largeData)

      const result = await storage.delete(path)

      expect(result).toBe(true)
      expect(await storage.exists(path)).toBe(false)
    })
  })

  // ==========================================================================
  // Multiple Delete Operations
  // ==========================================================================

  describe('multiple delete operations', () => {
    it('should delete multiple files independently', async () => {
      const paths = ['multi/file1.txt', 'multi/file2.txt', 'multi/file3.txt']

      // Upload all files
      for (const path of paths) {
        await storage.upload(path, `Content of ${path}`)
      }

      // Delete first file
      const result1 = await storage.delete(paths[0])
      expect(result1).toBe(true)
      expect(await storage.exists(paths[0])).toBe(false)
      expect(await storage.exists(paths[1])).toBe(true)
      expect(await storage.exists(paths[2])).toBe(true)

      // Delete second file
      const result2 = await storage.delete(paths[1])
      expect(result2).toBe(true)
      expect(await storage.exists(paths[1])).toBe(false)
      expect(await storage.exists(paths[2])).toBe(true)

      // Delete third file
      const result3 = await storage.delete(paths[2])
      expect(result3).toBe(true)
      expect(await storage.exists(paths[2])).toBe(false)
    })

    it('should return false for second delete of same file', async () => {
      const path = 'double-delete/file.txt'
      await storage.upload(path, 'Content')

      // First delete should succeed
      const first = await storage.delete(path)
      expect(first).toBe(true)

      // Second delete should return false (file already deleted)
      const second = await storage.delete(path)
      expect(second).toBe(false)
    })

    it('should not affect files in different directories', async () => {
      const path1 = 'dir1/file.txt'
      const path2 = 'dir2/file.txt'

      await storage.upload(path1, 'Content 1')
      await storage.upload(path2, 'Content 2')

      // Delete only from dir1
      await storage.delete(path1)

      // dir2 file should still exist
      expect(await storage.exists(path1)).toBe(false)
      expect(await storage.exists(path2)).toBe(true)

      const content = await storage.get(path2)
      expect(content!.data.toString()).toBe('Content 2')
    })
  })

  // ==========================================================================
  // Delete and Re-upload
  // ==========================================================================

  describe('delete and re-upload', () => {
    it('should allow uploading to same path after delete', async () => {
      const path = 'reupload/file.txt'

      // Upload original
      await storage.upload(path, 'Original content')

      // Delete
      await storage.delete(path)

      // Re-upload with different content
      const result = await storage.upload(path, 'New content')

      expect(result.key).toBe(path)
      expect(await storage.exists(path)).toBe(true)

      const content = await storage.get(path)
      expect(content!.data.toString()).toBe('New content')
    })

    it('should allow uploading with different metadata after delete', async () => {
      const path = 'reupload/metadata.txt'

      // Upload with original metadata
      await storage.upload(path, 'Content', {
        metadata: { version: '1' },
      })

      // Delete
      await storage.delete(path)

      // Re-upload with different metadata
      const result = await storage.upload(path, 'Content', {
        metadata: { version: '2', author: 'New Author' },
      })

      expect(result.customMetadata).toEqual({ version: '2', author: 'New Author' })
    })
  })
})
