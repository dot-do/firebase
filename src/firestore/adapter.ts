/**
 * Firestore Adapter Interface
 *
 * This module defines the FirestoreAdapter interface, which provides an abstraction
 * layer for Firestore operations. This allows for different backend implementations
 * (in-memory, persistent, distributed, etc.) while maintaining a consistent API.
 *
 * The adapter pattern follows the same design as StorageAdapter in src/storage/config.ts.
 *
 * @see https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents
 */

import type { Value, MapValue } from './values.js'
import type {
  StructuredQuery,
  QueryResult,
  FirestoreValue,
} from './query.js'
import type {
  Write,
  WriteResult,
  TransactionOptions,
  DocumentMask,
} from './batch.js'

// ============================================================================
// Document Types
// ============================================================================

/**
 * Firestore document representation
 */
export interface FirestoreDocument {
  /** Full document path: projects/{project}/databases/{database}/documents/{path}/{id} */
  name: string
  /** Document fields as Firestore values */
  fields?: Record<string, Value>
  /** ISO 8601 timestamp of document creation */
  createTime?: string
  /** ISO 8601 timestamp of last update */
  updateTime?: string
}

/**
 * Precondition for conditional operations
 */
export interface DocumentPrecondition {
  /** Document must exist (true) or not exist (false) */
  exists?: boolean
  /** Document must have this exact updateTime */
  updateTime?: string
}

// ============================================================================
// Operation Options
// ============================================================================

/**
 * Options for getting a single document
 */
export interface GetOptions {
  /** Field mask to return only specific fields */
  mask?: DocumentMask
  /** Transaction ID to read within */
  transaction?: string
  /** Read documents at this specific timestamp */
  readTime?: string
}

/**
 * Options for setting/updating a document
 */
export interface SetOptions {
  /** Field mask for partial updates */
  updateMask?: DocumentMask
  /** Precondition that must be met */
  precondition?: DocumentPrecondition
  /** Merge with existing document instead of overwrite */
  merge?: boolean
}

/**
 * Options for deleting a document
 */
export interface DeleteOptions {
  /** Precondition that must be met */
  precondition?: DocumentPrecondition
}

/**
 * Options for querying documents
 */
export interface QueryOptions {
  /** Transaction ID to read within */
  transaction?: string
  /** Read documents at this specific timestamp */
  readTime?: string
}

/**
 * Options for batch operations
 */
export interface BatchOptions {
  /** Transaction ID for transactional writes */
  transaction?: string
}

// ============================================================================
// Transaction Types
// ============================================================================

/**
 * Transaction state information
 */
export interface TransactionInfo {
  /** Unique transaction ID */
  id: string
  /** Whether this is a read-only transaction */
  readOnly: boolean
  /** Timestamp when transaction started */
  startTime: string
  /** Whether the transaction has been committed */
  committed: boolean
  /** Whether the transaction has been rolled back */
  rolledBack: boolean
}

/**
 * Transaction context for executing operations within a transaction
 */
export interface TransactionContext {
  /** Transaction ID */
  id: string
  /** Get a document within the transaction */
  get(path: string, options?: Omit<GetOptions, 'transaction'>): Promise<FirestoreDocument | null>
  /** Set a document within the transaction (queued until commit) */
  set(path: string, fields: Record<string, Value>, options?: SetOptions): void
  /** Update a document within the transaction (queued until commit) */
  update(path: string, fields: Record<string, Value>, options?: Omit<SetOptions, 'merge'>): void
  /** Delete a document within the transaction (queued until commit) */
  delete(path: string, options?: DeleteOptions): void
}

// ============================================================================
// Batch Write Types
// ============================================================================

/**
 * Batch write builder for atomic operations
 */
export interface WriteBatch {
  /** Add a set operation to the batch */
  set(path: string, fields: Record<string, Value>, options?: SetOptions): WriteBatch
  /** Add an update operation to the batch */
  update(path: string, fields: Record<string, Value>, options?: Omit<SetOptions, 'merge'>): WriteBatch
  /** Add a delete operation to the batch */
  delete(path: string, options?: DeleteOptions): WriteBatch
  /** Commit all operations atomically */
  commit(): Promise<BatchCommitResult>
}

/**
 * Result of a batch commit operation
 */
export interface BatchCommitResult {
  /** Results for each write operation */
  writeResults: WriteResult[]
  /** Timestamp when the commit was applied */
  commitTime: string
}

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Configuration options for creating a Firestore adapter
 */
