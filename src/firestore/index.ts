/**
 * Firebase Firestore Module
 *
 * Re-exports all public APIs from the firestore module.
 */

// CRUD operations
export {
  getDocument,
  updateDocument,
  deleteDocument,
  clearAllDocuments,
  getAllDocuments,
  parseDocumentPath,
  buildDocumentPath,
  isValidDocumentPath,
  type Document,
  type Precondition,
  type GetDocumentOptions,
  type UpdateDocumentOptions,
  type DeleteDocumentOptions,
  type FirestoreError,
} from './crud.js'

// Query operations
export {
  translateStructuredQuery,
  runQuery,
  type FieldFilterOp,
  type CompositeFilterOp,
  type UnaryFilterOp,
  type OrderDirection,
  type FieldReference,
  type FirestoreValue,
  type FieldFilter,
  type UnaryFilter,
  type CompositeFilter,
  type Filter,
  type Order,
  type Cursor,
  type CollectionSelector,
  type Projection,
  type StructuredQuery,
  type MongoQuery,
  type QueryResult,
  type QueryDocument,
  type QueryMetadata,
} from './query.js'

// Value encoding/decoding
export {
  encodeValue,
  decodeValue,
  encodeFields,
  decodeFields,
  isSafeInteger,
  geoPoint,
  documentRef,
  encodeBytes,
  decodeBytes,
  formatTimestamp,
  parseTimestamp,
  type Value,
  type GeoPoint,
  type ArrayValue,
  type MapValue,
  type EncodableValue,
  type DocumentReference,
  type EncodeOptions,
  type DecodeOptions,
} from './values.js'

// Value type guards and discriminated unions
export {
  isNullValue,
  isBooleanValue,
  isIntegerValue,
  isDoubleValue,
  isStringValue,
  isTimestampValue,
  isBytesValue,
  isReferenceValue,
  isGeoPointValue,
  isArrayValue,
  isMapValue,
  isNumericValue,
  isPrimitiveValue,
  isCompositeValue,
  getValueType,
  isValueType,
  assertValueType,
  assertStringValue,
  assertIntegerValue,
  assertDoubleValue,
  assertBooleanValue,
  assertArrayValue,
  assertMapValue,
  matchValue,
  matchValuePartial,
  type ValueTypeName,
  type ValueMatchHandlers,
  type PartialValueMatchHandlers,
} from './type-guards.js'

// Watch/realtime operations
export {
  watchDocument,
  watchQuery,
  type Document as WatchDocument,
  type SnapshotMetadata,
  type DocumentSnapshot,
  type DocumentChangeType,
  type DocumentChange,
  type QuerySnapshot,
  type SnapshotListenOptions,
  type DocumentSnapshotCallback,
  type QuerySnapshotCallback,
  type Unsubscribe,
  type QuerySpec,
  type WhereFilter,
  type OrderByClause,
} from './watch.js'

// Batch operations and transactions
export {
  batchGet,
  commit,
  beginTransaction,
  rollback,
  type FirestoreDocument,
  type BatchGetRequest,
  type DocumentMask,
  type BatchGetResponse,
  type Write,
  type DocumentTransform,
  type FieldTransform,
  type ArrayValue as BatchArrayValue,
  type Precondition as BatchPrecondition,
  type CommitRequest,
  type WriteResult,
  type CommitResponse,
  type TransactionOptions,
  type ReadOnlyOptions,
  type ReadWriteOptions,
  type BeginTransactionRequest,
  type BeginTransactionResponse,
  type RollbackRequest,
} from './batch.js'

// HTTP server
export { startServer, stopServer } from './server.js'

// gRPC Emulator Server
export {
  startFirestoreEmulator,
  stopFirestoreEmulator,
  clearFirestoreEmulatorData,
  getFirestoreEmulatorDocuments,
} from './grpc-emulator.js'

// Field Path Traversal Utilities
export {
  parseFieldPath,
  joinFieldPath,
  getFieldByPath,
  getFieldBySegments,
  setFieldByPath,
  setFieldBySegments,
  deleteFieldByPath,
  deleteFieldBySegments,
  hasFieldByPath,
  hasFieldBySegments,
  applyFieldMask,
  mergeFieldsWithMask,
  type Fields,
  type FieldPathResult,
} from './field-path.js'

// Adapter Factory
export {
  createAdapter,
  createAdapterWithMetadata,
  isAdapterConfig,
  isSQLiteAdapter,
  isMemoryAdapter,
  getDefaultConfig,
  validateConfig,
  type AdapterType,
  type AdapterConfig,
  type CreateAdapterResult,
} from './adapter-factory.js'

// Firestore Adapter Interface and Memory Implementation
export {
  createFirestoreAdapter,
  isFirestoreAdapter,
  isValidDocumentPath as isValidAdapterDocumentPath,
  parseDocumentPath as parseAdapterDocumentPath,
  buildDocumentPath as buildAdapterDocumentPath,
  DEFAULT_FIRESTORE_ADAPTER_CONFIG,
  type FirestoreAdapter,
  type FirestoreAdapterConfig,
  type FirestoreDocument as AdapterFirestoreDocument,
  type DocumentPrecondition,
  type GetOptions,
  type SetOptions,
  type DeleteOptions,
  type QueryOptions,
  type BatchOptions,
  type TransactionInfo,
  type TransactionContext,
  type WriteBatch,
  type BatchCommitResult,
} from './adapter.js'

// SQLite Adapter
export {
  SQLiteFirestoreAdapter,
  SQLiteWriteBatch,
  createSQLiteFirestoreAdapter,
  type SQLiteDocument,
  type SQLiteGetOptions,
  type SQLiteSetOptions,
  type SQLiteUpdateOptions,
  type SQLiteListOptions,
  type SQLiteListResult,
  type SQLiteBatchWriteResult,
  type SQLiteBatchCommitResult,
} from './sqlite-adapter.js'

// Query utilities
export {
  evaluateWhereClause,
  compareValues,
  extractPrimitiveValue,
  getNestedFieldValue,
  applyFieldMask as applyQueryFieldMask,
  setNestedFieldValue,
  valuesEqual,
  arrayContains,
  valueInArray,
  type WhereClause,
  type DocumentWithFields,
} from './query-utils.js'
