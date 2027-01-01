/**
 * SQLite Firestore Adapter
 *
 * Provides a SQLite-backed storage for Firestore documents.
 * For in-memory testing, uses ':memory:' as the database path.
 *
 * This implementation stores documents as JSON in SQLite for persistence
 * while maintaining Firestore semantics.
 */

import type { Value } from './values.js'
import {
  evaluateWhereClause,
  compareValues,
  extractPrimitiveValue,
  getNestedFieldValue,
  applyFieldMask,
  setNestedFieldValue,
  valuesEqual,
  arrayContains,
  valueInArray,
  type WhereClause,
} from './query-utils.js'
import {
  analyzeQuery,
  logQueryPlan,
  QueryCache,
  optimizeList,
  type QueryPlan,
  type ListOptions,
} from './query-optimizer.js'

// ============================================================================
// Types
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
 * Where clause for filtering documents
 * Re-exported from query-utils for backward compatibility
 */
export type SQLiteWhereClause = WhereClause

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
  /** Where clauses for filtering (combined with AND) */
  where?: SQLiteWhereClause[]
  /** Start at a specific cursor value (inclusive) */
  startAt?: Record<string, Value>
  /** Start after a specific cursor value (exclusive) */
  startAfter?: Record<string, Value>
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

// ============================================================================
// SQLite Firestore Adapter Implementation
// ============================================================================

/**
 * SQLite Firestore Adapter
 *
 * For the emulator, this uses an in-memory storage that mimics SQLite behavior.
 * In production environments, this could be backed by actual SQLite.
 */
export class SQLiteFirestoreAdapter {
  private documents = new Map<string, SQLiteDocument>()
  private readonly dbPath: string
  private initialized = false
  private queryCache: QueryCache<SQLiteDocument>

  constructor(dbPath: string) {
    this.dbPath = dbPath
    // Initialize query cache with 100 entries, 5 second TTL
    this.queryCache = new QueryCache<SQLiteDocument>(100, 5000)
  }

  /**
   * Initialize the adapter (create tables, etc.)
   */
  async initialize(): Promise<void> {
    // For in-memory storage, initialization is a no-op
    // In a real SQLite implementation, this would create tables
    this.initialized = true
  }

  /**
   * Close the database connection
   */
  async close(): Promise<void> {
    // Clear resources
    this.initialized = false
    this.queryCache.clear()
  }

  /**
   * Set (create or overwrite) a document
   */
  async set(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteSetOptions
  ): Promise<SQLiteDocument> {
    this.ensureInitialized()

    const existing = this.documents.get(path)
    const now = new Date().toISOString()

    let resultFields: Record<string, Value> | undefined

    if (Object.keys(fields).length === 0) {
      // Empty fields
      resultFields = undefined
    } else if (options?.merge && existing?.fields) {
      // Merge with existing fields
      resultFields = { ...existing.fields, ...fields }
    } else if (options?.updateMask && existing?.fields) {
      // Apply update mask
      resultFields = { ...existing.fields }
      for (const fieldPath of options.updateMask) {
        if (fields[fieldPath] !== undefined) {
          resultFields[fieldPath] = fields[fieldPath]
        }
      }
    } else {
      resultFields = fields
    }

    const doc: SQLiteDocument = {
      name: path,
      fields: resultFields,
      createTime: existing?.createTime || now,
      updateTime: now,
    }

    this.documents.set(path, doc)

    // Invalidate cache for the collection containing this document
    const collectionPath = path.substring(0, path.lastIndexOf('/'))
    this.queryCache.invalidateCollection(collectionPath)

    return doc
  }

  /**
   * Get a document by path
   */
  async get(path: string, options?: SQLiteGetOptions): Promise<SQLiteDocument | null> {
    this.ensureInitialized()

    const doc = this.documents.get(path)
    if (!doc) {
      return null
    }

    // Apply field mask if specified
    if (options?.fieldMask && doc.fields) {
      const filteredFields = applyFieldMask(doc.fields, options.fieldMask)
      return {
        ...doc,
        fields: Object.keys(filteredFields).length > 0 ? filteredFields : undefined,
      }
    }

    return { ...doc }
  }

