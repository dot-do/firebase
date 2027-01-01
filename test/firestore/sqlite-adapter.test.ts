/**
 * SQLite Firestore Adapter Tests (RED phase)
 *
 * These tests define the expected behavior for a SQLite-backed Firestore adapter.
 * Tests should FAIL initially because the SQLiteFirestoreAdapter doesn't exist yet.
 *
 * The SQLiteFirestoreAdapter will provide a persistent storage backend for Firestore
 * documents, allowing data to survive restarts unlike the in-memory implementation.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { Value } from '../../src/firestore/values'

// ============================================================================
// SQLite Firestore Adapter Interface (to be implemented)
// ============================================================================

/**
 * Document representation for SQLite storage
 */
export interface SQLiteDocument {
  /** Document name in format: projects/{project}/databases/{db}/documents/{path} */
  name: string
  /** Document fields */
  fields?: Record<string, Value>
  /** Creation timestamp (RFC3339) */
  createTime?: string
  /** Last update timestamp (RFC3339) */
  updateTime?: string
}

/**
 * Options for getting a document
 */
export interface SQLiteGetOptions {
  /** List of field paths to return. If not set, returns all fields. */
  fieldMask?: string[]
}

/**
 * Options for updating/setting a document
 */
export interface SQLiteSetOptions {
  /** If true, the document must exist for the operation to succeed */
  merge?: boolean
  /** List of field paths to update. If not set, updates all fields. */
  updateMask?: string[]
}

/**
 * Options for updating a document
 */
export interface SQLiteUpdateOptions {
  /** List of field paths to update */
  updateMask?: string[]
}

/**
 * Options for listing documents in a collection
 */
export interface SQLiteListOptions {
  /** Maximum number of documents to return */
  pageSize?: number
  /** Page token for pagination (document name to start after) */
  pageToken?: string
  /** List of field paths to return. If not set, returns all fields. */
  fieldMask?: string[]
  /** Order by field path */
  orderBy?: string
  /** Order direction: 'asc' or 'desc' */
  orderDirection?: 'asc' | 'desc'
}

/**
 * Result of listing documents in a collection
 */
export interface SQLiteListResult {
  /** Array of documents */
  documents: SQLiteDocument[]
  /** Next page token (if there are more documents) */
  nextPageToken?: string
}

/**
 * SQLite Firestore Adapter Interface
 *
 * Provides a persistent SQLite-backed storage for Firestore documents.
 * This interface mirrors the Firestore document CRUD operations but uses
 * SQLite for persistence.
 */
export interface SQLiteFirestoreAdapter {
  /**
   * Initialize the adapter (create tables, etc.)
   */
  initialize(): Promise<void>

  /**
   * Close the database connection
   */
  close(): Promise<void>

  /**
   * Set (create or overwrite) a document
   *
   * @param path - Full document path
   * @param fields - Document fields to set
   * @param options - Optional set options
   * @returns The created/updated document
   */
  set(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteSetOptions
  ): Promise<SQLiteDocument>

  /**
   * Get a document by path
   *
   * @param path - Full document path
   * @param options - Optional get options
   * @returns The document if found, or null if not found
   */
  get(path: string, options?: SQLiteGetOptions): Promise<SQLiteDocument | null>

  /**
   * Update specific fields of a document (document must exist)
   *
   * @param path - Full document path
   * @param fields - Fields to update
   * @param options - Optional update options
   * @returns The updated document
   * @throws Error if document doesn't exist
   */
  update(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteUpdateOptions
  ): Promise<SQLiteDocument>

  /**
   * Delete a document
   *
   * @param path - Full document path
   * @returns true if deleted, false if not found
   */
  delete(path: string): Promise<boolean>

  /**
   * Check if a document exists
   *
   * @param path - Full document path
   * @returns true if document exists
   */
  exists(path: string): Promise<boolean>

  /**
   * List all documents in a collection
   *
   * @param collectionPath - Full collection path
   * @param options - Optional list options
   * @returns List result with documents and optional next page token
   */
  list(collectionPath: string, options?: SQLiteListOptions): Promise<SQLiteListResult>

  /**
   * Clear all documents (for testing)
   */
  clear(): Promise<void>
}

// ============================================================================
// Test Suite
// ============================================================================

