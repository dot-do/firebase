/**
 * Firebase Storage Content-Type Validation
 *
 * Provides MIME type validation for storage uploads with support for:
 * - Allow/deny lists with wildcard patterns (e.g., 'image/*')
 * - Per-content-type size limits
 * - Common MIME type presets for images, documents, media
 */

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for content-type validation rules
 */
export interface ContentTypeValidation {
  /**
   * Allowed MIME types or patterns (e.g., ['image/*', 'application/pdf'])
   * If specified, only these types are allowed
   */
  allowed?: string[]

  /**
   * Denied MIME types or patterns (e.g., ['application/x-executable'])
   * These types are rejected even if they match allowed patterns
   */
  denied?: string[]

  /**
   * Maximum file size in bytes for this content type
   * If not specified, the global max size applies
   */
  maxSize?: number
}

/**
 * Result of content-type validation
 */
export interface ContentTypeValidationResult {
  /**
   * Whether the content type is valid according to the rules
   */
  valid: boolean

  /**
   * Human-readable reason for rejection (only present when valid is false)
   */
  reason?: string
}

// ============================================================================
// Common MIME Types
// ============================================================================

/**
 * Common MIME type categories for convenience
 * Keys are category names, values are arrays of MIME type patterns
 */
export const COMMON_MIME_TYPES: Record<string, string[]> = {
  // Image formats
  images: [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/svg+xml',
    'image/bmp',
    'image/tiff',
    'image/avif',
    'image/heic',
    'image/heif',
  ],

  // Document formats
  documents: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/rtf',
    'text/plain',
    'text/csv',
    'text/markdown',
  ],

  // Audio formats
  audio: [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/webm',
    'audio/aac',
    'audio/flac',
    'audio/x-m4a',
  ],

  // Video formats
  video: [
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime',
    'video/x-msvideo',
    'video/x-matroska',
    'video/mpeg',
  ],

  // Archive formats
  archives: [
    'application/zip',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
    'application/x-tar',
    'application/gzip',
    'application/x-bzip2',
  ],

  // Data/JSON formats
  data: [
    'application/json',
    'application/xml',
    'text/xml',
    'application/x-yaml',
    'text/yaml',
  ],

  // Font formats
  fonts: [
    'font/woff',
    'font/woff2',
    'font/ttf',
    'font/otf',
    'application/font-woff',
    'application/font-woff2',
  ],

  // Potentially dangerous types (useful for deny lists)
  executables: [
    'application/x-executable',
    'application/x-msdos-program',
    'application/x-msdownload',
    'application/x-sh',
    'application/x-bash',
    'application/x-csh',
    'application/x-perl',
    'application/x-python',
    'application/x-ruby',
    'application/java-archive',
    'application/x-java-class',
  ],
}

// ============================================================================
// Pattern Matching
// ============================================================================

/**
 * Checks if a content type matches a MIME type pattern.
 *
 * Supports wildcard patterns:
 * - 'image/*' matches 'image/png', 'image/jpeg', etc.
 * - '*' matches any content type
 * - Exact matches like 'application/pdf'
 *
 * @param contentType - The actual content type (e.g., 'image/png')
 * @param pattern - The pattern to match against (e.g., 'image/*')
 * @returns true if the content type matches the pattern
 *
 * @example
 * matchesMimePattern('image/png', 'image/*')     // true
 * matchesMimePattern('image/png', 'image/png')   // true
 * matchesMimePattern('image/png', 'video/*')     // false
 * matchesMimePattern('image/png', '*')           // true
 */