  /**
   * Update specific fields of a document (document must exist)
   */
  async update(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteUpdateOptions
  ): Promise<SQLiteDocument> {
    this.ensureInitialized()

    const existing = this.documents.get(path)
    if (!existing) {
      throw new Error(`Document not found: ${path}`)
    }

    const now = new Date().toISOString()

    let resultFields = { ...(existing.fields || {}) }

    if (options?.updateMask) {
      // Only update fields in the mask
      for (const fieldPath of options.updateMask) {
        const value = getNestedFieldValue(fields, fieldPath)
        if (value !== undefined) {
          setNestedFieldValue(resultFields, fieldPath, value)
        }
      }
    } else {
      // Merge all provided fields
      resultFields = this.deepMerge(resultFields, fields)
    }

    const doc: SQLiteDocument = {
      name: path,
      fields: resultFields,
      createTime: existing.createTime,
      updateTime: now,
    }

    this.documents.set(path, doc)

    // Invalidate cache for the collection containing this document
    const collectionPath = path.substring(0, path.lastIndexOf('/'))
    this.queryCache.invalidateCollection(collectionPath)

    return doc
  }

  /**
   * List all documents in a collection
   *
   * @param collectionPath - Full collection path (e.g., 'projects/p/databases/d/documents/users')
   * @param options - Optional list options for pagination and filtering
   * @returns List result with documents and optional next page token
   */
  async list(
    collectionPath: string,
    options?: SQLiteListOptions
  ): Promise<SQLiteListResult> {
    this.ensureInitialized()

    // Normalize collection path (ensure it doesn't end with /)
    const normalizedPath = collectionPath.endsWith('/')
      ? collectionPath.slice(0, -1)
      : collectionPath

    // Analyze query and log plan for debugging
    const queryPlan = analyzeQuery(options || {})
    logQueryPlan(queryPlan, normalizedPath)

    // Check cache for base query results (without pagination params)
    const cacheKey = this.queryCache.generateKey(normalizedPath, options)
    let matchingDocs = this.queryCache.get(cacheKey)

    if (!matchingDocs) {
      // Find all documents that belong to this collection (direct children only)
      matchingDocs = []

      for (const [docPath, doc] of this.documents) {
        // Check if this document is a direct child of the collection
        // A direct child has the format: collectionPath/documentId (no additional slashes after)
        if (docPath.startsWith(normalizedPath + '/')) {
          const remainder = docPath.slice(normalizedPath.length + 1)
          // Direct child should not contain additional path separators
          if (!remainder.includes('/')) {
            matchingDocs.push({ ...doc })
          }
        }
      }

      // Use the query optimizer for filtering and sorting
      matchingDocs = optimizeList(matchingDocs, options || {})

      // Cache the filtered and sorted results
      this.queryCache.set(cacheKey, matchingDocs)
    }

    // Apply pagination (not cached since it depends on pageToken/cursors)
    let startIndex = 0
    const orderBy = options?.orderBy
    const orderDirection = options?.orderDirection || 'asc'

    if (options?.startAt || options?.startAfter) {
      const cursor = options.startAt || options.startAfter
      const isInclusive = !!options.startAt

      if (orderBy && cursor) {
        const cursorValue = cursor[orderBy]
        startIndex = matchingDocs.findIndex((doc) => {
          const docValue = getNestedFieldValue(doc.fields || {}, orderBy)
          const comparison = compareValues(docValue, cursorValue)

          if (orderDirection === 'desc') {
            // For descending order, we want values <= cursorValue (startAt) or < cursorValue (startAfter)
            return isInclusive ? comparison <= 0 : comparison < 0
          } else {
            // For ascending order, we want values >= cursorValue (startAt) or > cursorValue (startAfter)
            return isInclusive ? comparison >= 0 : comparison > 0
          }
        })
        if (startIndex === -1) {
          startIndex = matchingDocs.length // No documents match the cursor
        }
      }
    } else if (options?.pageToken) {
      // Apply pagination with page token (only if no cursor is specified)
      const tokenIndex = matchingDocs.findIndex((doc) => doc.name === options.pageToken)
      if (tokenIndex !== -1) {
        startIndex = tokenIndex + 1
      }
    }

    const pageSize = options?.pageSize || matchingDocs.length
    const endIndex = startIndex + pageSize
    const pagedDocs = matchingDocs.slice(startIndex, endIndex)

    // Apply field mask if specified
    const resultDocs = pagedDocs.map((doc) => {
      if (options?.fieldMask && doc.fields) {
        const filteredFields = applyFieldMask(doc.fields, options.fieldMask)
        return {
          ...doc,
          fields: Object.keys(filteredFields).length > 0 ? filteredFields : undefined,
        }
      }
      return doc
    })

    // Determine next page token
    const nextPageToken = endIndex < matchingDocs.length
      ? matchingDocs[endIndex - 1].name
      : undefined

    return {
      documents: resultDocs,
      nextPageToken,
    }
  }