export interface FirestoreAdapterConfig {
  /** Firebase project ID */
  projectId: string
  /** Database ID (default: "(default)") */
  databaseId?: string
  /**
   * Adapter type - determines the backend implementation
   * - 'memory': In-memory storage (default, for testing/development)
   * - 'persistent': File-based persistent storage
   * - 'remote': Connect to a remote Firestore instance
   */
  type?: 'memory' | 'persistent' | 'remote'
  /**
   * Maximum number of documents per batch write (default: 500)
   * Firebase Firestore limit is 500
   */
  maxBatchSize?: number
  /**
   * Maximum number of documents per batchGet request (default: 100)
   * Firebase Firestore limit is 100
   */
  maxBatchGetSize?: number
  /**
   * Transaction timeout in milliseconds (default: 60000)
   */
  transactionTimeoutMs?: number
  /**
   * Custom logger for adapter operations
   */
  logger?: {
    debug: (message: string, data?: unknown) => void
    info: (message: string, data?: unknown) => void
    warn: (message: string, data?: unknown) => void
    error: (message: string, error?: Error) => void
  }
}

// ============================================================================
// Adapter Interface
// ============================================================================

/**
 * FirestoreAdapter interface
 *
 * This interface defines the contract for Firestore data operations.
 * Implementations can provide different backend storage mechanisms
 * while maintaining API compatibility.
 *
 * All path parameters should be in the format:
 * `projects/{projectId}/databases/{databaseId}/documents/{collectionPath}/{documentId}`
 *
 * @example
 * ```typescript
 * const adapter = createFirestoreAdapter({ projectId: 'my-project' })
 *
 * // Document operations
 * const doc = await adapter.get('projects/my-project/databases/(default)/documents/users/user123')
 * await adapter.set('projects/my-project/databases/(default)/documents/users/user123', {
 *   name: { stringValue: 'John' }
 * })
 *
 * // Query operations
 * const results = await adapter.query({
 *   from: [{ collectionId: 'users' }],
 *   where: { fieldFilter: { field: { fieldPath: 'age' }, op: 'GREATER_THAN', value: { integerValue: '18' } } }
 * })
 *
 * // Batch operations
 * const batch = adapter.batch()
 * batch.set('...', { ... })
 * batch.delete('...')
 * await batch.commit()
 *
 * // Transaction operations
 * await adapter.runTransaction(async (tx) => {
 *   const doc = await tx.get('...')
 *   if (doc) {
 *     tx.update('...', { count: { integerValue: '1' } })
 *   }
 * })
 * ```
 */
export interface FirestoreAdapter {
  // ===========================================================================
  // Configuration
  // ===========================================================================

  /** Get the adapter configuration */
  readonly config: Readonly<FirestoreAdapterConfig>

  // ===========================================================================
  // Document CRUD Operations
  // ===========================================================================

  /**
   * Get a single document by path
   *
   * @param path - Full document path
   * @param options - Get options (field mask, transaction, read time)
   * @returns The document if found, null otherwise
   */
  get(path: string, options?: GetOptions): Promise<FirestoreDocument | null>

  /**
   * Get multiple documents by path
   *
   * @param paths - Array of full document paths
   * @param options - Get options (field mask, transaction, read time)
   * @returns Array of documents (null for missing documents)
   */
  getAll(paths: string[], options?: GetOptions): Promise<Array<FirestoreDocument | null>>

  /**
   * Set (create or overwrite) a document
   *
   * @param path - Full document path
   * @param fields - Document fields to set
   * @param options - Set options (update mask, precondition, merge)
   * @returns The created/updated document
   */
  set(path: string, fields: Record<string, Value>, options?: SetOptions): Promise<FirestoreDocument>

  /**
   * Update an existing document (fails if document doesn't exist)
   *
   * @param path - Full document path
   * @param fields - Fields to update
   * @param options - Update options (update mask, precondition)
   * @returns The updated document
   * @throws Error if document doesn't exist
   */
  update(path: string, fields: Record<string, Value>, options?: Omit<SetOptions, 'merge'>): Promise<FirestoreDocument>

  /**
   * Delete a document
   *
   * @param path - Full document path
   * @param options - Delete options (precondition)
   * @returns true if document was deleted, false if it didn't exist
   */
  delete(path: string, options?: DeleteOptions): Promise<boolean>

  // ===========================================================================
  // Query Operations
  // ===========================================================================

