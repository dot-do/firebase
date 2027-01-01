/**
 * Signed URL Generation for R2 Storage
 *
 * Provides AWS Signature V4 compatible signed URL generation for
 * Cloudflare R2 and other S3-compatible storage services.
 */

import { createHmac, createHash } from 'crypto'

// ============================================================================
// Types
// ============================================================================

/**
 * Options for generating a signed URL
 */
export interface SignedUrlOptions {
  /** Bucket name */
  bucket: string
  /** Object key/path */
  key: string
  /** Expiration time in seconds */
  expiresIn: number
  /** HTTP method for the signed URL (default: 'GET') */
  method?: 'GET' | 'PUT'
  /** Content type for PUT requests */
  contentType?: string
  /** AWS region (default: 'auto' for R2) */
  region?: string
}

/**
 * Result of signed URL generation
 */
export interface SignedUrlResult {
  /** The signed URL */
  url: string
  /** When the URL expires */
  expiresAt: Date
  /** HTTP method the URL is valid for */
  method: string
}

/**
 * Credentials for signing requests
 */
export interface SigningCredentials {
  /** Access key ID */
  accessKeyId: string
  /** Secret access key */
  secretAccessKey: string
}

/**
 * R2-specific configuration
 */
export interface R2Config {
  /** Cloudflare account ID */
  accountId: string
  /** Access key ID for R2 API */
  accessKeyId: string
  /** Secret access key for R2 API */
  secretAccessKey: string
}

// ============================================================================
// Constants
// ============================================================================

/** AWS Signature Version 4 algorithm identifier */
const AWS4_ALGORITHM = 'AWS4-HMAC-SHA256'

/** AWS4 request suffix */
const AWS4_REQUEST = 'aws4_request'

/** Service name for S3-compatible APIs */
const SERVICE_NAME = 's3'

/** Default region for R2 (Cloudflare uses 'auto') */
const DEFAULT_R2_REGION = 'auto'

/** Maximum expiration time in seconds (7 days for S3/R2) */
export const MAX_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60

/** Minimum expiration time in seconds */
export const MIN_EXPIRES_IN_SECONDS = 1

// ============================================================================
// Signing Utilities
// ============================================================================

/**
 * Generate a SHA256 hash of the given data
 */
function sha256(data: string | Buffer): Buffer {
  return createHash('sha256').update(data).digest()
}

/**
 * Generate a hex-encoded SHA256 hash
 */
function sha256Hex(data: string | Buffer): string {
  return sha256(data).toString('hex')
}

/**
 * Generate an HMAC-SHA256 signature
 */
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

/**
 * Format a date as AWS4 date string (YYYYMMDD)
 */
function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '')
}

/**
 * Format a date as AWS4 datetime string (YYYYMMDDTHHMMSSZ)
 */
function formatDateTime(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '')
}

/**
 * URI encode a string according to AWS specifications
 * (encodes all characters except A-Z, a-z, 0-9, -, _, ., ~)
 */
function uriEncode(str: string, encodeSlash: boolean = true): string {
  const encoded = encodeURIComponent(str)
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

  // Restore slashes if not encoding them
  if (!encodeSlash) {
    return encoded.replace(/%2F/g, '/')
  }
  return encoded
}

/**
 * Generate the signing key for AWS Signature V4
 */
function getSigningKey(
  secretKey: string,
  dateStamp: string,
  region: string,
  service: string
): Buffer {
  const kDate = hmacSha256('AWS4' + secretKey, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, service)
  const kSigning = hmacSha256(kService, AWS4_REQUEST)
  return kSigning
}

/**
 * Create the credential scope string
 */
function createCredentialScope(dateStamp: string, region: string, service: string): string {
  return `${dateStamp}/${region}/${service}/${AWS4_REQUEST}`
}

// ============================================================================
// Signed URL Generation
// ============================================================================

/**
 * Generate a signed URL using AWS Signature V4
 *
 * This function creates a presigned URL that can be used to access
 * S3-compatible storage services (including Cloudflare R2) without
 * requiring additional authentication.
 *
 * @param options - Options for the signed URL
 * @param credentials - Signing credentials
 * @param endpoint - The storage endpoint URL
 * @returns SignedUrlResult with URL and expiration
 *
 * @example
 * ```typescript
 * const result = generateSignedUrl(
 *   {
 *     bucket: 'my-bucket',
 *     key: 'path/to/file.txt',
 *     expiresIn: 3600,  // 1 hour
 *     method: 'GET'
 *   },
 *   {
 *     accessKeyId: 'your-access-key',
 *     secretAccessKey: 'your-secret-key'
 *   },
 *   'https://s3.amazonaws.com'
 * )
 * console.log(result.url)
 * ```
 */