  /**
   * Delete a document
   */
  async delete(path: string): Promise<boolean> {
    this.ensureInitialized()

    if (!this.documents.has(path)) {
      return false
    }

    this.documents.delete(path)

    // Invalidate cache for the collection containing this document
    const collectionPath = path.substring(0, path.lastIndexOf('/'))
    this.queryCache.invalidateCollection(collectionPath)

    return true
  }

  /**
   * Check if a document exists
   */
  async exists(path: string): Promise<boolean> {
    this.ensureInitialized()
    return this.documents.has(path)
  }

  /**
   * Clear all documents (for testing)
   */
  async clear(): Promise<void> {
    this.documents.clear()
    this.queryCache.clear()
  }

  /**
   * Create a new write batch for atomic operations
   *
   * @returns A new WriteBatch instance
   */
  batch(): SQLiteWriteBatch {
    this.ensureInitialized()
    return new SQLiteWriteBatch(this)
  }

  /**
   * Restore a document to a previous state (internal use for rollback)
   *
   * @param path - Document path
   * @param doc - Document to restore
   */
  async restoreDocument(path: string, doc: SQLiteDocument): Promise<void> {
    this.ensureInitialized()
    this.documents.set(path, { ...doc })
  }

  /**
   * Run a transaction with the given callback
   *
   * Transactions provide atomic read-modify-write operations.
   * All writes in a transaction are applied atomically on commit.
   * If the callback throws an error, all writes are rolled back.
   *
   * @param callback - Function that performs transaction operations
   * @param options - Optional transaction options
   * @returns The value returned by the callback
   */
  async runTransaction<T>(
    callback: (transaction: SQLiteTransaction) => Promise<T>,
    options?: { maxAttempts?: number }
  ): Promise<T> {
    this.ensureInitialized()

    const maxAttempts = options?.maxAttempts || 5
    let lastError: Error | null = null

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const transaction = new SQLiteTransaction(this)

      try {
        const result = await callback(transaction)
        await transaction.commit()
        return result
      } catch (error) {
        lastError = error as Error

        // Check if this is a retriable error (contention/ABORTED)
        if ((error as any).code === 'ABORTED') {
          // Retry on contention
          continue
        }

        // Non-retriable error, throw immediately
        throw error
      }
    }