export function matchesMimePattern(
  contentType: string,
  pattern: string
): boolean {
  // Normalize both to lowercase for case-insensitive matching
  const normalizedType = contentType.toLowerCase().trim()
  const normalizedPattern = pattern.toLowerCase().trim()

  // Universal wildcard matches everything
  if (normalizedPattern === '*' || normalizedPattern === '*/*') {
    return true
  }

  // Exact match
  if (normalizedType === normalizedPattern) {
    return true
  }

  // Wildcard in subtype (e.g., 'image/*')
  if (normalizedPattern.endsWith('/*')) {
    const patternType = normalizedPattern.slice(0, -2)
    const contentMainType = normalizedType.split('/')[0]
    return contentMainType === patternType
  }

  // Wildcard in main type (e.g., '*/xml') - less common but supported
  if (normalizedPattern.startsWith('*/')) {
    const patternSubtype = normalizedPattern.slice(2)
    const contentSubtype = normalizedType.split('/')[1]
    // Handle subtypes with parameters (e.g., 'text/plain; charset=utf-8')
    const baseSubtype = contentSubtype?.split(';')[0]?.trim()
    return baseSubtype === patternSubtype
  }

  return false
}

/**
 * Checks if a content type matches any pattern in an array
 *
 * @param contentType - The actual content type
 * @param patterns - Array of patterns to match against
 * @returns true if the content type matches any pattern
 */