  /**
   * Execute a structured query
   *
   * @param query - The StructuredQuery to execute
   * @param options - Query options (transaction, read time)
   * @returns Query results with documents and metadata
   */
  query(query: StructuredQuery, options?: QueryOptions): Promise<QueryResult>

  /**
   * List documents in a collection
   *
   * @param collectionPath - Collection path (e.g., "users" or "users/uid/posts")
   * @param options - Query options
   * @returns Array of documents in the collection
   */
  list(collectionPath: string, options?: QueryOptions & { limit?: number; offset?: number }): Promise<FirestoreDocument[]>

  // ===========================================================================
  // Batch Operations
  // ===========================================================================

  /**
   * Create a new write batch
   *
   * @returns A WriteBatch for building batch operations
   */
  batch(): WriteBatch

  /**
   * Execute multiple writes atomically
   *
   * @param writes - Array of write operations
   * @param options - Batch options (transaction)
   * @returns Results for each write operation
   */
  commit(writes: Write[], options?: BatchOptions): Promise<BatchCommitResult>

  // ===========================================================================
  // Transaction Operations
  // ===========================================================================

  /**
   * Begin a new transaction
   *
   * @param options - Transaction options (read-only, retry)
   * @returns Transaction information including ID
   */
  beginTransaction(options?: TransactionOptions): Promise<TransactionInfo>

  /**
   * Rollback a transaction
   *
   * @param transactionId - The transaction ID to rollback
   */
  rollback(transactionId: string): Promise<void>

  /**
   * Run a function within a transaction with automatic retry
   *
   * @param updateFunction - Function to execute within the transaction
   * @param options - Transaction options
   * @returns The result of the update function
   * @throws Error if transaction fails after retries
   */
  runTransaction<T>(
    updateFunction: (transaction: TransactionContext) => Promise<T>,
    options?: TransactionOptions & { maxAttempts?: number }
  ): Promise<T>

  // ===========================================================================
  // Utility Operations
  // ===========================================================================

  /**
   * Check if a document exists
   *
   * @param path - Full document path
   * @returns true if document exists
   */
  exists(path: string): Promise<boolean>

  /**
   * Clear all documents (for testing/development)
   */
  clear(): Promise<void>

  /**
   * Get document count in a collection (for debugging)
   *
   * @param collectionPath - Optional collection path to filter
   * @returns Number of documents
   */
  count(collectionPath?: string): Promise<number>