    // Exceeded max attempts
    throw lastError || new Error('Transaction failed after maximum retry attempts')
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('Adapter not initialized. Call initialize() first.')
    }
  }

  /**
   * Deep merge two field objects
   */
  private deepMerge(
    target: Record<string, Value>,
    source: Record<string, Value>
  ): Record<string, Value> {
    const result = { ...target }

    for (const [key, value] of Object.entries(source)) {
      if (
        value?.mapValue?.fields &&
        result[key]?.mapValue?.fields
      ) {
        // Recursively merge nested maps
        result[key] = {
          mapValue: {
            fields: this.deepMerge(
              result[key].mapValue!.fields!,
              value.mapValue.fields
            ),
          },
        }
      } else {
        result[key] = value
      }
    }

    return result
  }
}

/**
 * Create a new SQLite Firestore adapter instance
 */
export function createSQLiteFirestoreAdapter(dbPath: string): SQLiteFirestoreAdapter {
  return new SQLiteFirestoreAdapter(dbPath)
}

// ============================================================================
// Transaction Types and Implementation
// ============================================================================

/**
 * A queued write operation for transaction execution
 */
type TransactionOperation =
  | { type: 'set'; path: string; fields: Record<string, Value>; options?: SQLiteSetOptions }
  | { type: 'update'; path: string; fields: Record<string, Value>; options?: SQLiteUpdateOptions }
  | { type: 'delete'; path: string }

/**
 * SQLite Transaction
 *
 * Provides read-modify-write operations within a transaction context.
 * Writes are buffered and only applied on commit.
 * Reads within the transaction see pending writes.
 */
export class SQLiteTransaction {
  private operations: TransactionOperation[] = []
  private readSnapshots = new Map<string, SQLiteDocument | null>()
  private pendingWrites = new Map<string, { doc: SQLiteDocument | null; deleted: boolean }>()
  private committed = false

  constructor(private adapter: SQLiteFirestoreAdapter) {}

  /**
   * Get a document within the transaction
   *
   * Returns pending writes if the document has been modified in this transaction,
   * otherwise reads from the database.
   *
   * @param path - Full document path
   * @returns The document if found, or null if not found
   */
  async get(path: string): Promise<SQLiteDocument | null> {
    this.ensureNotCommitted()

    // Check if there's a pending write for this path
    const pendingWrite = this.pendingWrites.get(path)
    if (pendingWrite !== undefined) {
      if (pendingWrite.deleted) {
        return null
      }
      return pendingWrite.doc ? { ...pendingWrite.doc } : null
    }

    // Read from database and cache the snapshot
    if (!this.readSnapshots.has(path)) {
      const doc = await this.adapter.get(path)
      this.readSnapshots.set(path, doc)
    }

    const snapshot = this.readSnapshots.get(path)
    return snapshot ? { ...snapshot } : null
  }

  /**
   * Queue a set operation within the transaction
   *
   * @param path - Full document path
   * @param fields - Document fields to set
   * @param options - Optional set options
   */
  async set(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteSetOptions
  ): Promise<void> {
    this.ensureNotCommitted()

    // Queue the operation
    this.operations.push({ type: 'set', path, fields, options })

    // Update pending writes for transaction-local reads
    const now = new Date().toISOString()
    const existing = this.pendingWrites.get(path)?.doc || await this.getExistingDoc(path)

    let resultFields: Record<string, Value> | undefined

    if (Object.keys(fields).length === 0) {
      resultFields = undefined
    } else if (options?.merge && existing?.fields) {
      resultFields = { ...existing.fields, ...fields }
    } else {
      resultFields = fields
    }

    const doc: SQLiteDocument = {
      name: path,
      fields: resultFields,
      createTime: existing?.createTime || now,
      updateTime: now,
    }

    this.pendingWrites.set(path, { doc, deleted: false })
  }

