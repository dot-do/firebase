/**
 * Firebase Storage Module
 *
 * Re-exports all public APIs from the storage module.
 */

// Object operations
export {
  uploadObject,
  downloadObject,
  deleteObject,
  deleteObjects,
  getMetadata,
  updateMetadata,
  listObjects,
  copyObject,
  detectContentType,
  getDownloadUrl,
  StorageError,
  StorageErrorCode,
  type UploadOptions,
  type DownloadOptions,
  type DownloadResult,
  type ObjectMetadata,
  type UpdateMetadataOptions,
  type ListOptions,
  type ListResult,
  type CopyOptions,
  type DeleteOptions,
} from './objects.js'

// Resumable upload operations
export {
  initiateResumableUpload,
  resumeUpload,
  getUploadStatus,
  cancelUpload,
  completeUpload,
  cleanupStaleSessions,
  startCleanupTimer,
  stopCleanupTimer,
  getUploadSessionStats,
  resetUploadSessions,
  ResumableUploadError,
  ResumableUploadErrorCode,
  MIN_CHUNK_SIZE,
  MAX_CHUNK_SIZE,
  DEFAULT_CHUNK_SIZE,
  MAX_FILE_SIZE,
  UPLOAD_SESSION_DURATION_MS,
  type UploadMetadata,
  type InitiateUploadOptions,
  type InitiateUploadResult,
  type ResumeUploadOptions,
  type ResumeUploadResult,
  type UploadStatus,
  type CompleteUploadOptions,
  type CompletedUploadMetadata,
  type CancelUploadOptions,
  type CleanupResult,
} from './resumable.js'

// Configuration
export {
  getStorageConfig,
  updateStorageConfig,
  resetStorageConfig,
  getResumableMemoryUsage,
  resetMemoryTracking,
  getUrlSigningSecret,
  resetUrlSigningSecret,
  DEFAULT_CONFIG,
  type StorageConfig,
  type StorageSecurityMode,
} from './config.js'

// Content Type Validation
export {
  validateStorageContentType,
  validateContentType,
  validateContentTypeWithSize,
  matchesMimePattern,
  matchesAnyMimePattern,
  COMMON_MIME_TYPES,
  imagesOnly,
  documentsOnly,
  mediaOnly,
  denyExecutables,
  combineRules,
  getMainType,
  getSubtype,
  normalizeContentType,
  type ContentTypeValidation,
  type ContentTypeValidationResult,
} from './config.js'

// Auth and Access Control
export {
  verifyStorageAuth,
  checkStoragePermission,
  type StorageAuthContext,
  type AuthVerificationResult,
} from './config.js'

// Storage Adapter Interface and Implementations
export {
  type StorageAdapter,
  type StoredObject,
  type StoredObjectMetadata,
  type AdapterUploadOptions,
  type AdapterListOptions,
  type AdapterListResult,
  type AdapterUpdateMetadataOptions,
  type AdapterStats,
} from './adapter.js'

export { InMemoryAdapter } from './in-memory-adapter.js'

// HTTP Emulator Server
export {
  startStorageEmulator,
  stopStorageEmulator,
  clearStorageEmulatorData,
} from './emulator.js'

// Storage Rules Enforcer
export {
  StorageRulesEnforcer,
  createStorageRulesEnforcer,
  type StorageRulesConfig,
  type StorageSecurityRule,
  type StorageResource,
  type StorageRuleEvaluationResult,
} from './rules-enforcer.js'

// Signed URLs for R2 and S3-compatible storage
export {
  generateSignedUrl,
  generateR2SignedUrl,
  generateBatchSignedUrls,
  generateBatchR2SignedUrls,
  parseSignedUrl,
  isSignedUrlExpired,
  MAX_EXPIRES_IN_SECONDS,
  MIN_EXPIRES_IN_SECONDS,
  type SignedUrlOptions,
  type SignedUrlResult,
  type SigningCredentials,
  type R2Config,
  type BatchSignedUrlOptions,
} from './signed-urls.js'

// R2 Storage Adapter for Cloudflare R2
export {
  R2StorageAdapter,
  clearR2InMemoryStorage,
  clearR2Bucket,
  type R2Storage,
  type R2StorageConfig,
  type R2UploadOptions,
  type R2UploadResult,
} from './r2-storage.js'