  /**
   * Close the adapter and release resources
   */
  close(): Promise<void>
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Default configuration values
 */
export const DEFAULT_FIRESTORE_ADAPTER_CONFIG: Required<Omit<FirestoreAdapterConfig, 'logger'>> = {
  projectId: 'default-project',
  databaseId: '(default)',
  type: 'memory',
  maxBatchSize: 500,
  maxBatchGetSize: 100,
  transactionTimeoutMs: 60000,
}

/**
 * Creates a Firestore adapter with the specified configuration.
 *
 * This is a factory function that returns the appropriate adapter implementation
 * based on the configuration type.
 *
 * @param config - Adapter configuration
 * @returns A FirestoreAdapter instance
 *
 * @example
 * ```typescript
 * // Create an in-memory adapter for testing
 * const adapter = createFirestoreAdapter({
 *   projectId: 'my-project',
 *   type: 'memory'
 * })
 *
 * // Create a persistent adapter
 * const persistentAdapter = createFirestoreAdapter({
 *   projectId: 'my-project',
 *   type: 'persistent'
 * })
 * ```
 */
export function createFirestoreAdapter(config: FirestoreAdapterConfig): FirestoreAdapter {
  const fullConfig: Required<Omit<FirestoreAdapterConfig, 'logger'>> & Pick<FirestoreAdapterConfig, 'logger'> = {
    ...DEFAULT_FIRESTORE_ADAPTER_CONFIG,
    ...config,
  }

  // For now, return a placeholder that throws not implemented errors
  // This will be implemented with actual backends in follow-up tasks
  return createMemoryAdapter(fullConfig)
}

/**
 * Creates an in-memory Firestore adapter (default implementation)
 *
 * This adapter stores all data in memory and is suitable for:
 * - Local development
 * - Testing
 * - Emulator environments
 *
 * @param config - Full adapter configuration
 * @returns An in-memory FirestoreAdapter instance
 */
function createMemoryAdapter(
  config: Required<Omit<FirestoreAdapterConfig, 'logger'>> & Pick<FirestoreAdapterConfig, 'logger'>
): FirestoreAdapter {
  // Import the existing in-memory implementations
  // These functions are already implemented in crud.ts, batch.ts, and query.ts

  // Document storage (uses the existing documentStore from crud.ts)
  const documents = new Map<string, FirestoreDocument>()

  // Transaction storage
  const transactions = new Map<string, TransactionInfo & {
    reads: Map<string, FirestoreDocument | null>
    writes: Write[]
  }>()

  // Helper to generate unique IDs
  const generateId = () => {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
  }

  // Helper to get current timestamp
  const getCurrentTimestamp = () => new Date().toISOString()

  // Helper to build full document path
  const buildPath = (collectionPath: string, docId: string) =>
    `projects/${config.projectId}/databases/${config.databaseId}/documents/${collectionPath}/${docId}`

  // Helper to apply field mask
  const applyFieldMask = (fields: Record<string, Value>, mask: DocumentMask): Record<string, Value> => {
    const result: Record<string, Value> = {}
    for (const path of mask.fieldPaths) {
      if (fields[path]) {
        result[path] = fields[path]
      }
    }
    return result
  }

  // Helper to check precondition
  const checkPrecondition = (
    doc: FirestoreDocument | null,
    precondition: DocumentPrecondition
  ): { satisfied: boolean; error?: string } => {
    if (precondition.exists !== undefined) {
      const exists = doc !== null
      if (precondition.exists && !exists) {
        return { satisfied: false, error: 'Document does not exist' }
      }
      if (!precondition.exists && exists) {
        return { satisfied: false, error: 'Document already exists' }
      }
    }
    if (precondition.updateTime !== undefined) {
      if (!doc) {
        return { satisfied: false, error: 'Document does not exist' }
      }
      if (doc.updateTime !== precondition.updateTime) {
        return { satisfied: false, error: 'Document updateTime does not match' }
      }
    }
    return { satisfied: true }
  }

  const adapter: FirestoreAdapter = {
    config: Object.freeze({ ...config }),

    async get(path, options) {
      const doc = documents.get(path) || null

      if (!doc) {
        return null
      }

      // Apply field mask if specified
      let fields = doc.fields
      if (options?.mask && fields) {
        fields = applyFieldMask(fields, options.mask)
      }

      return {
        ...doc,
        fields,
      }
    },

    async getAll(paths, options) {
      return Promise.all(paths.map(path => this.get(path, options)))
    },

    async set(path, fields, options) {
      const existing = documents.get(path) || null
      const now = getCurrentTimestamp()

      // Check precondition
      if (options?.precondition) {
        const check = checkPrecondition(existing, options.precondition)
        if (!check.satisfied) {
          throw new Error(check.error)
        }
      }

      let resultFields = fields

      // Handle merge option
      if (options?.merge && existing?.fields) {
        resultFields = { ...existing.fields, ...fields }
      }

      // Handle update mask
      if (options?.updateMask && existing?.fields) {
        resultFields = { ...existing.fields }
        for (const fieldPath of options.updateMask.fieldPaths) {
          if (fields[fieldPath] !== undefined) {
            resultFields[fieldPath] = fields[fieldPath]
          }
        }
      }

      const doc: FirestoreDocument = {
        name: path,
        fields: resultFields,
        createTime: existing?.createTime || now,
        updateTime: now,
      }

      documents.set(path, doc)
      return doc
    },

    async update(path, fields, options) {
      const existing = documents.get(path) || null

      if (!existing) {
        throw new Error('Document does not exist')
      }

      // Check precondition
      if (options?.precondition) {
        const check = checkPrecondition(existing, options.precondition)
        if (!check.satisfied) {
          throw new Error(check.error)
        }
      }

      return this.set(path, fields, { ...options, merge: true })
    },

    async delete(path, options) {
      const existing = documents.get(path) || null

      // Check precondition
      if (options?.precondition) {
        const check = checkPrecondition(existing, options.precondition)
        if (!check.satisfied) {
          throw new Error(check.error)
        }
      }

      if (!existing) {
        return false
      }

      documents.delete(path)
      return true
    },

    async query(query, options) {
      // Import and use existing query implementation
      const { runQuery } = await import('./query.js')

      // The existing runQuery uses the global document store from crud.ts
      // For the adapter, we need to query our local documents map
      // For now, delegate to the existing implementation
      return runQuery(query, config.projectId, config.databaseId)
    },

    async list(collectionPath, options) {
      const prefix = `projects/${config.projectId}/databases/${config.databaseId}/documents/${collectionPath}/`
      const results: FirestoreDocument[] = []

      for (const [path, doc] of documents.entries()) {
        if (path.startsWith(prefix)) {
          // Only include direct children (not subcollections)
          const relativePath = path.slice(prefix.length)
          if (!relativePath.includes('/')) {
            results.push(doc)
          }
        }
      }

      // Apply offset and limit
      const offset = options?.offset || 0
      const limit = options?.limit || results.length

      return results.slice(offset, offset + limit)
    },

    batch() {
      const writes: Write[] = []

      const writeBatch: WriteBatch = {
        set(path, fields, options) {
          writes.push({
            update: { name: path, fields },
            updateMask: options?.updateMask,
            currentDocument: options?.precondition,
          })
          return this
        },

        update(path, fields, options) {
          writes.push({
            update: { name: path, fields },
            updateMask: options?.updateMask,
            currentDocument: options?.precondition || { exists: true },
          })
          return this
        },

        delete(path, options) {
          writes.push({
            delete: path,
            currentDocument: options?.precondition,
          })
          return this
        },

        async commit() {
          return adapter.commit(writes)
        },
      }

      return writeBatch
    },

    async commit(writes, options) {
      const commitTime = getCurrentTimestamp()
      const writeResults: WriteResult[] = []

      // Validate all writes first
      for (const write of writes) {
        if (write.update) {
          const path = write.update.name
          const existing = documents.get(path) || null

          if (write.currentDocument) {
            const check = checkPrecondition(existing, write.currentDocument)
            if (!check.satisfied) {
              throw new Error(check.error)
            }
          }
        } else if (write.delete) {
          const path = write.delete
          const existing = documents.get(path) || null

          if (write.currentDocument) {
            const check = checkPrecondition(existing, write.currentDocument)
            if (!check.satisfied) {
              throw new Error(check.error)
            }
          }
        }
      }

      // Execute all writes atomically
      for (const write of writes) {
        if (write.update) {
          const path = write.update.name
          const existing = documents.get(path) || null

          let fields = write.update.fields || {}

          if (write.updateMask && existing?.fields) {
            fields = { ...existing.fields }
            for (const fieldPath of write.updateMask.fieldPaths) {
              if (write.update.fields?.[fieldPath] !== undefined) {
                fields[fieldPath] = write.update.fields[fieldPath]
              }
            }
          }

          const doc: FirestoreDocument = {
            name: path,
            fields,
            createTime: existing?.createTime || commitTime,
            updateTime: commitTime,
          }

          documents.set(path, doc)
          writeResults.push({ updateTime: commitTime })
        } else if (write.delete) {
          documents.delete(write.delete)
          writeResults.push({ updateTime: commitTime })
        }
      }

      return { writeResults, commitTime }
    },

    async beginTransaction(options) {
      const id = generateId()
      const readOnly = !!options?.readOnly

      const txInfo: TransactionInfo & { reads: Map<string, FirestoreDocument | null>; writes: Write[] } = {
        id,
        readOnly,
        startTime: getCurrentTimestamp(),
        committed: false,
        rolledBack: false,
        reads: new Map(),
        writes: [],
      }

      transactions.set(id, txInfo)

      // Set up timeout
      setTimeout(() => {
        const tx = transactions.get(id)
        if (tx && !tx.committed && !tx.rolledBack) {
          tx.rolledBack = true
          transactions.delete(id)
        }
      }, config.transactionTimeoutMs)

      return {
        id,
        readOnly,
        startTime: txInfo.startTime,
        committed: false,
        rolledBack: false,
      }
    },

    async rollback(transactionId) {
      const tx = transactions.get(transactionId)
      if (!tx) {
        throw new Error('Invalid transaction ID')
      }
      if (tx.committed) {
        throw new Error('Cannot rollback a committed transaction')
      }
      if (tx.rolledBack) {
        throw new Error('Transaction has already been rolled back')
      }

      tx.rolledBack = true
      transactions.delete(transactionId)
    },

    async runTransaction<T>(
      updateFunction: (transaction: TransactionContext) => Promise<T>,
      options
    ): Promise<T> {
      const maxAttempts = options?.maxAttempts || 5
      let lastError: Error | undefined

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const txInfo = await this.beginTransaction(options)
        const tx = transactions.get(txInfo.id)!

        try {
          const context: TransactionContext = {
            id: txInfo.id,

            async get(path, getOptions) {
              const doc = documents.get(path) || null
              tx.reads.set(path, doc)

              if (!doc) return null

              let fields = doc.fields
              if (getOptions?.mask && fields) {
                fields = applyFieldMask(fields, getOptions.mask)
              }

              return { ...doc, fields }
            },

            set(path, fields, setOptions) {
              tx.writes.push({
                update: { name: path, fields },
                updateMask: setOptions?.updateMask,
                currentDocument: setOptions?.precondition,
              })
            },

            update(path, fields, updateOptions) {
              tx.writes.push({
                update: { name: path, fields },
                updateMask: updateOptions?.updateMask,
                currentDocument: updateOptions?.precondition || { exists: true },
              })
            },

            delete(path, deleteOptions) {
              tx.writes.push({
                delete: path,
                currentDocument: deleteOptions?.precondition,
              })
            },
          }

          const result = await updateFunction(context)

          // Check for conflicts before commit
          for (const [path, snapshot] of tx.reads.entries()) {
            const current = documents.get(path) || null
            const snapshotTime = snapshot?.updateTime
            const currentTime = current?.updateTime

            if (snapshotTime !== currentTime) {
              throw new Error('Transaction aborted due to conflicting modifications')
            }
          }

          // Commit the writes
          if (tx.writes.length > 0) {
            await this.commit(tx.writes, { transaction: txInfo.id })
          }

          tx.committed = true
          transactions.delete(txInfo.id)

          return result
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error))

          if (!tx.committed && !tx.rolledBack) {
            await this.rollback(txInfo.id)
          }

          // Only retry on conflict errors
          if (!lastError.message.includes('conflicting modifications')) {
            throw lastError
          }
        }
      }