  /**
   * Queue an update operation within the transaction
   *
   * @param path - Full document path
   * @param fields - Fields to update
   * @param options - Optional update options
   */
  async update(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteUpdateOptions
  ): Promise<void> {
    this.ensureNotCommitted()

    // Check if document exists (from pending writes or database)
    const existing = this.pendingWrites.get(path)?.doc || await this.getExistingDoc(path)

    if (!existing) {
      throw new Error(`Document not found: ${path}`)
    }

    // Queue the operation
    this.operations.push({ type: 'update', path, fields, options })

    // Update pending writes for transaction-local reads
    const now = new Date().toISOString()

    let resultFields = { ...(existing.fields || {}) }

    if (options?.updateMask) {
      // Only update fields in the mask (simplified - full implementation would handle dot notation)
      for (const fieldPath of options.updateMask) {
        if (fields[fieldPath] !== undefined) {
          resultFields[fieldPath] = fields[fieldPath]
        }
      }
    } else {
      // Merge all provided fields
      resultFields = { ...resultFields, ...fields }
    }

    const doc: SQLiteDocument = {
      name: path,
      fields: resultFields,
      createTime: existing.createTime,
      updateTime: now,
    }

    this.pendingWrites.set(path, { doc, deleted: false })
  }

  /**
   * Queue a delete operation within the transaction
   *
   * @param path - Full document path
   */
  async delete(path: string): Promise<void> {
    this.ensureNotCommitted()

    // Queue the operation
    this.operations.push({ type: 'delete', path })

    // Mark as deleted in pending writes
    this.pendingWrites.set(path, { doc: null, deleted: true })
  }

  /**
   * Commit all queued operations atomically
   *
   * This method is called internally by runTransaction after the callback completes.
   */
  async commit(): Promise<void> {
    if (this.committed) {
      return
    }

    if (this.operations.length === 0) {
      this.committed = true
      return
    }

    // Take snapshots of documents that will be modified for rollback
    const snapshots = new Map<string, SQLiteDocument | null>()
    for (const op of this.operations) {
      if (!snapshots.has(op.path)) {
        const doc = await this.adapter.get(op.path)
        snapshots.set(op.path, doc)
      }
    }

    try {
      // Execute all operations
      for (const op of this.operations) {
        switch (op.type) {
          case 'set':
            await this.adapter.set(op.path, op.fields, op.options)
            break
          case 'update':
            await this.adapter.update(op.path, op.fields, op.options)
            break
          case 'delete':
            await this.adapter.delete(op.path)
            break
        }
      }

      this.committed = true
    } catch (error) {
      // Rollback: restore all documents to their previous state
      for (const [path, snapshot] of snapshots.entries()) {
        if (snapshot === null) {
          // Document didn't exist before - delete it
          await this.adapter.delete(path)
        } else {
          // Restore the original document
          await this.adapter.restoreDocument(path, snapshot)
        }
      }

      throw error
    }
  }

  /**
   * Get existing document from read snapshots or database
   */
  private async getExistingDoc(path: string): Promise<SQLiteDocument | null> {
    if (this.readSnapshots.has(path)) {
      return this.readSnapshots.get(path) || null
    }

    const doc = await this.adapter.get(path)
    this.readSnapshots.set(path, doc)
    return doc
  }

  private ensureNotCommitted(): void {
    if (this.committed) {
      throw new Error('Transaction has already been committed')
    }
  }
}

// ============================================================================
// WriteBatch Types and Implementation
// ============================================================================

/**
 * A queued write operation for batch execution
 */
type BatchOperation =
  | { type: 'set'; path: string; fields: Record<string, Value>; options?: SQLiteSetOptions }
  | { type: 'update'; path: string; fields: Record<string, Value>; options?: SQLiteUpdateOptions }
  | { type: 'delete'; path: string }

/**
 * Result of a single write operation in a batch
 */
export interface SQLiteBatchWriteResult {
  /** Document path that was written */
  path: string
  /** Timestamp when the write was applied */
  updateTime: string
}

/**
 * Result of committing a batch
 */
export interface SQLiteBatchCommitResult {
  /** Results for each write operation */
  results: SQLiteBatchWriteResult[]
  /** Timestamp when the batch was committed */
  commitTime: string
}

/**
 * WriteBatch for SQLite Firestore Adapter
 *
 * Queues write operations (set, update, delete) and executes them atomically on commit.
 * All operations succeed or fail together.
 */