describe('SQLiteFirestoreAdapter', () => {
  // This import will fail because the module doesn't exist yet (RED phase)
  let adapter: SQLiteFirestoreAdapter

  const PROJECT_ID = 'test-project'
  const DATABASE_ID = '(default)'
  const COLLECTION = 'users'
  const DOC_ID = 'user123'

  // Helper to build document paths
  function buildPath(collection: string, docId: string): string {
    return `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${collection}/${docId}`
  }

  beforeEach(async () => {
    // Import will fail in RED phase - this is intentional
    // @ts-expect-error - Module doesn't exist yet (RED phase)
    const { SQLiteFirestoreAdapter: Adapter } = await import('../../src/firestore/sqlite-adapter')
    adapter = new Adapter(':memory:') // Use in-memory SQLite for tests
    await adapter.initialize()
  })

  afterEach(async () => {
    if (adapter) {
      await adapter.clear()
      await adapter.close()
    }
  })

  // ==========================================================================
  // Document Set (Create) Tests
  // ==========================================================================

  describe('set (create document)', () => {
    it('should create a new document', async () => {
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
      expect(doc.fields).toBeUndefined()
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
        intVal: { integerValue: '9007199254740991' }, // Max safe integer
        doubleVal: { doubleValue: 3.14159 },
        timestampVal: { timestampValue: '2024-01-15T10:30:00.000Z' },
        stringVal: { stringValue: 'hello world' },
        bytesVal: { bytesValue: 'SGVsbG8gV29ybGQ=' }, // "Hello World" in base64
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
  })

  // ==========================================================================
  // Document Get (Read) Tests
  // ==========================================================================

  describe('get (read document)', () => {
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

      const doc = await adapter.get(path, { fieldMask: ['field1', 'field3'] })

      expect(doc?.fields?.field1?.stringValue).toBe('value1')
      expect(doc?.fields?.field3?.stringValue).toBe('value3')
      expect(doc?.fields?.field2).toBeUndefined()
    })

    it('should handle nested field masks', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        user: {
          mapValue: {
            fields: {
              name: { stringValue: 'John' },
              email: { stringValue: 'john@example.com' },
              phone: { stringValue: '555-1234' },
            },
          },
        },
        metadata: {
          mapValue: {
            fields: {
              created: { timestampValue: '2024-01-01T00:00:00.000Z' },
            },
          },
        },
      })

      const doc = await adapter.get(path, { fieldMask: ['user.name', 'user.email'] })

      expect(doc?.fields?.user?.mapValue?.fields?.name?.stringValue).toBe('John')
      expect(doc?.fields?.user?.mapValue?.fields?.email?.stringValue).toBe('john@example.com')
      expect(doc?.fields?.user?.mapValue?.fields?.phone).toBeUndefined()
      expect(doc?.fields?.metadata).toBeUndefined()
    })

    it('should preserve document timestamps', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      const doc1 = await adapter.set(path, { version: { integerValue: '1' } })

      const doc2 = await adapter.get(path)

      expect(doc2?.createTime).toBe(doc1.createTime)
      expect(doc2?.updateTime).toBe(doc1.updateTime)
    })
  })

  // ==========================================================================
  // Document Update Tests
  // ==========================================================================

  describe('update (modify document)', () => {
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

    it('should support update masks for partial updates', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        field1: { stringValue: 'original1' },
        field2: { stringValue: 'original2' },
        field3: { stringValue: 'original3' },
      })

      const doc = await adapter.update(
        path,
        {
          field1: { stringValue: 'updated1' },
          field2: { stringValue: 'updated2' },
        },
        { updateMask: ['field2'] }
      )

      expect(doc.fields?.field1?.stringValue).toBe('original1') // Not in mask
      expect(doc.fields?.field2?.stringValue).toBe('updated2') // In mask
      expect(doc.fields?.field3?.stringValue).toBe('original3') // Preserved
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
  })

  // ==========================================================================
  // Nested Field Update Tests
  // ==========================================================================

  describe('nested field updates', () => {
    it('should update nested fields using dot notation in update mask', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        user: {
          mapValue: {
            fields: {
              name: { stringValue: 'John' },
              email: { stringValue: 'john@old.com' },
            },
          },
        },
      })

      const doc = await adapter.update(
        path,
        {
          user: {
            mapValue: {
              fields: {
                email: { stringValue: 'john@new.com' },
              },
            },
          },
        },
        { updateMask: ['user.email'] }
      )

      expect(doc.fields?.user?.mapValue?.fields?.name?.stringValue).toBe('John')
      expect(doc.fields?.user?.mapValue?.fields?.email?.stringValue).toBe('john@new.com')
    })

    it('should create nested structure if it does not exist', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        existing: { stringValue: 'value' },
      })

      const doc = await adapter.update(
        path,
        {
          nested: {
            mapValue: {
              fields: {
                deep: {
                  mapValue: {
                    fields: {
                      value: { stringValue: 'deep value' },
                    },
                  },
                },
              },
            },
          },
        },
        { updateMask: ['nested.deep.value'] }
      )

      expect(doc.fields?.existing?.stringValue).toBe('value')
      expect(doc.fields?.nested?.mapValue?.fields?.deep?.mapValue?.fields?.value?.stringValue).toBe('deep value')
    })

    it('should handle deeply nested array updates', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, {
        data: {
          mapValue: {
            fields: {
              items: {
                arrayValue: {
                  values: [
                    { stringValue: 'item1' },
                    { stringValue: 'item2' },
                  ],
                },
              },
            },
          },
        },
      })

      const doc = await adapter.update(
        path,
        {
          data: {
            mapValue: {
              fields: {
                items: {
                  arrayValue: {
                    values: [
                      { stringValue: 'item1' },
                      { stringValue: 'item2' },
                      { stringValue: 'item3' },
                    ],
                  },
                },
              },
            },
          },
        },
        { updateMask: ['data.items'] }
      )

      expect(doc.fields?.data?.mapValue?.fields?.items?.arrayValue?.values).toHaveLength(3)
    })
  })

  // ==========================================================================
  // Document Delete Tests
  // ==========================================================================

  describe('delete', () => {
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
  })

  // ==========================================================================
  // Document Not Found Scenarios
  // ==========================================================================

  describe('document not found scenarios', () => {
    it('should return null for get on deleted document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })
      await adapter.delete(path)

      const doc = await adapter.get(path)

      expect(doc).toBeNull()
    })

    it('should return false for exists on non-existent document', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      const exists = await adapter.exists(path)

      expect(exists).toBe(false)
    })

    it('should return true for exists on existing document', async () => {
      const path = buildPath(COLLECTION, DOC_ID)
      await adapter.set(path, { data: { stringValue: 'test' } })

      const exists = await adapter.exists(path)

      expect(exists).toBe(true)
    })

    it('should handle special characters in document paths', async () => {
      const path = buildPath(COLLECTION, 'doc-with-special_chars.123')
      await adapter.set(path, { data: { stringValue: 'test' } })

      const doc = await adapter.get(path)

      expect(doc).not.toBeNull()
      expect(doc?.name).toBe(path)
    })

    it('should handle subcollection documents', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/users/user123/posts/post456`
      await adapter.set(path, {
        title: { stringValue: 'My Post' },
        content: { stringValue: 'Post content' },
      })

      const doc = await adapter.get(path)

      expect(doc).not.toBeNull()
      expect(doc?.fields?.title?.stringValue).toBe('My Post')
    })

    it('should handle deeply nested subcollections', async () => {
      const path = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/level1/doc1/level2/doc2/level3/doc3`
      await adapter.set(path, { depth: { integerValue: '3' } })

      const doc = await adapter.get(path)

      expect(doc).not.toBeNull()
      expect(doc?.fields?.depth?.integerValue).toBe('3')
    })
  })

  // ==========================================================================
  // Clear Operation Tests
  // ==========================================================================

  describe('clear', () => {
    it('should remove all documents', async () => {
      // Create multiple documents
      await adapter.set(buildPath(COLLECTION, 'doc1'), { data: { stringValue: '1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { data: { stringValue: '2' } })
      await adapter.set(buildPath('other', 'doc3'), { data: { stringValue: '3' } })

      await adapter.clear()

      expect(await adapter.get(buildPath(COLLECTION, 'doc1'))).toBeNull()
      expect(await adapter.get(buildPath(COLLECTION, 'doc2'))).toBeNull()
      expect(await adapter.get(buildPath('other', 'doc3'))).toBeNull()
    })
  })

  // ==========================================================================
  // Batch Write Tests
  // ==========================================================================

  describe('batch writes', () => {
    it('should create a batch and queue set operations', async () => {
      const batch = adapter.batch()

      expect(batch.operationCount).toBe(0)

      batch.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
      batch.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })

      expect(batch.operationCount).toBe(2)
    })

    it('should commit batch with multiple set operations atomically', async () => {
      const batch = adapter.batch()

      batch
        .set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
        .set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
        .set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Doc 3' } })

      const result = await batch.commit()

      expect(result.results).toHaveLength(3)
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
      // Create a document to update and delete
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
      const batch = adapter.batch()
      batch
        .set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })
        .update(buildPath(COLLECTION, 'nonexistent'), { value: { integerValue: '1' } })

      await expect(batch.commit()).rejects.toThrow('Document not found')

      // Verify the set operation was NOT applied (atomic rollback)
      expect(await adapter.exists(buildPath(COLLECTION, 'doc1'))).toBe(false)
    })

    it('should throw error when committing already committed batch', async () => {
      const batch = adapter.batch()
      batch.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })

      await batch.commit()

      await expect(batch.commit()).rejects.toThrow('Batch has already been committed')
    })

    it('should throw error when adding operations to committed batch', async () => {
      const batch = adapter.batch()
      batch.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Doc 1' } })

      await batch.commit()

      expect(() => {
        batch.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Doc 2' } })
      }).toThrow('Batch has already been committed')
    })

    it('should handle empty batch commit', async () => {
      const batch = adapter.batch()

      const result = await batch.commit()

      expect(result.results).toHaveLength(0)
      expect(result.commitTime).toBeDefined()
      expect(batch.isCommitted).toBe(true)
    })

    it('should support method chaining', async () => {
      const batch = adapter.batch()

      const result = batch
        .set(buildPath(COLLECTION, 'doc1'), { a: { stringValue: '1' } })
        .set(buildPath(COLLECTION, 'doc2'), { b: { stringValue: '2' } })
        .delete(buildPath(COLLECTION, 'doc3'))

      expect(result).toBe(batch)
      expect(batch.operationCount).toBe(3)
    })

    it('should rollback on failure preserving original state', async () => {
      // Create original documents
      await adapter.set(buildPath(COLLECTION, 'doc1'), { original: { stringValue: 'value1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { original: { stringValue: 'value2' } })

      const batch = adapter.batch()
      batch
        .set(buildPath(COLLECTION, 'doc1'), { modified: { stringValue: 'new1' } })
        .set(buildPath(COLLECTION, 'doc2'), { modified: { stringValue: 'new2' } })
        .update(buildPath(COLLECTION, 'nonexistent'), { fail: { booleanValue: true } })

      await expect(batch.commit()).rejects.toThrow()

      // Verify original documents are preserved
      const doc1 = await adapter.get(buildPath(COLLECTION, 'doc1'))
      const doc2 = await adapter.get(buildPath(COLLECTION, 'doc2'))

      expect(doc1?.fields?.original?.stringValue).toBe('value1')
      expect(doc2?.fields?.original?.stringValue).toBe('value2')
      expect(doc1?.fields?.modified).toBeUndefined()
      expect(doc2?.fields?.modified).toBeUndefined()
    })

    it('should support set with merge option', async () => {
      // Create original document
      await adapter.set(buildPath(COLLECTION, 'doc1'), {
        field1: { stringValue: 'original' },
        field2: { stringValue: 'keep' },
      })

      const batch = adapter.batch()
      batch.set(
        buildPath(COLLECTION, 'doc1'),
        { field1: { stringValue: 'updated' } },
        { merge: true }
      )

      await batch.commit()

      const doc = await adapter.get(buildPath(COLLECTION, 'doc1'))
      expect(doc?.fields?.field1?.stringValue).toBe('updated')
      expect(doc?.fields?.field2?.stringValue).toBe('keep')
    })
  })

  // ==========================================================================
  // Collection Query (List) Tests
  // ==========================================================================

  describe('list (collection queries)', () => {
    const COLLECTION_PATH = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}`

    it('should return empty array for empty collection', async () => {
      const result = await adapter.list(COLLECTION_PATH)

      expect(result.documents).toHaveLength(0)
      expect(result.nextPageToken).toBeUndefined()
    })

    it('should return all documents in a collection', async () => {
      // Create multiple documents in the collection
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Alice' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Bob' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Charlie' } })

      const result = await adapter.list(COLLECTION_PATH)

      expect(result.documents).toHaveLength(3)
      expect(result.nextPageToken).toBeUndefined()
    })

    it('should only return direct children, not subcollection documents', async () => {
      // Create documents in the main collection
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Parent 1' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Parent 2' } })

      // Create subcollection documents
      await adapter.set(`${COLLECTION_PATH}/doc1/subcollection/subdoc1`, { name: { stringValue: 'Child 1' } })
      await adapter.set(`${COLLECTION_PATH}/doc2/subcollection/subdoc2`, { name: { stringValue: 'Child 2' } })

      const result = await adapter.list(COLLECTION_PATH)

      expect(result.documents).toHaveLength(2)
      expect(result.documents.every((d) => !d.name.includes('subcollection'))).toBe(true)
    })

    it('should support pagination with pageSize', async () => {
      // Create 5 documents
      for (let i = 1; i <= 5; i++) {
        await adapter.set(buildPath(COLLECTION, `doc${i}`), { order: { integerValue: String(i) } })
      }

      const result = await adapter.list(COLLECTION_PATH, { pageSize: 2 })

      expect(result.documents).toHaveLength(2)
      expect(result.nextPageToken).toBeDefined()
    })

    it('should support pagination with pageToken', async () => {
      // Create 5 documents
      for (let i = 1; i <= 5; i++) {
        await adapter.set(buildPath(COLLECTION, `doc${i}`), { order: { integerValue: String(i) } })
      }

      // Get first page
      const firstPage = await adapter.list(COLLECTION_PATH, { pageSize: 2 })
      expect(firstPage.documents).toHaveLength(2)

      // Get second page using page token
      const secondPage = await adapter.list(COLLECTION_PATH, {
        pageSize: 2,
        pageToken: firstPage.nextPageToken,
      })

      expect(secondPage.documents).toHaveLength(2)
      // Ensure no overlap with first page
      const firstPageNames = firstPage.documents.map((d) => d.name)
      const secondPageNames = secondPage.documents.map((d) => d.name)
      expect(firstPageNames.some((n) => secondPageNames.includes(n))).toBe(false)
    })

    it('should return all remaining documents in last page', async () => {
      // Create 5 documents
      for (let i = 1; i <= 5; i++) {
        await adapter.set(buildPath(COLLECTION, `doc${i}`), { order: { integerValue: String(i) } })
      }

      // Get first page of 3
      const firstPage = await adapter.list(COLLECTION_PATH, { pageSize: 3 })

      // Get second page (should have remaining 2)
      const secondPage = await adapter.list(COLLECTION_PATH, {
        pageSize: 3,
        pageToken: firstPage.nextPageToken,
      })

      expect(secondPage.documents).toHaveLength(2)
      expect(secondPage.nextPageToken).toBeUndefined()
    })

    it('should sort by document name by default', async () => {
      await adapter.set(buildPath(COLLECTION, 'charlie'), { name: { stringValue: 'Charlie' } })
      await adapter.set(buildPath(COLLECTION, 'alice'), { name: { stringValue: 'Alice' } })
      await adapter.set(buildPath(COLLECTION, 'bob'), { name: { stringValue: 'Bob' } })

      const result = await adapter.list(COLLECTION_PATH)

      expect(result.documents[0].name).toContain('alice')
      expect(result.documents[1].name).toContain('bob')
      expect(result.documents[2].name).toContain('charlie')
    })

    it('should support ordering by field in ascending order', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { score: { integerValue: '30' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { score: { integerValue: '10' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { score: { integerValue: '20' } })

      const result = await adapter.list(COLLECTION_PATH, { orderBy: 'score', orderDirection: 'asc' })

      expect(result.documents[0].fields?.score?.integerValue).toBe('10')
      expect(result.documents[1].fields?.score?.integerValue).toBe('20')
      expect(result.documents[2].fields?.score?.integerValue).toBe('30')
    })

    it('should support ordering by field in descending order', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { score: { integerValue: '30' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { score: { integerValue: '10' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { score: { integerValue: '20' } })

      const result = await adapter.list(COLLECTION_PATH, { orderBy: 'score', orderDirection: 'desc' })

      expect(result.documents[0].fields?.score?.integerValue).toBe('30')
      expect(result.documents[1].fields?.score?.integerValue).toBe('20')
      expect(result.documents[2].fields?.score?.integerValue).toBe('10')
    })

    it('should support ordering by string field', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Charlie' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'Alice' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { name: { stringValue: 'Bob' } })

      const result = await adapter.list(COLLECTION_PATH, { orderBy: 'name', orderDirection: 'asc' })

      expect(result.documents[0].fields?.name?.stringValue).toBe('Alice')
      expect(result.documents[1].fields?.name?.stringValue).toBe('Bob')
      expect(result.documents[2].fields?.name?.stringValue).toBe('Charlie')
    })

    it('should support field masks', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), {
        name: { stringValue: 'Alice' },
        email: { stringValue: 'alice@example.com' },
        phone: { stringValue: '555-1234' },
      })
      await adapter.set(buildPath(COLLECTION, 'doc2'), {
        name: { stringValue: 'Bob' },
        email: { stringValue: 'bob@example.com' },
        phone: { stringValue: '555-5678' },
      })

      const result = await adapter.list(COLLECTION_PATH, { fieldMask: ['name', 'email'] })

      expect(result.documents).toHaveLength(2)
      for (const doc of result.documents) {
        expect(doc.fields?.name).toBeDefined()
        expect(doc.fields?.email).toBeDefined()
        expect(doc.fields?.phone).toBeUndefined()
      }
    })

    it('should handle documents with missing order field', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { score: { integerValue: '30' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { name: { stringValue: 'No score' } }) // Missing score
      await adapter.set(buildPath(COLLECTION, 'doc3'), { score: { integerValue: '10' } })

      const result = await adapter.list(COLLECTION_PATH, { orderBy: 'score', orderDirection: 'asc' })

      expect(result.documents).toHaveLength(3)
      // Documents with undefined values should come first
      expect(result.documents[0].fields?.score).toBeUndefined()
    })

    it('should handle collection path with trailing slash', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { name: { stringValue: 'Test' } })

      const result = await adapter.list(COLLECTION_PATH + '/')

      expect(result.documents).toHaveLength(1)
    })

    it('should return empty for non-existent collection', async () => {
      const result = await adapter.list(`projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/nonexistent`)

      expect(result.documents).toHaveLength(0)
      expect(result.nextPageToken).toBeUndefined()
    })

    it('should support ordering with pagination', async () => {
      // Create 5 documents with scores
      await adapter.set(buildPath(COLLECTION, 'doc1'), { score: { integerValue: '50' } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { score: { integerValue: '30' } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { score: { integerValue: '40' } })
      await adapter.set(buildPath(COLLECTION, 'doc4'), { score: { integerValue: '10' } })
      await adapter.set(buildPath(COLLECTION, 'doc5'), { score: { integerValue: '20' } })

      // Get first page ordered by score ascending
      const firstPage = await adapter.list(COLLECTION_PATH, {
        orderBy: 'score',
        orderDirection: 'asc',
        pageSize: 2,
      })

      expect(firstPage.documents).toHaveLength(2)
      expect(firstPage.documents[0].fields?.score?.integerValue).toBe('10')
      expect(firstPage.documents[1].fields?.score?.integerValue).toBe('20')

      // Get second page
      const secondPage = await adapter.list(COLLECTION_PATH, {
        orderBy: 'score',
        orderDirection: 'asc',
        pageSize: 2,
        pageToken: firstPage.nextPageToken,
      })

      expect(secondPage.documents).toHaveLength(2)
      expect(secondPage.documents[0].fields?.score?.integerValue).toBe('30')
      expect(secondPage.documents[1].fields?.score?.integerValue).toBe('40')
    })

    it('should handle boolean ordering', async () => {
      await adapter.set(buildPath(COLLECTION, 'doc1'), { active: { booleanValue: false } })
      await adapter.set(buildPath(COLLECTION, 'doc2'), { active: { booleanValue: true } })
      await adapter.set(buildPath(COLLECTION, 'doc3'), { active: { booleanValue: false } })

      const result = await adapter.list(COLLECTION_PATH, { orderBy: 'active', orderDirection: 'asc' })

      expect(result.documents).toHaveLength(3)
      expect(result.documents[0].fields?.active?.booleanValue).toBe(false)
      expect(result.documents[1].fields?.active?.booleanValue).toBe(false)
      expect(result.documents[2].fields?.active?.booleanValue).toBe(true)
    })
  })

  // ==========================================================================
  // Transaction Tests (RED phase - runTransaction not implemented)
  // ==========================================================================

  describe('transactions', () => {
    it('should read a document within a transaction', async () => {
      const path = buildPath(COLLECTION, 'doc1')
      await adapter.set(path, { value: { integerValue: '100' } })

      const result = await adapter.runTransaction(async (transaction) => {
        const doc = await transaction.get(path)
        return doc
      })

      expect(result).not.toBeNull()
      expect(result?.fields?.value?.integerValue).toBe('100')
    })

    it('should write a document within a transaction', async () => {
      const path = buildPath(COLLECTION, 'doc1')

      await adapter.runTransaction(async (transaction) => {
        await transaction.set(path, { created: { booleanValue: true } })
      })

      const doc = await adapter.get(path)
      expect(doc).not.toBeNull()
      expect(doc?.fields?.created?.booleanValue).toBe(true)
    })

    it('should perform read-modify-write (get then update) atomically', async () => {
      const path = buildPath(COLLECTION, 'counter')
      await adapter.set(path, { count: { integerValue: '10' } })

      await adapter.runTransaction(async (transaction) => {
        const doc = await transaction.get(path)
        const currentCount = parseInt(doc?.fields?.count?.integerValue || '0', 10)
        await transaction.update(path, { count: { integerValue: String(currentCount + 5) } })
      })

      const doc = await adapter.get(path)
      expect(doc?.fields?.count?.integerValue).toBe('15')
    })

    it('should rollback all writes on transaction failure', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'doc2')

      // Create initial document
      await adapter.set(path1, { status: { stringValue: 'original' } })

      await expect(
        adapter.runTransaction(async (transaction) => {
          // This write should be rolled back
          await transaction.set(path1, { status: { stringValue: 'modified' } })
          await transaction.set(path2, { created: { booleanValue: true } })

          // Throw an error to trigger rollback
          throw new Error('Transaction intentionally failed')
        })
      ).rejects.toThrow('Transaction intentionally failed')

      // Verify original document is unchanged
      const doc1 = await adapter.get(path1)
      expect(doc1?.fields?.status?.stringValue).toBe('original')

      // Verify second document was not created
      const doc2 = await adapter.get(path2)
      expect(doc2).toBeNull()
    })

    it('should isolate transaction writes until commit (changes not visible outside)', async () => {
      const path = buildPath(COLLECTION, 'doc1')
      await adapter.set(path, { value: { integerValue: '1' } })

      let valueReadDuringTransaction: string | undefined
      let valueReadOutsideTransaction: string | undefined

      await adapter.runTransaction(async (transaction) => {
        // Modify within transaction
        await transaction.set(path, { value: { integerValue: '999' } })

        // Read within transaction should see the new value
        const docInTx = await transaction.get(path)
        valueReadDuringTransaction = docInTx?.fields?.value?.integerValue

        // Read outside transaction should see original value
        const docOutside = await adapter.get(path)
        valueReadOutsideTransaction = docOutside?.fields?.value?.integerValue
      })

      // Within transaction should see uncommitted write
      expect(valueReadDuringTransaction).toBe('999')

      // Outside transaction should see original until commit
      expect(valueReadOutsideTransaction).toBe('1')

      // After commit, should see new value
      const docAfterCommit = await adapter.get(path)
      expect(docAfterCommit?.fields?.value?.integerValue).toBe('999')
    })

    it('should retry transaction on contention', async () => {
      const path = buildPath(COLLECTION, 'counter')
      await adapter.set(path, { count: { integerValue: '0' } })

      let attemptCount = 0

      await adapter.runTransaction(
        async (transaction) => {
          attemptCount++

          const doc = await transaction.get(path)
          const currentCount = parseInt(doc?.fields?.count?.integerValue || '0', 10)

          // Simulate contention on first attempt by throwing retry error
          if (attemptCount === 1) {
            const error = new Error('Contention detected')
            ;(error as any).code = 'ABORTED' // Firestore contention error code
            throw error
          }

          await transaction.update(path, { count: { integerValue: String(currentCount + 1) } })
        },
        { maxAttempts: 3 }
      )

      // Transaction should have retried
      expect(attemptCount).toBe(2)

      // Final value should be correct
      const doc = await adapter.get(path)
      expect(doc?.fields?.count?.integerValue).toBe('1')
    })

    it('should fail after max retry attempts', async () => {
      const path = buildPath(COLLECTION, 'doc1')
      await adapter.set(path, { value: { integerValue: '1' } })

      let attemptCount = 0

      await expect(
        adapter.runTransaction(
          async (transaction) => {
            attemptCount++
            await transaction.get(path)

            // Always throw contention error
            const error = new Error('Contention detected')
            ;(error as any).code = 'ABORTED'
            throw error
          },
          { maxAttempts: 3 }
        )
      ).rejects.toThrow()

      // Should have attempted exactly maxAttempts times
      expect(attemptCount).toBe(3)
    })

    it('should support delete within transaction', async () => {
      const path = buildPath(COLLECTION, 'doc1')
      await adapter.set(path, { temp: { booleanValue: true } })

      await adapter.runTransaction(async (transaction) => {
        await transaction.delete(path)
      })

      const doc = await adapter.get(path)
      expect(doc).toBeNull()
    })

    it('should handle multiple operations in a single transaction', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'doc2')
      const path3 = buildPath(COLLECTION, 'doc3')

      await adapter.set(path1, { status: { stringValue: 'existing' } })
      await adapter.set(path3, { toDelete: { booleanValue: true } })

      await adapter.runTransaction(async (transaction) => {
        // Update existing document
        await transaction.update(path1, { status: { stringValue: 'updated' } })

        // Create new document
        await transaction.set(path2, { created: { booleanValue: true } })

        // Delete document
        await transaction.delete(path3)
      })

      const doc1 = await adapter.get(path1)
      expect(doc1?.fields?.status?.stringValue).toBe('updated')

      const doc2 = await adapter.get(path2)
      expect(doc2?.fields?.created?.booleanValue).toBe(true)

      const doc3 = await adapter.get(path3)
      expect(doc3).toBeNull()
    })

    it('should return value from transaction callback', async () => {
      const path = buildPath(COLLECTION, 'doc1')
      await adapter.set(path, {
        name: { stringValue: 'Test' },
        count: { integerValue: '42' },
      })

      const result = await adapter.runTransaction(async (transaction) => {
        const doc = await transaction.get(path)
        return {
          name: doc?.fields?.name?.stringValue,
          count: parseInt(doc?.fields?.count?.integerValue || '0', 10),
        }
      })

      expect(result).toEqual({ name: 'Test', count: 42 })
    })

    it('should throw error when updating non-existent document in transaction', async () => {
      const path = buildPath(COLLECTION, 'nonexistent')

      await expect(
        adapter.runTransaction(async (transaction) => {
          await transaction.update(path, { field: { stringValue: 'value' } })
        })
      ).rejects.toThrow()
    })

    it('should handle transaction with only reads (no writes)', async () => {
      const path1 = buildPath(COLLECTION, 'doc1')
      const path2 = buildPath(COLLECTION, 'doc2')

      await adapter.set(path1, { value: { integerValue: '10' } })
      await adapter.set(path2, { value: { integerValue: '20' } })

      const result = await adapter.runTransaction(async (transaction) => {
        const doc1 = await transaction.get(path1)
        const doc2 = await transaction.get(path2)

        const val1 = parseInt(doc1?.fields?.value?.integerValue || '0', 10)
        const val2 = parseInt(doc2?.fields?.value?.integerValue || '0', 10)

        return val1 + val2
      })

      expect(result).toBe(30)
    })
  })

  // ==========================================================================
  // Compound Query Tests (RED phase - where clause filtering)
  // ==========================================================================

  describe('compound queries (where clause)', () => {
    const COLLECTION_PATH = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}`

    beforeEach(async () => {
      // Set up test data for compound query tests
      await adapter.set(buildPath(COLLECTION, 'user1'), {
        name: { stringValue: 'Alice' },
        age: { integerValue: '25' },
        city: { stringValue: 'New York' },
        active: { booleanValue: true },
        score: { doubleValue: 85.5 },
      })
      await adapter.set(buildPath(COLLECTION, 'user2'), {
        name: { stringValue: 'Bob' },
        age: { integerValue: '30' },
        city: { stringValue: 'Los Angeles' },
        active: { booleanValue: true },
        score: { doubleValue: 92.0 },
      })
      await adapter.set(buildPath(COLLECTION, 'user3'), {
        name: { stringValue: 'Charlie' },
        age: { integerValue: '35' },
        city: { stringValue: 'New York' },
        active: { booleanValue: false },
        score: { doubleValue: 78.3 },
      })
      await adapter.set(buildPath(COLLECTION, 'user4'), {
        name: { stringValue: 'Diana' },
        age: { integerValue: '28' },
        city: { stringValue: 'Chicago' },
        active: { booleanValue: true },
        score: { doubleValue: 88.7 },
      })
      await adapter.set(buildPath(COLLECTION, 'user5'), {
        name: { stringValue: 'Eve' },
        age: { integerValue: '22' },
        city: { stringValue: 'New York' },
        active: { booleanValue: false },
        score: { doubleValue: 95.2 },
      })
    })

    // --------------------------------------------------------------------------
    // Equality Filter Tests
    // --------------------------------------------------------------------------

    describe('equality filter (==)', () => {
      it('should filter documents by string equality', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'New York' } }],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          expect(doc.fields?.city?.stringValue).toBe('New York')
        }
      })

      it('should filter documents by integer equality', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '==', value: { integerValue: '30' } }],
        })

        expect(result.documents).toHaveLength(1)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Bob')
      })

      it('should filter documents by boolean equality', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'active', op: '==', value: { booleanValue: true } }],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          expect(doc.fields?.active?.booleanValue).toBe(true)
        }
      })

      it('should return empty result when no documents match', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'Boston' } }],
        })

        expect(result.documents).toHaveLength(0)
      })
    })

    // --------------------------------------------------------------------------
    // Inequality Filter Tests
    // --------------------------------------------------------------------------

    describe('inequality filters (>, <, >=, <=, !=)', () => {
      it('should filter documents with greater than (>)', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '>', value: { integerValue: '28' } }],
        })

        expect(result.documents).toHaveLength(2)
        for (const doc of result.documents) {
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeGreaterThan(28)
        }
      })

      it('should filter documents with less than (<)', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '<', value: { integerValue: '28' } }],
        })

        expect(result.documents).toHaveLength(2)
        for (const doc of result.documents) {
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeLessThan(28)
        }
      })

      it('should filter documents with greater than or equal (>=)', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '>=', value: { integerValue: '28' } }],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeGreaterThanOrEqual(28)
        }
      })

      it('should filter documents with less than or equal (<=)', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '<=', value: { integerValue: '28' } }],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeLessThanOrEqual(28)
        }
      })

      it('should filter documents with not equal (!=)', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '!=', value: { stringValue: 'New York' } }],
        })

        expect(result.documents).toHaveLength(2)
        for (const doc of result.documents) {
          expect(doc.fields?.city?.stringValue).not.toBe('New York')
        }
      })

      it('should filter documents with double value inequality', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'score', op: '>=', value: { doubleValue: 88.0 } }],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          const score = doc.fields?.score?.doubleValue || 0
          expect(score).toBeGreaterThanOrEqual(88.0)
        }
      })
    })

    // --------------------------------------------------------------------------
    // Multiple Conditions Tests
    // --------------------------------------------------------------------------

    describe('multiple conditions (AND)', () => {
      it('should filter with two equality conditions', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [
            { field: 'city', op: '==', value: { stringValue: 'New York' } },
            { field: 'active', op: '==', value: { booleanValue: true } },
          ],
        })

        expect(result.documents).toHaveLength(1)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Alice')
      })

      it('should filter with equality and inequality conditions', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [
            { field: 'city', op: '==', value: { stringValue: 'New York' } },
            { field: 'age', op: '>', value: { integerValue: '23' } },
          ],
        })

        expect(result.documents).toHaveLength(2)
        for (const doc of result.documents) {
          expect(doc.fields?.city?.stringValue).toBe('New York')
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeGreaterThan(23)
        }
      })

      it('should filter with multiple inequality conditions on same field', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [
            { field: 'age', op: '>=', value: { integerValue: '25' } },
            { field: 'age', op: '<=', value: { integerValue: '30' } },
          ],
        })

        expect(result.documents).toHaveLength(3)
        for (const doc of result.documents) {
          const age = parseInt(doc.fields?.age?.integerValue || '0', 10)
          expect(age).toBeGreaterThanOrEqual(25)
          expect(age).toBeLessThanOrEqual(30)
        }
      })

      it('should return empty when conditions are mutually exclusive', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [
            { field: 'city', op: '==', value: { stringValue: 'New York' } },
            { field: 'city', op: '==', value: { stringValue: 'Chicago' } },
          ],
        })

        expect(result.documents).toHaveLength(0)
      })
    })

    // --------------------------------------------------------------------------
    // OrderBy with Where Clause Tests
    // --------------------------------------------------------------------------

    describe('orderBy with where clause', () => {
      it('should filter and order by same field ascending', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '>=', value: { integerValue: '25' } }],
          orderBy: 'age',
          orderDirection: 'asc',
        })

        expect(result.documents).toHaveLength(4)
        expect(result.documents[0].fields?.age?.integerValue).toBe('25')
        expect(result.documents[1].fields?.age?.integerValue).toBe('28')
        expect(result.documents[2].fields?.age?.integerValue).toBe('30')
        expect(result.documents[3].fields?.age?.integerValue).toBe('35')
      })

      it('should filter and order by same field descending', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '>=', value: { integerValue: '25' } }],
          orderBy: 'age',
          orderDirection: 'desc',
        })

        expect(result.documents).toHaveLength(4)
        expect(result.documents[0].fields?.age?.integerValue).toBe('35')
        expect(result.documents[1].fields?.age?.integerValue).toBe('30')
        expect(result.documents[2].fields?.age?.integerValue).toBe('28')
        expect(result.documents[3].fields?.age?.integerValue).toBe('25')
      })

      it('should filter by one field and order by another', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'New York' } }],
          orderBy: 'age',
          orderDirection: 'asc',
        })

        expect(result.documents).toHaveLength(3)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Eve') // age 22
        expect(result.documents[1].fields?.name?.stringValue).toBe('Alice') // age 25
        expect(result.documents[2].fields?.name?.stringValue).toBe('Charlie') // age 35
      })

      it('should filter by equality and order by string field', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'active', op: '==', value: { booleanValue: true } }],
          orderBy: 'name',
          orderDirection: 'asc',
        })

        expect(result.documents).toHaveLength(3)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Alice')
        expect(result.documents[1].fields?.name?.stringValue).toBe('Bob')
        expect(result.documents[2].fields?.name?.stringValue).toBe('Diana')
      })
    })

    // --------------------------------------------------------------------------
    // Limit with Where Clause Tests
    // --------------------------------------------------------------------------

    describe('limit with where clause', () => {
      it('should filter and limit results', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'active', op: '==', value: { booleanValue: true } }],
          pageSize: 2,
        })

        expect(result.documents).toHaveLength(2)
        for (const doc of result.documents) {
          expect(doc.fields?.active?.booleanValue).toBe(true)
        }
      })

      it('should filter, order, and limit results', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'age', op: '>', value: { integerValue: '22' } }],
          orderBy: 'score',
          orderDirection: 'desc',
          pageSize: 2,
        })

        expect(result.documents).toHaveLength(2)
        // Highest scores among age > 22: Bob (92.0), Diana (88.7)
        expect(result.documents[0].fields?.score?.doubleValue).toBe(92.0)
        expect(result.documents[1].fields?.score?.doubleValue).toBe(88.7)
      })

      it('should return all matching documents if limit exceeds matches', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'Chicago' } }],
          pageSize: 10,
        })

        expect(result.documents).toHaveLength(1)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Diana')
      })
    })

    // --------------------------------------------------------------------------
    // StartAt/StartAfter with Where Clause Tests
    // --------------------------------------------------------------------------

    describe('startAt/startAfter with where clause', () => {
      it('should filter and start at a specific value', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'New York' } }],
          orderBy: 'age',
          orderDirection: 'asc',
          startAt: { age: { integerValue: '25' } },
        })

        expect(result.documents).toHaveLength(2)
        // Should include Alice (25) and Charlie (35), but not Eve (22)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Alice')
        expect(result.documents[1].fields?.name?.stringValue).toBe('Charlie')
      })

      it('should filter and start after a specific value', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'New York' } }],
          orderBy: 'age',
          orderDirection: 'asc',
          startAfter: { age: { integerValue: '25' } },
        })

        expect(result.documents).toHaveLength(1)
        // Should only include Charlie (35), excluding Alice (25) and Eve (22)
        expect(result.documents[0].fields?.name?.stringValue).toBe('Charlie')
      })

      it('should combine filter, order, startAt, and limit', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'active', op: '==', value: { booleanValue: true } }],
          orderBy: 'age',
          orderDirection: 'asc',
          startAt: { age: { integerValue: '25' } },
          pageSize: 2,
        })

        expect(result.documents).toHaveLength(2)
        // Active users with age >= 25: Alice (25), Diana (28), Bob (30)
        // First 2: Alice and Diana
        expect(result.documents[0].fields?.name?.stringValue).toBe('Alice')
        expect(result.documents[1].fields?.name?.stringValue).toBe('Diana')
      })

      it('should support startAfter with string ordering', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'active', op: '==', value: { booleanValue: true } }],
          orderBy: 'name',
          orderDirection: 'asc',
          startAfter: { name: { stringValue: 'Alice' } },
        })

        expect(result.documents).toHaveLength(2)
        // Active users after 'Alice': Bob, Diana
        expect(result.documents[0].fields?.name?.stringValue).toBe('Bob')
        expect(result.documents[1].fields?.name?.stringValue).toBe('Diana')
      })

      it('should return empty when startAt value exceeds all matches', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'city', op: '==', value: { stringValue: 'New York' } }],
          orderBy: 'age',
          orderDirection: 'asc',
          startAt: { age: { integerValue: '100' } },
        })

        expect(result.documents).toHaveLength(0)
      })
    })

    // --------------------------------------------------------------------------
    // Array Contains Filter Tests
    // --------------------------------------------------------------------------

    describe('array-contains filter', () => {
      beforeEach(async () => {
        await adapter.set(buildPath(COLLECTION, 'tagged1'), {
          name: { stringValue: 'Tagged Doc 1' },
          tags: {
            arrayValue: {
              values: [
                { stringValue: 'javascript' },
                { stringValue: 'typescript' },
              ],
            },
          },
        })
        await adapter.set(buildPath(COLLECTION, 'tagged2'), {
          name: { stringValue: 'Tagged Doc 2' },
          tags: {
            arrayValue: {
              values: [
                { stringValue: 'python' },
                { stringValue: 'javascript' },
              ],
            },
          },
        })
        await adapter.set(buildPath(COLLECTION, 'tagged3'), {
          name: { stringValue: 'Tagged Doc 3' },
          tags: {
            arrayValue: {
              values: [
                { stringValue: 'rust' },
                { stringValue: 'go' },
              ],
            },
          },
        })
      })

      it('should filter documents containing a value in array', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'tags', op: 'array-contains', value: { stringValue: 'javascript' } }],
        })

        expect(result.documents).toHaveLength(2)
        const names = result.documents.map((d) => d.fields?.name?.stringValue)
        expect(names).toContain('Tagged Doc 1')
        expect(names).toContain('Tagged Doc 2')
      })

      it('should return empty when no document contains the value', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'tags', op: 'array-contains', value: { stringValue: 'ruby' } }],
        })

        expect(result.documents).toHaveLength(0)
      })
    })

    // --------------------------------------------------------------------------
    // In Filter Tests
    // --------------------------------------------------------------------------

    describe('in filter', () => {
      it('should filter documents where field value is in array', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{
            field: 'city',
            op: 'in',
            value: {
              arrayValue: {
                values: [
                  { stringValue: 'New York' },
                  { stringValue: 'Chicago' },
                ],
              },
            },
          }],
        })

        expect(result.documents).toHaveLength(4)
        for (const doc of result.documents) {
          expect(['New York', 'Chicago']).toContain(doc.fields?.city?.stringValue)
        }
      })

      it('should filter documents with integer in array', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{
            field: 'age',
            op: 'in',
            value: {
              arrayValue: {
                values: [
                  { integerValue: '25' },
                  { integerValue: '30' },
                ],
              },
            },
          }],
        })

        expect(result.documents).toHaveLength(2)
        const names = result.documents.map((d) => d.fields?.name?.stringValue)
        expect(names).toContain('Alice')
        expect(names).toContain('Bob')
      })
    })

    // --------------------------------------------------------------------------
    // Not-In Filter Tests
    // --------------------------------------------------------------------------

    describe('not-in filter', () => {
      it('should filter documents where field value is not in array', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{
            field: 'city',
            op: 'not-in',
            value: {
              arrayValue: {
                values: [
                  { stringValue: 'New York' },
                  { stringValue: 'Chicago' },
                ],
              },
            },
          }],
        })

        expect(result.documents).toHaveLength(1)
        expect(result.documents[0].fields?.city?.stringValue).toBe('Los Angeles')
      })
    })

    // --------------------------------------------------------------------------
    // Nested Field Queries Tests
    // --------------------------------------------------------------------------

    describe('nested field queries', () => {
      beforeEach(async () => {
        await adapter.set(buildPath(COLLECTION, 'nested1'), {
          profile: {
            mapValue: {
              fields: {
                location: {
                  mapValue: {
                    fields: {
                      city: { stringValue: 'San Francisco' },
                      state: { stringValue: 'CA' },
                    },
                  },
                },
                verified: { booleanValue: true },
              },
            },
          },
        })
        await adapter.set(buildPath(COLLECTION, 'nested2'), {
          profile: {
            mapValue: {
              fields: {
                location: {
                  mapValue: {
                    fields: {
                      city: { stringValue: 'Los Angeles' },
                      state: { stringValue: 'CA' },
                    },
                  },
                },
                verified: { booleanValue: false },
              },
            },
          },
        })
        await adapter.set(buildPath(COLLECTION, 'nested3'), {
          profile: {
            mapValue: {
              fields: {
                location: {
                  mapValue: {
                    fields: {
                      city: { stringValue: 'Seattle' },
                      state: { stringValue: 'WA' },
                    },
                  },
                },
                verified: { booleanValue: true },
              },
            },
          },
        })
      })

      it('should filter by nested field equality', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [{ field: 'profile.location.state', op: '==', value: { stringValue: 'CA' } }],
        })

        expect(result.documents).toHaveLength(2)
      })

      it('should filter by multiple nested field conditions', async () => {
        const result = await adapter.list(COLLECTION_PATH, {
          where: [
            { field: 'profile.location.state', op: '==', value: { stringValue: 'CA' } },
            { field: 'profile.verified', op: '==', value: { booleanValue: true } },
          ],
        })

        expect(result.documents).toHaveLength(1)
        expect(result.documents[0].fields?.profile?.mapValue?.fields?.location?.mapValue?.fields?.city?.stringValue).toBe('San Francisco')
      })
    })
  })
})