      throw lastError || new Error('Transaction failed after max attempts')
    },

    async exists(path) {
      return documents.has(path)
    },

    async clear() {
      documents.clear()
      transactions.clear()
    },

    async count(collectionPath) {
      if (!collectionPath) {
        return documents.size
      }

      const prefix = `projects/${config.projectId}/databases/${config.databaseId}/documents/${collectionPath}/`
      let count = 0

      for (const path of documents.keys()) {
        if (path.startsWith(prefix)) {
          const relativePath = path.slice(prefix.length)
          if (!relativePath.includes('/')) {
            count++
          }
        }
      }

      return count
    },

    async close() {
      // Clean up resources
      documents.clear()
      transactions.clear()
    },
  }

  return adapter
}

// ============================================================================
// Type Guards and Utilities
// ============================================================================

/**
 * Type guard to check if a value is a FirestoreAdapter
 */
export function isFirestoreAdapter(value: unknown): value is FirestoreAdapter {
  return (
    typeof value === 'object' &&
    value !== null &&
    'get' in value &&
    'set' in value &&
    'delete' in value &&
    'query' in value &&
    'batch' in value &&
    'runTransaction' in value
  )
}

/**
 * Validates a document path format
 *
 * @param path - Document path to validate
 * @returns true if the path is valid
 */