export class SQLiteWriteBatch {
  private operations: BatchOperation[] = []
  private committed = false

  constructor(private adapter: SQLiteFirestoreAdapter) {}

  /**
   * Queue a set operation (create or overwrite a document)
   *
   * @param path - Full document path
   * @param fields - Document fields to set
   * @param options - Optional set options
   * @returns This WriteBatch for chaining
   */
  set(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteSetOptions
  ): SQLiteWriteBatch {
    this.ensureNotCommitted()
    this.operations.push({ type: 'set', path, fields, options })
    return this
  }

  /**
   * Queue an update operation (document must exist)
   *
   * @param path - Full document path
   * @param fields - Fields to update
   * @param options - Optional update options
   * @returns This WriteBatch for chaining
   */
  update(
    path: string,
    fields: Record<string, Value>,
    options?: SQLiteUpdateOptions
  ): SQLiteWriteBatch {
    this.ensureNotCommitted()
    this.operations.push({ type: 'update', path, fields, options })
    return this
  }

  /**
   * Queue a delete operation
   *
   * @param path - Full document path
   * @returns This WriteBatch for chaining
   */
  delete(path: string): SQLiteWriteBatch {
    this.ensureNotCommitted()
    this.operations.push({ type: 'delete', path })
    return this
  }

  /**
   * Get the number of operations in the batch
   */
  get operationCount(): number {
    return this.operations.length
  }

  /**
   * Check if the batch has been committed
   */
  get isCommitted(): boolean {
    return this.committed
  }

  /**
   * Commit all queued operations atomically
   *
   * All operations succeed or fail together. If any operation fails,
   * the entire batch is rolled back and no changes are persisted.
   *
   * @returns Object containing results for each write and the commit timestamp
   * @throws Error if batch has already been committed or if any operation fails
   */
  async commit(): Promise<SQLiteBatchCommitResult> {
    this.ensureNotCommitted()

    if (this.operations.length === 0) {
      this.committed = true
      return { results: [], commitTime: new Date().toISOString() }
    }

    // Validate all operations first (pre-commit validation)
    // For update operations, the document must exist
    for (const op of this.operations) {
      if (op.type === 'update') {
        const exists = await this.adapter.exists(op.path)
        if (!exists) {
          throw new Error(`Document not found: ${op.path}`)
        }
      }
    }

    // Take a snapshot of documents that will be modified for rollback
    const snapshots = new Map<string, SQLiteDocument | null>()
    for (const op of this.operations) {
      if (!snapshots.has(op.path)) {
        const doc = await this.adapter.get(op.path)
        snapshots.set(op.path, doc)
      }
    }

    const commitTime = new Date().toISOString()
    const results: SQLiteBatchWriteResult[] = []

    try {
      // Execute all operations
      for (const op of this.operations) {
        switch (op.type) {
          case 'set': {
            const doc = await this.adapter.set(op.path, op.fields, op.options)
            results.push({ path: op.path, updateTime: doc.updateTime! })
            break
          }
          case 'update': {
            const doc = await this.adapter.update(op.path, op.fields, op.options)
            results.push({ path: op.path, updateTime: doc.updateTime! })
            break
          }
          case 'delete': {
            await this.adapter.delete(op.path)
            results.push({ path: op.path, updateTime: commitTime })
            break
          }
        }
      }

      this.committed = true
      return { results, commitTime }
    } catch (error) {
      // Rollback: restore all documents to their previous state
      for (const [path, snapshot] of snapshots.entries()) {
        if (snapshot === null) {
          // Document didn't exist before - delete it
          await this.adapter.delete(path)
        } else {
          // Restore the original document
          await this.adapter.restoreDocument(path, snapshot)
        }
      }

      throw error
    }
  }

  private ensureNotCommitted(): void {
    if (this.committed) {
      throw new Error('Batch has already been committed')
    }
  }
}