export function generateSignedUrl(
  options: SignedUrlOptions,
  credentials: SigningCredentials,
  endpoint: string
): SignedUrlResult {
  // Validate inputs
  if (!options.bucket || typeof options.bucket !== 'string') {
    throw new Error('Bucket name is required')
  }
  if (!options.key || typeof options.key !== 'string') {
    throw new Error('Object key is required')
  }
  if (typeof options.expiresIn !== 'number' || isNaN(options.expiresIn) || options.expiresIn < MIN_EXPIRES_IN_SECONDS) {
    throw new Error(`expiresIn must be at least ${MIN_EXPIRES_IN_SECONDS} second`)
  }
  if (options.expiresIn > MAX_EXPIRES_IN_SECONDS) {
    throw new Error(`expiresIn cannot exceed ${MAX_EXPIRES_IN_SECONDS} seconds (7 days)`)
  }
  if (!credentials.accessKeyId || !credentials.secretAccessKey) {
    throw new Error('Both accessKeyId and secretAccessKey are required')
  }

  const method = options.method || 'GET'
  const region = options.region || DEFAULT_R2_REGION
  const now = new Date()
  const expiresAt = new Date(now.getTime() + options.expiresIn * 1000)

  // Format timestamps
  const dateStamp = formatDate(now)
  const amzDateTime = formatDateTime(now)

  // Create credential scope
  const credentialScope = createCredentialScope(dateStamp, region, SERVICE_NAME)
  const credential = `${credentials.accessKeyId}/${credentialScope}`

  // Build canonical URI (path)
  // For path-style URLs: /{bucket}/{key}
  const canonicalUri = '/' + options.bucket + '/' + uriEncode(options.key, false)

  // Build signed headers
  const host = new URL(endpoint).host
  const signedHeaders = 'host'

  // Build query string parameters for presigned URL
  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': AWS4_ALGORITHM,
    'X-Amz-Credential': credential,
    'X-Amz-Date': amzDateTime,
    'X-Amz-Expires': options.expiresIn.toString(),
    'X-Amz-SignedHeaders': signedHeaders,
  }

  // Add content type for PUT requests
  if (method === 'PUT' && options.contentType) {
    queryParams['X-Amz-Content-Type'] = options.contentType
  }

  // Sort query parameters alphabetically and build canonical query string
  const sortedParams = Object.keys(queryParams).sort()
  const canonicalQueryString = sortedParams
    .map((key) => `${uriEncode(key)}=${uriEncode(queryParams[key])}`)
    .join('&')

  // Build canonical headers
  const canonicalHeaders = `host:${host}\n`

  // For presigned URLs, the payload is UNSIGNED-PAYLOAD
  const payloadHash = 'UNSIGNED-PAYLOAD'

  // Build canonical request
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')

  // Create string to sign
  const canonicalRequestHash = sha256Hex(canonicalRequest)
  const stringToSign = [AWS4_ALGORITHM, amzDateTime, credentialScope, canonicalRequestHash].join(
    '\n'
  )

  // Calculate signature
  const signingKey = getSigningKey(
    credentials.secretAccessKey,
    dateStamp,
    region,
    SERVICE_NAME
  )
  const signature = hmacSha256(signingKey, stringToSign).toString('hex')

  // Build final signed URL
  const signedUrl = `${endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`

  return {
    url: signedUrl,
    expiresAt,
    method,
  }
}

/**
 * Generate a signed URL for Cloudflare R2
 *
 * This is a convenience function that handles R2-specific endpoint
 * configuration. R2 uses the endpoint format:
 * https://{accountId}.r2.cloudflarestorage.com
 *
 * @param options - Options for the signed URL
 * @param accountId - Cloudflare account ID
 * @param accessKeyId - R2 API access key ID
 * @param secretAccessKey - R2 API secret access key
 * @returns SignedUrlResult with URL and expiration
 *
 * @example
 * ```typescript
 * const result = generateR2SignedUrl(
 *   {
 *     bucket: 'my-bucket',
 *     key: 'uploads/image.png',
 *     expiresIn: 3600,
 *     method: 'PUT',
 *     contentType: 'image/png'
 *   },
 *   'your-account-id',
 *   'your-access-key',
 *   'your-secret-key'
 * )
 * // Use result.url for direct upload
 * ```
 */