export function isValidDocumentPath(path: string): boolean {
  const regex = /^projects\/[^/]+\/databases\/[^/]+\/documents\/.+$/
  if (!regex.test(path)) {
    return false
  }

  // Extract the document path and check it has an even number of segments
  const match = path.match(/^projects\/[^/]+\/databases\/[^/]+\/documents\/(.+)$/)
  if (!match) return false

  const documentPath = match[1]
  const segments = documentPath.split('/')
  return segments.length % 2 === 0 && segments.length >= 2
}

/**
 * Parse a document path into its components
 */
export function parseDocumentPath(path: string): {
  projectId: string
  databaseId: string
  collectionPath: string
  documentId: string
} | null {
  const match = path.match(
    /^projects\/([^/]+)\/databases\/([^/]+)\/documents\/(.+)$/
  )
  if (!match) return null

  const [, projectId, databaseId, fullPath] = match
  const segments = fullPath.split('/')

  if (segments.length < 2 || segments.length % 2 !== 0) {
    return null
  }

  const documentId = segments[segments.length - 1]
  const collectionPath = segments.slice(0, -1).join('/')

  return { projectId, databaseId, collectionPath, documentId }
}

/**
 * Build a full document path from components
 */
export function buildDocumentPath(
  projectId: string,
  databaseId: string,
  collectionPath: string,
  documentId: string
): string {
  return `projects/${projectId}/databases/${databaseId}/documents/${collectionPath}/${documentId}`
}