export function matchesAnyMimePattern(
  contentType: string,
  patterns: string[]
): boolean {
  return patterns.some(pattern => matchesMimePattern(contentType, pattern))
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Validates a content type against the provided validation rules.
 *
 * The validation logic is:
 * 1. If denied list is provided and content type matches, reject
 * 2. If allowed list is provided and content type doesn't match, reject
 * 3. Otherwise, accept
 *
 * Denied patterns take precedence over allowed patterns.
 *
 * @param contentType - The content type to validate (e.g., 'image/png')
 * @param rules - The validation rules to apply
 * @returns Validation result with valid flag and optional rejection reason
 *
 * @example
 * // Allow only images
 * validateContentType('image/png', { allowed: ['image/*'] })
 * // Returns: { valid: true }
 *
 * validateContentType('application/pdf', { allowed: ['image/*'] })
 * // Returns: { valid: false, reason: 'Content type "application/pdf" is not allowed...' }
 *
 * // Deny executables
 * validateContentType('application/x-executable', { denied: ['application/x-executable'] })
 * // Returns: { valid: false, reason: 'Content type "application/x-executable" is denied' }
 */
export function validateContentType(
  contentType: string,
  rules: ContentTypeValidation
): ContentTypeValidationResult {
  // Handle missing or empty content type
  if (!contentType || contentType.trim() === '') {
    return {
      valid: false,
      reason: 'Content type is required',
    }
  }

  const normalizedType = contentType.toLowerCase().trim()

  // Check denied list first (deny takes precedence)
  if (rules.denied && rules.denied.length > 0) {
    if (matchesAnyMimePattern(normalizedType, rules.denied)) {
      return {
        valid: false,
        reason: `Content type "${contentType}" is denied`,
      }
    }
  }

  // Check allowed list
  if (rules.allowed && rules.allowed.length > 0) {
    if (!matchesAnyMimePattern(normalizedType, rules.allowed)) {
      return {
        valid: false,
        reason: `Content type "${contentType}" is not allowed. Allowed types: ${rules.allowed.join(', ')}`,
      }
    }
  }

  // Content type is valid
  return { valid: true }
}

/**
 * Validates content type and size together
 *
 * @param contentType - The content type to validate
 * @param size - The file size in bytes
 * @param rules - The validation rules to apply
 * @returns Validation result with valid flag and optional rejection reason
 */
export function validateContentTypeWithSize(
  contentType: string,
  size: number,
  rules: ContentTypeValidation
): ContentTypeValidationResult {
  // First validate the content type itself
  const typeResult = validateContentType(contentType, rules)
  if (!typeResult.valid) {
    return typeResult
  }

  // Check size limit if specified
  if (rules.maxSize !== undefined && size > rules.maxSize) {
    return {
      valid: false,
      reason: `File size ${formatBytes(size)} exceeds maximum allowed size of ${formatBytes(rules.maxSize)} for content type "${contentType}"`,
    }
  }

  return { valid: true }
}

// ============================================================================
// Preset Builders
// ============================================================================

/**
 * Creates a validation rule that allows only image types
 *
 * @param maxSizeBytes - Optional max size in bytes for images
 * @returns ContentTypeValidation rules for images only
 */
export function imagesOnly(maxSizeBytes?: number): ContentTypeValidation {
  return {
    allowed: ['image/*'],
    maxSize: maxSizeBytes,
  }
}

/**
 * Creates a validation rule that allows only document types
 *
 * @param maxSizeBytes - Optional max size in bytes for documents
 * @returns ContentTypeValidation rules for documents only
 */
export function documentsOnly(maxSizeBytes?: number): ContentTypeValidation {
  return {
    allowed: COMMON_MIME_TYPES.documents,
    maxSize: maxSizeBytes,
  }
}

/**
 * Creates a validation rule that allows only media types (audio/video)
 *
 * @param maxSizeBytes - Optional max size in bytes for media
 * @returns ContentTypeValidation rules for media only
 */
export function mediaOnly(maxSizeBytes?: number): ContentTypeValidation {
  return {
    allowed: ['audio/*', 'video/*'],
    maxSize: maxSizeBytes,
  }
}

/**
 * Creates a validation rule that denies executable types
 * Useful as a baseline security measure
 *
 * @returns ContentTypeValidation rules that deny executables
 */
export function denyExecutables(): ContentTypeValidation {
  return {
    denied: COMMON_MIME_TYPES.executables,
  }
}

/**
 * Combines multiple content type validation rules.
 * Allowed lists are merged (OR logic).
 * Denied lists are merged (OR logic).
 * Size limits use the smallest (most restrictive) value.
 *
 * @param rules - Array of validation rules to combine
 * @returns Combined validation rules
 */
export function combineRules(
  ...rules: ContentTypeValidation[]
): ContentTypeValidation {
  const combined: ContentTypeValidation = {}

  for (const rule of rules) {
    if (rule.allowed) {
      combined.allowed = [...(combined.allowed || []), ...rule.allowed]
    }
    if (rule.denied) {
      combined.denied = [...(combined.denied || []), ...rule.denied]
    }
    if (rule.maxSize !== undefined) {
      combined.maxSize = combined.maxSize !== undefined
        ? Math.min(combined.maxSize, rule.maxSize)
        : rule.maxSize
    }
  }

  // Deduplicate arrays
  if (combined.allowed) {
    combined.allowed = [...new Set(combined.allowed)]
  }
  if (combined.denied) {
    combined.denied = [...new Set(combined.denied)]
  }

  return combined
}

// ============================================================================
// Utilities
// ============================================================================

/**
 * Format bytes as human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`
}

/**
 * Gets the main type from a content type string
 * e.g., 'image/png' -> 'image'
 *
 * @param contentType - The full content type
 * @returns The main type portion
 */
export function getMainType(contentType: string): string {
  return contentType.split('/')[0]?.toLowerCase().trim() || ''
}

/**
 * Gets the subtype from a content type string
 * e.g., 'image/png' -> 'png'
 * e.g., 'text/plain; charset=utf-8' -> 'plain'
 *
 * @param contentType - The full content type
 * @returns The subtype portion (without parameters)
 */
export function getSubtype(contentType: string): string {
  const parts = contentType.split('/')[1] || ''
  return parts.split(';')[0]?.toLowerCase().trim() || ''
}

/**
 * Normalizes a content type by removing parameters
 * e.g., 'text/plain; charset=utf-8' -> 'text/plain'
 *
 * @param contentType - The full content type with optional parameters
 * @returns The normalized content type
 */
export function normalizeContentType(contentType: string): string {
  const mainType = getMainType(contentType)
  const subtype = getSubtype(contentType)
  return mainType && subtype ? `${mainType}/${subtype}` : contentType.toLowerCase().trim()
}