export function generateR2SignedUrl(
  options: SignedUrlOptions,
  accountId: string,
  accessKeyId: string,
  secretAccessKey: string
): SignedUrlResult {
  if (!accountId || typeof accountId !== 'string') {
    throw new Error('Cloudflare account ID is required')
  }

  // R2 endpoint format
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`

  // R2 uses 'auto' region
  const r2Options: SignedUrlOptions = {
    ...options,
    region: options.region || DEFAULT_R2_REGION,
  }

  return generateSignedUrl(
    r2Options,
    { accessKeyId, secretAccessKey },
    endpoint
  )
}

// ============================================================================
// URL Validation
// ============================================================================

/**
 * Parse a signed URL and extract its components
 *
 * @param signedUrl - The signed URL to parse
 * @returns Parsed components or null if invalid
 */
export function parseSignedUrl(signedUrl: string): {
  bucket: string
  key: string
  method: string
  expiresAt: Date
  signature: string
} | null {
  try {
    const url = new URL(signedUrl)

    // Extract path components
    const pathParts = url.pathname.split('/').filter(Boolean)
    if (pathParts.length < 2) {
      return null
    }

    const bucket = pathParts[0]
    const key = decodeURIComponent(pathParts.slice(1).join('/'))

    // Extract query parameters
    const amzDate = url.searchParams.get('X-Amz-Date')
    const amzExpires = url.searchParams.get('X-Amz-Expires')
    const signature = url.searchParams.get('X-Amz-Signature')

    if (!amzDate || !amzExpires || !signature) {
      return null
    }

    // Parse date and calculate expiration
    const year = parseInt(amzDate.substring(0, 4))
    const month = parseInt(amzDate.substring(4, 6)) - 1
    const day = parseInt(amzDate.substring(6, 8))
    const hour = parseInt(amzDate.substring(9, 11))
    const minute = parseInt(amzDate.substring(11, 13))
    const second = parseInt(amzDate.substring(13, 15))

    const signedAt = new Date(Date.UTC(year, month, day, hour, minute, second))
    const expiresAt = new Date(signedAt.getTime() + parseInt(amzExpires) * 1000)

    return {
      bucket,
      key,
      method: 'GET', // Can't determine from URL alone
      expiresAt,
      signature,
    }
  } catch {
    return null
  }
}

/**
 * Check if a signed URL has expired
 *
 * @param signedUrl - The signed URL to check
 * @returns true if expired, false if still valid, null if URL is invalid
 */
export function isSignedUrlExpired(signedUrl: string): boolean | null {
  const parsed = parseSignedUrl(signedUrl)
  if (!parsed) {
    return null
  }
  return new Date() > parsed.expiresAt
}

// ============================================================================
// Batch Operations
// ============================================================================

/**
 * Options for generating multiple signed URLs
 */
export interface BatchSignedUrlOptions {
  /** Array of objects to sign */
  objects: Array<{
    key: string
    method?: 'GET' | 'PUT'
    contentType?: string
  }>
  /** Bucket name (applies to all objects) */
  bucket: string
  /** Expiration time in seconds (applies to all objects) */
  expiresIn: number
  /** Region (optional) */
  region?: string
}

/**
 * Generate multiple signed URLs in a batch
 *
 * @param options - Batch options with array of objects
 * @param credentials - Signing credentials
 * @param endpoint - Storage endpoint
 * @returns Array of SignedUrlResults
 */
export function generateBatchSignedUrls(
  options: BatchSignedUrlOptions,
  credentials: SigningCredentials,
  endpoint: string
): SignedUrlResult[] {
  return options.objects.map((obj) =>
    generateSignedUrl(
      {
        bucket: options.bucket,
        key: obj.key,
        expiresIn: options.expiresIn,
        method: obj.method,
        contentType: obj.contentType,
        region: options.region,
      },
      credentials,
      endpoint
    )
  )
}

/**
 * Generate multiple signed URLs for R2 in a batch
 *
 * @param options - Batch options with array of objects
 * @param accountId - Cloudflare account ID
 * @param accessKeyId - R2 API access key ID
 * @param secretAccessKey - R2 API secret access key
 * @returns Array of SignedUrlResults
 */
export function generateBatchR2SignedUrls(
  options: BatchSignedUrlOptions,
  accountId: string,
  accessKeyId: string,
  secretAccessKey: string
): SignedUrlResult[] {
  return options.objects.map((obj) =>
    generateR2SignedUrl(
      {
        bucket: options.bucket,
        key: obj.key,
        expiresIn: options.expiresIn,
        method: obj.method,
        contentType: obj.contentType,
        region: options.region,
      },
      accountId,
      accessKeyId,
      secretAccessKey
    )
  )
}
