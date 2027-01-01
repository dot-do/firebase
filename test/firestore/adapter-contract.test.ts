/**
 * Firestore Adapter Contract Tests (RED phase)
 *
 * These tests verify that the FirestoreAdapter interface contract is correctly implemented.
 * The adapter contract defines the expected behavior for all adapter implementations.
 *
 * Tests cover:
 * - All adapters implement core CRUD operations (set, get, update, delete, exists, list, clear)
 * - set() returns document with name, fields, createTime, updateTime
 * - get() returns null for non-existent documents
 * - update() throws for non-existent documents
 * - delete() returns boolean indicating whether document was deleted
 * - exists() returns boolean indicating whether document exists
 * - list() returns array of documents in collection
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { createFirestoreAdapter, type FirestoreAdapter } from '../../src/firestore/adapter'
import type { Value } from '../../src/firestore/values'

describe('adapter contract', () => {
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
  // Core Contract: All adapters implement CRUD operations
  // ==========================================================================

  describe('core contract - adapter implements required methods', () => {
    it('should implement set() method', () => {
      expect(typeof adapter.set).toBe('function')
    })

    it('should implement get() method', () => {
      expect(typeof adapter.get).toBe('function')
    })

    it('should implement update() method', () => {
      expect(typeof adapter.update).toBe('function')
    })

    it('should implement delete() method', () => {
      expect(typeof adapter.delete).toBe('function')
    })

    it('should implement exists() method', () => {
      expect(typeof adapter.exists).toBe('function')
    })

    it('should implement list() method', () => {
      expect(typeof adapter.list).toBe('function')
    })

    it('should implement clear() method', () => {
      expect(typeof adapter.clear).toBe('function')
    })

    it('should implement getAll() method', () => {
      expect(typeof adapter.getAll).toBe('function')
    })

    it('should implement batch() method', () => {
      expect(typeof adapter.batch).toBe('function')
    })

    it('should implement commit() method', () => {
      expect(typeof adapter.commit).toBe('function')
    })

    it('should implement beginTransaction() method', () => {
      expect(typeof adapter.beginTransaction).toBe('function')
    })

    it('should implement rollback() method', () => {
      expect(typeof adapter.rollback).toBe('function')
    })

    it('should implement runTransaction() method', () => {
      expect(typeof adapter.runTransaction).toBe('function')
    })

    it('should implement query() method', () => {
      expect(typeof adapter.query).toBe('function')
    })

    it('should implement count() method', () => {
      expect(typeof adapter.count).toBe('function')
    })

    it('should implement close() method', () => {
      expect(typeof adapter.close).toBe('function')
    })

    it('should have readonly config property', () => {
      expect(adapter.config).toBeDefined()
      expect(adapter.config.projectId).toBe(PROJECT_ID)
      expect(adapter.config.databaseId).toBe(DATABASE_ID)
    })
  })

  // ==========================================================================
  // set() Contract: Returns document with required fields
  // ==========================================================================

  describe('set() contract - returns document with required fields', () => {
    it('should return document with name field', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        name: { stringValue: 'Test User' },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.name).toBeDefined()
      expect(typeof doc.name).toBe('string')
      expect(doc.name).toBe(path)
    })

    it('should return document with fields property', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        name: { stringValue: 'Test User' },
        age: { integerValue: '30' },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.fields).toBeDefined()
      expect(typeof doc.fields).toBe('object')
      expect(doc.fields?.name?.stringValue).toBe('Test User')
      expect(doc.fields?.age?.integerValue).toBe('30')
    })

    it('should return document with createTime as ISO 8601 string', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        data: { stringValue: 'test' },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.createTime).toBeDefined()
      expect(typeof doc.createTime).toBe('string')
      // Verify ISO 8601 format
      expect(() => new Date(doc.createTime!)).not.toThrow()
      expect(new Date(doc.createTime!).toISOString()).toBe(doc.createTime)
    })

    it('should return document with updateTime as ISO 8601 string', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        data: { stringValue: 'test' },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.updateTime).toBeDefined()
      expect(typeof doc.updateTime).toBe('string')
      // Verify ISO 8601 format
      expect(() => new Date(doc.updateTime!)).not.toThrow()
      expect(new Date(doc.updateTime!).toISOString()).toBe(doc.updateTime)
    })

    it('should have createTime equal to updateTime on first set', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        data: { stringValue: 'test' },
      }

      const doc = await adapter.set(path, fields)

      expect(doc.createTime).toBe(doc.updateTime)
    })

    it('should preserve createTime but update updateTime on subsequent set', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      const doc1 = await adapter.set(path, { version: { integerValue: '1' } })

      // Wait a bit to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10))

      const doc2 = await adapter.set(path, { version: { integerValue: '2' } })

      expect(doc2.createTime).toBe(doc1.createTime)
      expect(doc2.updateTime).not.toBe(doc1.updateTime)
    })

    it('should return document with all four required fields (name, fields, createTime, updateTime)', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const fields: Record<string, Value> = {
        test: { booleanValue: true },
      }

      const doc = await adapter.set(path, fields)

      // Verify all required fields are present
      expect(doc).toHaveProperty('name')
      expect(doc).toHaveProperty('fields')
      expect(doc).toHaveProperty('createTime')
      expect(doc).toHaveProperty('updateTime')
    })
  })

  // ==========================================================================
  // get() Contract: Returns null for non-existent documents
  // ==========================================================================

  describe('get() contract - returns null for non-existent documents', () => {
    it('should return null when document does not exist', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return null for document that was never created', async () => {
      const path = buildPath(COLLECTION, 'never-created')

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return null after document is deleted', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Create and then delete document
      await adapter.set(path, { temp: { booleanValue: true } })
      await adapter.delete(path)

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return null for subcollection document that does not exist', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/users/user1/posts/nonexistent`

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return document (not null) when document exists', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'exists' } })

      const doc = await adapter.get(path)

      expect(doc).not.toBeNull()
      expect(doc?.name).toBe(path)
    })

    it('should return null from getAll for non-existent documents', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'nonexistent')
      const path3 = buildPath(COLLECTION, 'doc3')

      await adapter.set(path1, { data: { stringValue: '1' } })
      await adapter.set(path3, { data: { stringValue: '3' } })

      const docs = await adapter.getAll([path1, path2, path3])

      expect(docs).toHaveLength(3)
      expect(docs[0]).not.toBeNull()
      expect(docs[1]).toBeNull()
      expect(docs[2]).not.toBeNull()
    })
  })

  // ==========================================================================
  // update() Contract: Throws for non-existent documents
  // ==========================================================================

  describe('update() contract - throws for non-existent documents', () => {
    it('should throw error when updating non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.update(path, { field: { stringValue: 'value' } })
      ).rejects.toThrow()
    })

    it('should throw error with meaningful message', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.update(path, { field: { stringValue: 'value' } })
      ).rejects.toThrow(/not exist/i)
    })

    it('should throw error when updating document that was deleted', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Create and then delete document
      await adapter.set(path, { temp: { booleanValue: true } })
      await adapter.delete(path)

      await expect(
        adapter.update(path, { field: { stringValue: 'value' } })
      ).rejects.toThrow()
    })

    it('should NOT throw when updating existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { original: { stringValue: 'value' } })

      // Should not throw
      await expect(
        adapter.update(path, { updated: { stringValue: 'new value' } })
      ).resolves.toBeDefined()
    })

    it('should return updated document when update succeeds', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { count: { integerValue: '1' } })

      const doc = await adapter.update(path, { count: { integerValue: '2' } })

      expect(doc).toBeDefined()
      expect(doc.name).toBe(path)
      expect(doc.fields?.count?.integerValue).toBe('2')
    })
  })

  // ==========================================================================
  // delete() Contract: Returns boolean
  // ==========================================================================

  describe('delete() contract - returns boolean', () => {
    it('should return true when document exists and is deleted', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const deleted = await adapter.delete(path)

      expect(typeof deleted).toBe('boolean')
      expect(deleted).toBe(true)
    })

    it('should return false when document does not exist', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const deleted = await adapter.delete(path)

      expect(typeof deleted).toBe('boolean')
      expect(deleted).toBe(false)
    })

    it('should return false when deleting already deleted document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { temp: { booleanValue: true } })
      await adapter.delete(path)

      const deleted = await adapter.delete(path)

      expect(typeof deleted).toBe('boolean')
      expect(deleted).toBe(false)
    })

    it('should return boolean (not throw) for any delete operation', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Delete non-existent document should return boolean, not throw
      const result = await adapter.delete(path)

      expect(typeof result).toBe('boolean')
    })

    it('should return true for first delete, false for second delete', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const deleted1 = await adapter.delete(path)
      const deleted2 = await adapter.delete(path)

      expect(deleted1).toBe(true)
      expect(deleted2).toBe(false)
    })
  })

  // ==========================================================================
  // exists() Contract: Returns boolean
  // ==========================================================================

  describe('exists() contract - returns boolean', () => {
    it('should return true when document exists', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const exists = await adapter.exists(path)

      expect(typeof exists).toBe('boolean')
      expect(exists).toBe(true)
    })

    it('should return false when document does not exist', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const exists = await adapter.exists(path)

      expect(typeof exists).toBe('boolean')
      expect(exists).toBe(false)
    })

    it('should return false after document is deleted', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { temp: { booleanValue: true } })
      await adapter.delete(path)

      const exists = await adapter.exists(path)

      expect(typeof exists).toBe('boolean')
      expect(exists).toBe(false)
    })

    it('should return boolean (not throw) for any exists check', async () => {
      const path = buildPath(COLLECTION, DOC_ID)

      // Check non-existent document should return boolean, not throw
      const result = await adapter.exists(path)

      expect(typeof result).toBe('boolean')
    })

    it('should return true immediately after set()', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })

    it('should return false before any document is created', async () => {
      const path = buildPath(COLLECTION, 'never-created')

      const exists = await adapter.exists(path)

      expect(exists).toBe(false)
    })
  })

  // ==========================================================================
  // list() Contract: Returns array of documents
  // ==========================================================================

  describe('list() contract - returns array of documents', () => {
    it('should return empty array for empty collection', async () => {
      const docs = await adapter.list('empty-collection')

      expect(Array.isArray(docs)).toBe(true)
      expect(docs).toHaveLength(0)
    })

    it('should return array of documents for collection with documents', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Doc 3' } })

      const docs = await adapter.list(COLLECTION)

      expect(Array.isArray(docs)).toBe(true)
      expect(docs.length).toBeGreaterThan(0)
      expect(docs).toHaveLength(3)
    })

    it('should return documents with required fields (name, fields, createTime, updateTime)', async () => {
      await adapter.set(buildPath(COLLECTION, DOC_ID), { data: { stringValue: 'test' } })

      const docs = await adapter.list(COLLECTION)

      expect(docs).toHaveLength(1)
      const doc = docs[0]
      expect(doc).toHaveProperty('name')
      expect(doc).toHaveProperty('fields')
      expect(doc).toHaveProperty('createTime')
      expect(doc).toHaveProperty('updateTime')
    })

    it('should return only direct children, not subcollection documents', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Parent' } })
      await adapter.set(
        `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}/doc1/subcol/subdoc`,
        { name: { stringValue: 'Child' } }
      )

      const docs = await adapter.list(COLLECTION)

      expect(docs).toHaveLength(1)
      expect(docs[0].name).toBe(buildPath(COLLECTION, 'doc1'))
    })

    it('should return empty array after all documents are deleted', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })

      await adapter.delete(buildPath(COLLECTION, 'doc1'))
      await adapter.delete(buildPath(COLLECTION, 'doc2'))

      const docs = await adapter.list(COLLECTION)

      expect(Array.isArray(docs)).toBe(true)
      expect(docs).toHaveLength(0)
    })

    it('should return array type even for non-existent collection', async () => {
      const docs = await adapter.list('collection-that-never-existed')

      expect(Array.isArray(docs)).toBe(true)
    })

    it('should support pagination with limit option', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { order: { integerValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { order: { integerValue: '2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { order: { integerValue: '3' } })

      const docs = await adapter.list(COLLECTION, { limit: 2 })

      expect(Array.isArray(docs)).toBe(true)
      expect(docs.length).toBeLessThanOrEqual(2)
    })

    it('should support pagination with offset option', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { order: { integerValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { order: { integerValue: '2' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { order: { integerValue: '3' } })

      const allDocs = await adapter.list(COLLECTION)
      const offsetDocs = await adapter.list(COLLECTION, { offset: 1 })

      expect(Array.isArray(offsetDocs)).toBe(true)
      expect(offsetDocs.length).toBe(allDocs.length - 1)
    })
  })

  // ==========================================================================
  // clear() Contract: Removes all documents
  // ==========================================================================

  describe('clear() contract - removes all documents', () => {
    it('should remove all documents from adapter', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })
      await adapter.set(buildPath('other', 'doc3'), { data: { stringValue: '3' } })

      await adapter.clear()

      expect(await adapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)
      expect(await adapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(false)
      expect(await adapter.exists(buildPath('other', 'doc3'))).toBe(false)
    })

    it('should result in count of 0 after clear', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })

      await adapter.clear()

      const count = await adapter.count()
      expect(count).toBe(0)
    })

    it('should result in empty list for all collections after clear', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath('other', 'doc2'), { data: { stringValue: '2' } })

      await adapter.clear()

      expect(await adapter.list(COLLECTION)).toHaveLength(0)
      expect(await adapter.list('other')).toHaveLength(0)
    })

    it('should be safe to call on empty adapter', async () => {
      await expect(adapter.clear()).resolves.not.toThrow()
    })

    it('should be safe to call multiple times', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })

      await adapter.clear()
      await adapter.clear()
      await adapter.clear()

      expect(await adapter.count()).toBe(0)
    })

    it('should allow creating documents after clear', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.clear()

      // Should be able to create new documents after clear
      await expect(
        adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })
      ).resolves.toBeDefined()

      expect(await adapter.exists(buildPath(COLLECTION, 'doc2'))).toBe(true)
    })
  })
})
