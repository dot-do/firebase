/**
 * Memory Firestore Adapter Tests (RED phase)
 *
 * These tests verify the behavior of the in-memory Firestore adapter implementation.
 * The memory adapter is created via createFirestoreAdapter() and uses an in-memory Map
 * for document storage.
 *
 * Tests cover:
 * - set() stores documents in memory
 * - get() retrieves documents from memory
 * - update() modifies documents in memory
 * - delete() removes documents from memory
 * - exists() checks document existence
 * - clear() removes all documents
 * - Data doesn't persist across adapter restarts
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { createFirestoreAdapter, type FirestoreAdapter } from '../../src/firestore/adapter'
import type { Value } from '../../src/firestore/values'

describe('MemoryFirestoreAdapter', () => {
  let adapter: FirestoreAdapter

  const PROJECT_ID = 'test-project'
  const DATABASE_ID = '(default)'
  const COLLECTION = 'users'
  const DOC_ID = 'user123'

  // Helper to build document paths
  function buildPath(collection: string, docId: string): string {
    return `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${collection}/${docId}`
  }

  beforeEach(() => {
    adapter = createFirestoreAdapter({
      projectId: PROJECT_ID,
      databaseId: DATABASE_ID,
      type: 'memory',
    })
  })

  // ==========================================================================
  // set() - stores documents in memory
  // ==========================================================================

  describe('set() stores documents in memory', () => {
    it('should create a new document in memory', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        name: { stringValue: 'John Doe' },
        age: { integerValue: '30' },
        active: { booleanValue: true },
      }

      const doc = await adapter.set(path, fields)

      expect(doc).not.toBeNull()
      expect(doc.name).toBe(path)
      expect(doc.fields?.name?.stringValue).toBe('John Doe')
      expect(doc.fields?.age?.integerValue).toBe('30')
      expect(doc.fields?.active?.booleanValue).toBe(true)
      expect(doc.createTime).toBeDefined()
      expect(doc.updateTime).toBeDefined()
    })

    it('should overwrite an existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Create initial document
      await adapter.set(path, {
        version: { integerValue: '1' },
        oldField: { stringValue: 'will be removed' },
      })

      // Overwrite with new document
      const doc = await adapter.set(path, {
        version: { integerValue: '2' },
        newField: { stringValue: 'added' },
      })

      expect(doc.fields?.version?.integerValue).toBe('2')
      expect(doc.fields?.newField?.stringValue).toBe('added')
      expect(doc.fields?.oldField).toBeUndefined()
    })

    it('should handle empty fields', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      const doc = await adapter.set(path, {})

      expect(doc.name).toBe(path)
      expect(doc.fields).toEqual({})
    })

    it('should handle nested map values', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        profile: {
          mapValue: {
            fields: {
              firstName: { stringValue: 'John' },
              lastName: { stringValue: 'Doe' },
              address: {
                mapValue: {
                  fields: {
                    city: { stringValue: 'San Francisco' },
                    zip: { stringValue: '94102' },
                  },
                },
              },
            },
          },
        },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.fields?.profile?.mapValue?.fields?.firstName?.stringValue).toBe('John')
      expect(doc.fields?.profile?.mapValue?.fields?.address?.mapValue?.fields?.city?.stringValue).toBe('San Francisco')
    })

    it('should handle array values', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        tags: {
          arrayValue: {
            values: [
              { stringValue: 'tag1' },
              { stringValue: 'tag2' },
              { integerValue: '42' },
            ],
          },
        },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.fields?.tags?.arrayValue?.values).toHaveLength(3)
      expect(doc.fields?.tags?.arrayValue?.values?.[0].stringValue).toBe('tag1')
      expect(doc.fields?.tags?.arrayValue?.values?.[2].integerValue).toBe('42')
    })

    it('should handle all Firestore value types', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        nullVal: { nullValue: null },
        boolVal: { booleanValue: false },
        intVal: { integerValue: '9007199254740991' },
        doubleVal: { doubleValue: 3.14159 },
        timestampVal: { timestampValue: '2024-01-15T10:30:00.000Z' },
        stringVal: { stringValue: 'hello world' },
        bytesVal: { bytesValue: 'SGVsbG8gV29ybGQ=' },
        refVal: { referenceValue: 'projects/test/databases/(default)/documents/other/doc' },
        geoVal: { geoPointValue: { latitude: 37.7749, longitude: -122.4194 } },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.fields?.nullVal?.nullValue).toBe(null)
      expect(doc.fields?.boolVal?.booleanValue).toBe(false)
      expect(doc.fields?.intVal?.integerValue).toBe('9007199254740991')
      expect(doc.fields?.doubleVal?.doubleValue).toBe(3.14159)
      expect(doc.fields?.timestampVal?.timestampValue).toBe('2024-01-15T10:30:00.000Z')
      expect(doc.fields?.stringVal?.stringValue).toBe('hello world')
      expect(doc.fields?.bytesVal?.bytesValue).toBe('SGVsbG8gV29ybGQ=')
      expect(doc.fields?.refVal?.referenceValue).toBe('projects/test/databases/(default)/documents/other/doc')
      expect(doc.fields?.geoVal?.geoPointValue?.latitude).toBe(37.7749)
      expect(doc.fields?.geoVal?.geoPointValue?.longitude).toBe(-122.4194)
    })

    it('should set document with merge option', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Create initial document
      await adapter.set(path, {
        field1: { stringValue: 'original1' },
        field2: { stringValue: 'original2' },
      })

      // Set with merge - should preserve field2
      const doc = await adapter.set(path, {
        field1: { stringValue: 'updated1' },
        field3: { stringValue: 'new3' },
      }, { merge: true })

      expect(doc.fields?.field1?.stringValue).toBe('updated1')
      expect(doc.fields?.field2?.stringValue).toBe('original2')
      expect(doc.fields?.field3?.stringValue).toBe('new3')
    })

    it('should set document with update mask', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Create initial document
      await adapter.set(path, {
        field1: { stringValue: 'original1' },
        field2: { stringValue: 'original2' },
        field3: { stringValue: 'original3' },
      })

      // Set with update mask - only update field2
      const doc = await adapter.set(path, {
        field1: { stringValue: 'updated1' },
        field2: { stringValue: 'updated2' },
      }, { updateMask: { fieldPaths: ['field2'] } })

      expect(doc.fields?.field1?.stringValue).toBe('original1') // Not in mask
      expect(doc.fields?.field2?.stringValue).toBe('updated2') // In mask
      expect(doc.fields?.field3?.stringValue).toBe('original3') // Preserved
    })
  })

  // ==========================================================================
  // get() - retrieves documents from memory
  // ==========================================================================

  describe('get() retrieves documents from memory', () => {
    it('should return null for non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return document after creation', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        name: { stringValue: 'Test User' },
        score: { integerValue: '100' },
      })

      const doc = await adapter.get(path)

      expect(doc).not.toBeNull()
      expect(doc?.name).toBe(path)
      expect(doc?.fields?.name?.stringValue).toBe('Test User')
      expect(doc?.fields?.score?.integerValue).toBe('100')
    })

    it('should support field masks to return only specified fields', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        field1: { stringValue: 'value1' },
        field2: { stringValue: 'value2' },
        field3: { stringValue: 'value3' },
      })

      const doc = await adapter.get(path, { mask: { fieldPaths: ['field1', 'field3'] } })

      expect(doc?.fields?.field1?.stringValue).toBe('value1')
      expect(doc?.fields?.field3?.stringValue).toBe('value3')
      expect(doc?.fields?.field2).toBeUndefined()
    })

    it('should preserve document timestamps', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const doc1 = await adapter.set(path, { version: { integerValue: '1' } })

      const doc2 = await adapter.get(path)

      expect(doc2?.createTime).toBe(doc1.createTime)
      expect(doc2?.updateTime).toBe(doc1.updateTime)
    })

    it('should get multiple documents with getAll', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'doc2')
      const path3 = buildPath(COLLECTION, 'nonexistent')

      await adapter.set(path1, { name: { stringValue: 'Doc 1' } })
      await adapter.set(path2, { name: { stringValue: 'Doc 2' } })

      const docs = await adapter.getAll([path1, path2, path3])

      expect(docs).toHaveLength(3)
      expect(docs[0]?.fields?.name?.stringValue).toBe('Doc 1')
      expect(docs[1]?.fields?.name?.stringValue).toBe('Doc 2')
      expect(docs[2]).toBeNull()
    })
  })

  // ==========================================================================
  // update() - modifies documents in memory
  // ==========================================================================

  describe('update() modifies documents in memory', () => {
    it('should update existing document fields', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        name: { stringValue: 'Original' },
        count: { integerValue: '1' },
      })

      const doc = await adapter.update(path, {
        name: { stringValue: 'Updated' },
      })

      expect(doc.fields?.name?.stringValue).toBe('Updated')
      expect(doc.fields?.count?.integerValue).toBe('1') // Preserved
    })

    it('should throw error when updating non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.update(path, { field: { stringValue: 'value' } })
      ).rejects.toThrow()
    })

    it('should add new fields to existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        existing: { stringValue: 'value' },
      })

      const doc = await adapter.update(path, {
        newField: { stringValue: 'new value' },
      })

      expect(doc.fields?.existing?.stringValue).toBe('value')
      expect(doc.fields?.newField?.stringValue).toBe('new value')
    })

    it('should update timestamps on modification', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const doc1 = await adapter.set(path, { version: { integerValue: '1' } })

      // Wait a bit to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10))

      const doc2 = await adapter.update(path, { version: { integerValue: '2' } })

      expect(doc2.createTime).toBe(doc1.createTime)
      expect(doc2.updateTime).not.toBe(doc1.updateTime)
    })

    it('should support update with precondition exists=true', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { value: { integerValue: '1' } })

      const doc = await adapter.update(path, {
        value: { integerValue: '2' },
      }, { precondition: { exists: true } })

      expect(doc.fields?.value?.integerValue).toBe('2')
    })

    it('should fail update with precondition exists=true on non-existent doc', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.update(path, { value: { integerValue: '1' } }, { precondition: { exists: true } })
      ).rejects.toThrow()
    })
  })

  // ==========================================================================
  // delete() - removes documents from memory
  // ==========================================================================

  describe('delete() removes documents from memory', () => {
    it('should delete an existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { temp: { booleanValue: true } })

      const deleted = await adapter.delete(path)

      expect(deleted).toBe(true)

      const doc = await adapter.get(path)
      expect(doc).toBeNull()
    })

    it('should return false when deleting non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const deleted = await adapter.delete(path)

      expect(deleted).toBe(false)
    })

    it('should handle multiple deletes idempotently', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const deleted1 = await adapter.delete(path)
      const deleted2 = await adapter.delete(path)

      expect(deleted1).toBe(true)
      expect(deleted2).toBe(false)
    })

    it('should delete document in subcollection', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/users/user123/posts/post456`
      await adapter.set(path, { title: { stringValue: 'My Post' } })

      const deleted = await adapter.delete(path)

      expect(deleted).toBe(true)
      expect(await adapter.get(path)).toBeNull()
    })

    it('should support delete with precondition', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { value: { integerValue: '1' } })

      const deleted = await adapter.delete(path, { precondition: { exists: true } })

      expect(deleted).toBe(true)
    })

    it('should fail delete with precondition exists=true on non-existent doc', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.delete(path, { precondition: { exists: true } })
      ).rejects.toThrow()
    })
  })

  // ==========================================================================
  // exists() - checks document existence
  // ==========================================================================

  describe('exists() checks document existence', () => {
    it('should return false for non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const exists = await adapter.exists(path)

      expect(exists).toBe(false)
    })

    it('should return true for existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })

    it('should return false after document is deleted', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })
      await adapter.delete(path)

      const exists = await adapter.exists(path)

      expect(exists).toBe(false)
    })

    it('should handle special characters in document paths', async () => {
      const path = buildPath(COLLECTION, 'doc-with-special_chars.123')
      await adapter.set(path, { data: { stringValue: 'test' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })

    it('should check existence in subcollections', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/users/user123/posts/post456`
      await adapter.set(path, { title: { stringValue: 'My Post' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })

    it('should check existence for deeply nested subcollections', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/level1/doc1/level2/doc2/level3/doc3`
      await adapter.set(path, { depth: { integerValue: '3' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })
  })

  // ==========================================================================
  // clear() - removes all documents
  // ==========================================================================

  describe('clear() removes all documents', () => {
    it('should remove all documents from memory', async () => {
      // Create multiple documents
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })
      await adapter.set(buildPath('other', 'doc3'), { data: { stringValue: '3' } })

      await adapter.clear()

      expect(await adapter.get(buildPath(COLLECTION, 'doc1'))).toBeNull()
      expect(await adapter.get(buildPath(COLLECTION, 'doc2'))).toBeNull()
      expect(await adapter.get(buildPath('other', 'doc3'))).toBeNull()
    })

    it('should clear documents from all collections', async () => {
      // Create documents in multiple collections
      await adapter.set(buildPath('users', 'user1'), { name: { stringValue: 'User 1' } })
      await adapter.set(buildPath('posts', 'post1'), { title: { stringValue: 'Post 1' } })
      await adapter.set(buildPath('comments', 'comment1'), { text: { stringValue: 'Comment 1' } })

      await adapter.clear()

      expect(await adapter.exists(buildPath('users', 'user1'))).toBe(false)
      expect(await adapter.exists(buildPath('posts', 'post1'))).toBe(false)
      expect(await adapter.exists(buildPath('comments', 'comment1'))).toBe(false)
    })

    it('should clear subcollection documents', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Parent' } })
      await adapter.set(`projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}/doc1/subcol/subdoc1`, {
        name: { stringValue: 'Child' },
      })

      await adapter.clear()

      expect(await adapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)
      expect(await adapter.exists(`projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}/doc1/subcol/subdoc1`)).toBe(false)
    })

    it('should return count of 0 after clear', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })

      await adapter.clear()

      const count = await adapter.count()
      expect(count).toBe(0)
    })
  })

  // ==========================================================================
  // Data doesn't persist across adapter restarts
  // ==========================================================================

  describe('data does not persist across adapter restarts', () => {
    it('should not have data from previous adapter instance', async () => {
      // Create documents in first adapter
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: 'test1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: 'test2' } })

      // Verify documents exist
      expect(await adapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(true)
      expect(await adapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(true)

      // Close and create new adapter (simulating restart)
      await adapter.close()
      const newAdapter = createFirestoreAdapter({
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        type: 'memory',
      })

      // Data should not exist in new adapter
      expect(await newAdapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)
      expect(await newAdapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(false)
      expect(await newAdapter.get(buildPath(COLLECTION, 'doc1'))).toBeNull()
      expect(await newAdapter.get(buildPath(COLLECTION, 'doc2'))).toBeNull()

      await newAdapter.close()
    })

    it('should start fresh after close and recreate', async () => {
      // Add data and verify count
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: 'test' } })
      expect(await adapter.count()).toBe(1)

      // Close and recreate
      await adapter.close()
      const newAdapter = createFirestoreAdapter({
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        type: 'memory',
      })

      // New adapter should be empty
      expect(await newAdapter.count()).toBe(0)

      await newAdapter.close()
    })

    it('should have independent data between multiple adapter instances', async () => {
      const adapter1 = createFirestoreAdapter({
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        type: 'memory',
      })
      const adapter2 = createFirestoreAdapter({
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        type: 'memory',
      })

      // Add data to adapter1
      await adapter1.set(buildPath(COLLECTION, 'doc1'), { source: { stringValue: 'adapter1' } })

      // adapter2 should not see adapter1's data
      expect(await adapter2.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)

      // Add different data to adapter2
      await adapter2.set(buildPath(COLLECTION, 'doc2'), { source: { stringValue: 'adapter2' } })

      // adapter1 should not see adapter2's data
      expect(await adapter1.exists(buildPath(COLLECTION, 'doc2'))).toBe(false)

      await adapter1.close()
      await adapter2.close()
    })
  })

  // ==========================================================================
  // count() - document counting
  // ==========================================================================

  describe('count() returns document count', () => {
    it('should return 0 for empty adapter', async () => {
      const count = await adapter.count()
      expect(count).toBe(0)
    })

    it('should return correct count after adding documents', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { data: { stringValue: '3' } })

      const count = await adapter.count()
      expect(count).toBe(3)
    })

    it('should return correct count for specific collection', async () => {
      await adapter.set(buildPath('users', 'user1'), { name: { stringValue: 'User 1' } })
      await adapter.set(buildPath('users', 'user2'), { name: { stringValue: 'User 2' } })
      await adapter.set(buildPath('posts', 'post1'), { title: { stringValue: 'Post 1' } })

      const userCount = await adapter.count('users')
      expect(userCount).toBe(2)

      const postCount = await adapter.count('posts')
      expect(postCount).toBe(1)
    })

    it('should update count after deletion', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })

      await adapter.delete(buildPath(COLLECTION, 'doc1'))

      const count = await adapter.count()
      expect(count).toBe(1)
    })
  })

  // ==========================================================================
  // list() - collection listing
  // ==========================================================================

  describe('list() returns documents in collection', () => {
    it('should return empty array for empty collection', async () => {
      const docs = await adapter.list('nonexistent')
      expect(docs).toHaveLength(0)
    })

    it('should return all documents in collection', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Doc 3' } })

      const docs = await adapter.list(COLLECTION)
      expect(docs).toHaveLength(3)
    })

    it('should only return direct children, not subcollection documents', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Parent 1' } })
      await adapter.set(`projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}/doc1/subcol/subdoc1`, {
        name: { stringValue: 'Child 1' },
      })

      const docs = await adapter.list(COLLECTION)
      expect(docs).toHaveLength(1)
      expect(docs[0].name).toBe(buildPath(COLLECTION, 'doc1'))
    })

    it('should support pagination with limit and offset', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { order: { integerValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { order: { integerValue: '2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { order: { integerValue: '3' } })
      await adapter.set(buildPath(COLLECTION, 'doc4'), { order: { integerValue: '4' } })
      await adapter.set(buildPath(COLLECTION, 'doc5'), { order: { integerValue: '5' } })

      const docs = await adapter.list(COLLECTION, { limit: 2, offset: 1 })
      expect(docs).toHaveLength(2)
    })
  })

  // ==========================================================================
  // batch() - batch operations
  // ==========================================================================

  describe('batch() supports atomic operations', () => {
    it('should commit batch with multiple set operations', async () => {
      const batch = adapter.batch()

      batch
        .set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
        .set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
        .set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Doc 3' } })

      const result = await batch.commit()

      expect(result.writeResults).toHaveLength(3)
      expect(result.commitTime).toBeDefined()

      // Verify all documents were created
      const doc1 = await adapter.get(buildPath(COLLECTION, 'doc1'))
      const doc2 = await adapter.get(buildPath(COLLECTION, 'doc2'))
      const doc3 = await adapter.get(buildPath(COLLECTION, 'doc3'))

      expect(doc1?.fields?.name?.stringValue).toBe('Doc 1')
      expect(doc2?.fields?.name?.stringValue).toBe('Doc 2')
      expect(doc3?.fields?.name?.stringValue).toBe('Doc 3')
    })

    it('should commit batch with update operations', async () => {
      // Create documents first
      await adapter.set(buildPath(COLLECTION, 'doc1'), { value: { integerValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { value: { integerValue: '2' } })

      const batch = adapter.batch()
      batch
        .update(buildPath(COLLECTION, 'doc1'), { value: { integerValue: '10' } })
        .update(buildPath(COLLECTION, 'doc2'), { value: { integerValue: '20' } })

      await batch.commit()

      const doc1 = await adapter.get(buildPath(COLLECTION, 'doc1'))
      const doc2 = await adapter.get(buildPath(COLLECTION, 'doc2'))

      expect(doc1?.fields?.value?.integerValue).toBe('10')
      expect(doc2?.fields?.value?.integerValue).toBe('20')
    })

    it('should commit batch with delete operations', async () => {
      // Create documents first
      await adapter.set(buildPath(COLLECTION, 'doc1'), { temp: { booleanValue: true } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { temp: { booleanValue: true } })

      const batch = adapter.batch()
      batch
        .delete(buildPath(COLLECTION, 'doc1'))
        .delete(buildPath(COLLECTION, 'doc2'))

      await batch.commit()

      expect(await adapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)
      expect(await adapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(false)
    })

    it('should commit batch with mixed operations', async () => {
      // Create documents to update and delete
      await adapter.set(buildPath(COLLECTION, 'existing'), { status: { stringValue: 'original' } })
      await adapter.set(buildPath(COLLECTION, 'toDelete'), { temp: { booleanValue: true } })

      const batch = adapter.batch()
      batch
        .set(buildPath(COLLECTION, 'new'), { created: { booleanValue: true } })
        .update(buildPath(COLLECTION, 'existing'), { status: { stringValue: 'updated' } })
        .delete(buildPath(COLLECTION, 'toDelete'))

      await batch.commit()

      // Verify new document was created
      const newDoc = await adapter.get(buildPath(COLLECTION, 'new'))
      expect(newDoc?.fields?.created?.booleanValue).toBe(true)

      // Verify existing document was updated
      const existingDoc = await adapter.get(buildPath(COLLECTION, 'existing'))
      expect(existingDoc?.fields?.status?.stringValue).toBe('updated')

      // Verify document was deleted
      expect(await adapter.exists(buildPath(COLLECTION, 'toDelete'))).toBe(false)
    })

    it('should fail entire batch if update targets non-existent document', async () => {
      // Create one document but not the other
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })

      const batch = adapter.batch()
      batch
        .set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
        .update(buildPath(COLLECTION, 'nonexistent'), { value: { integerValue: '1' } })

      await expect(batch.commit()).rejects.toThrow()

      // Verify the set operation was NOT applied (atomic rollback)
      expect(await adapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(false)
    })
  })

  // ==========================================================================
  // Transactions
  // ==========================================================================

  describe('runTransaction() supports transactional operations', () => {
    it('should run a simple transaction', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { count: { integerValue: '0' } })

      await adapter.runTransaction(async (tx) => {
        const doc = await tx.get(path)
        const currentCount = parseInt(doc?.fields?.count?.integerValue || '0', 10)
        tx.set(path, { count: { integerValue: String(currentCount + 1) } })
      })

      const doc = await adapter.get(path)
      expect(doc?.fields?.count?.integerValue).toBe('1')
    })

    it('should rollback on error', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { value: { stringValue: 'original' } })

      await expect(
        adapter.runTransaction(async (tx) => {
          tx.set(path, { value: { stringValue: 'updated' } })
          throw new Error('Intentional error')
        })
      ).rejects.toThrow('Intentional error')

      // Document should be unchanged
      const doc = await adapter.get(path)
      expect(doc?.fields?.value?.stringValue).toBe('original')
    })

    it('should support reading and writing multiple documents', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'doc2')

      await adapter.set(path1, { balance: { integerValue: '100' } })
      await adapter.set(path2, { balance: { integerValue: '50' } })

      await adapter.runTransaction(async (tx) => {
        const doc1 = await tx.get(path1)
        const doc2 = await tx.get(path2)

        const balance1 = parseInt(doc1?.fields?.balance?.integerValue || '0', 10)
        const balance2 = parseInt(doc2?.fields?.balance?.integerValue || '0', 10)

        // Transfer 30 from doc1 to doc2
        tx.set(path1, { balance: { integerValue: String(balance1 - 30) } })
        tx.set(path2, { balance: { integerValue: String(balance2 + 30) } })
      })

      const doc1 = await adapter.get(path1)
      const doc2 = await adapter.get(path2)

      expect(doc1?.fields?.balance?.integerValue).toBe('70')
      expect(doc2?.fields?.balance?.integerValue).toBe('80')
    })
  })
})
