/**
 * Multipart Upload for R2 Storage
 *
 * Implements S3-compatible multipart upload for handling large files.
 * Multipart uploads allow uploading files in parts, which is useful for:
 * - Large files that exceed single upload limits
 * - Resumable uploads
 * - Parallel uploads for better performance
 *
 * @example
 * ```typescript
 * const upload = new MultipartUpload({
 *   bucket: 'my-bucket',
 *   key: 'large-file.zip',
 *   accountId: 'your-account-id',
 *   accessKeyId: 'your-access-key',
 *   secretAccessKey: 'your-secret-key',
 * })
 *
 * // Start the upload
 * const uploadId = await upload.initiate()
 *
 * // Upload parts (minimum 5MB each, except last part)
 * const parts: MultipartUploadPart[] = []
 * parts.push(await upload.uploadPart(1, chunk1))
 * parts.push(await upload.uploadPart(2, chunk2))
 *
 * // Complete the upload
 * const result = await upload.complete(parts)
 * ```
 */

import { createHash, createHmac } from 'crypto'
import type { R2UploadResult } from './r2-storage.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for multipart upload
 */
export interface MultipartUploadConfig {
  /** R2 bucket name */
  bucket: string
  /** Object key/path in the bucket */
  key: string
  /** Part size in bytes (default: 5MB, minimum: 5MB for parts except last) */
  partSize?: number
  /** Account ID for Cloudflare R2 */
  accountId?: string
  /** Access key ID for R2 API */
  accessKeyId?: string
  /** Secret access key for R2 API */
  secretAccessKey?: string
  /** Content type for the final object */
  contentType?: string
  /** Custom metadata key-value pairs */
  metadata?: Record<string, string>
}

/**
 * Represents a successfully uploaded part
 */
export interface MultipartUploadPart {
  /** Part number (1-10000) */
  partNumber: number
  /** ETag returned from the upload */
  etag: string
  /** Size of the part in bytes */
  size: number
}

/**
 * Status of a multipart upload
 */
export interface MultipartUploadStatus {
  /** Upload ID */
  uploadId: string
  /** Object key */
  key: string
  /** Bucket name */
  bucket: string
  /** Parts that have been uploaded */
  parts: MultipartUploadPart[]
  /** Total bytes uploaded */
  totalBytesUploaded: number
  /** When the upload was initiated */
  initiatedAt: Date
  /** Whether the upload is complete */
  isComplete: boolean
  /** Whether the upload was aborted */
  isAborted: boolean
}

// ============================================================================
// Constants
// ============================================================================

/** Default part size (5MB) */
export const DEFAULT_PART_SIZE = 5 * 1024 * 1024

/** Minimum part size (5MB) - required by S3/R2 for all parts except the last */
export const MIN_PART_SIZE = 5 * 1024 * 1024

/** Maximum part size (5GB) */
export const MAX_PART_SIZE = 5 * 1024 * 1024 * 1024

/** Maximum number of parts */
export const MAX_PARTS = 10000

/** Maximum file size (5TB) */
export const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024 * 1024

/** AWS4 algorithm identifier */
const AWS4_ALGORITHM = 'AWS4-HMAC-SHA256'

/** AWS4 request suffix */
const AWS4_REQUEST = 'aws4_request'

/** S3-compatible service name */
const SERVICE_NAME = 's3'

/** Default region for R2 */
const DEFAULT_R2_REGION = 'auto'

// ============================================================================
// In-Memory Storage for Testing
// ============================================================================

/**
 * In-memory storage for multipart uploads (used in test mode)
 */
interface InMemoryMultipartUpload {
  uploadId: string
  bucket: string
  key: string
  parts: Map<number, { data: Buffer; etag: string }>
  contentType?: string
  metadata?: Record<string, string>
  initiatedAt: Date
  isComplete: boolean
  isAborted: boolean
}

const inMemoryMultipartUploads = new Map<string, InMemoryMultipartUpload>()

// ============================================================================
// Signing Utilities (reused from r2-storage.ts)
// ============================================================================

function sha256(data: string | Buffer): Buffer {
  return createHash('sha256').update(data).digest()
}

function sha256Hex(data: string | Buffer): string {
  return sha256(data).toString('hex')
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '')
}

function formatDateTime(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '')
}

function uriEncode(str: string, encodeSlash: boolean = true): string {
  const encoded = encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  )

  if (!encodeSlash) {
    return encoded.replace(/%2F/g, '/')
  }
  return encoded
}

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

function createCredentialScope(dateStamp: string, region: string, service: string): string {
  return `${dateStamp}/${region}/${service}/${AWS4_REQUEST}`
}

// ============================================================================
// Multipart Upload Implementation
// ============================================================================

/**
 * Multipart upload handler for R2 storage.
 *
 * Supports uploading large files in parts for better reliability and performance.
 * When credentials are not provided or in test mode, uses in-memory storage.
 */
export class MultipartUpload {
  private config: MultipartUploadConfig
  private partSize: number
  private uploadId: string | null = null
  private useInMemory: boolean

  constructor(config: MultipartUploadConfig) {
    this.config = config
    this.partSize = config.partSize ?? DEFAULT_PART_SIZE

    // Validate part size
    if (this.partSize < MIN_PART_SIZE) {
      throw new Error(`Part size must be at least ${MIN_PART_SIZE} bytes (5MB)`)
    }
    if (this.partSize > MAX_PART_SIZE) {
      throw new Error(`Part size cannot exceed ${MAX_PART_SIZE} bytes (5GB)`)
    }

    // Use in-memory storage when credentials are not provided
    const isTestAccountId = config.accountId?.startsWith('test-') || config.accountId === 'test'
    const missingCredentials = !config.accountId || !config.accessKeyId || !config.secretAccessKey
    this.useInMemory = missingCredentials || isTestAccountId
  }

  /**
   * Get the R2 endpoint URL
   */
  private getEndpoint(): string {
    return `https://${this.config.accountId}.r2.cloudflarestorage.com`
  }

  /**
   * Sign and execute a request to R2
   */
  private async signedRequest(
    method: string,
    path: string,
    queryParams: Record<string, string> = {},
    body?: Buffer,
    headers: Record<string, string> = {}
  ): Promise<Response> {
    const endpoint = this.getEndpoint()
    const now = new Date()
    const dateStamp = formatDate(now)
    const amzDateTime = formatDateTime(now)
    const region = DEFAULT_R2_REGION

    // Build canonical URI
    const canonicalUri = '/' + this.config.bucket + '/' + uriEncode(path, false)

    // Build query string
    const sortedQueryKeys = Object.keys(queryParams).sort()
    const canonicalQueryString = sortedQueryKeys
      .map((k) => `${uriEncode(k)}=${uriEncode(queryParams[k])}`)
      .join('&')

    // Build canonical headers
    const host = new URL(endpoint).host
    const payloadHash = body ? sha256Hex(body) : sha256Hex('')

    const canonicalHeaders: Record<string, string> = {
      host: host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDateTime,
      ...headers,
    }

    // Sort headers for canonical request
    const sortedHeaderKeys = Object.keys(canonicalHeaders).sort()
    const signedHeaders = sortedHeaderKeys.join(';')
    const canonicalHeadersStr = sortedHeaderKeys
      .map((k) => `${k.toLowerCase()}:${canonicalHeaders[k]}\n`)
      .join('')

    // Build canonical request
    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQueryString,
      canonicalHeadersStr,
      signedHeaders,
      payloadHash,
    ].join('\n')

    // Create string to sign
    const credentialScope = createCredentialScope(dateStamp, region, SERVICE_NAME)
    const canonicalRequestHash = sha256Hex(canonicalRequest)
    const stringToSign = [AWS4_ALGORITHM, amzDateTime, credentialScope, canonicalRequestHash].join(
      '\n'
    )

    // Calculate signature
    const signingKey = getSigningKey(
      this.config.secretAccessKey!,
      dateStamp,
      region,
      SERVICE_NAME
    )
    const signature = hmacSha256(signingKey, stringToSign).toString('hex')

    // Build authorization header
    const credential = `${this.config.accessKeyId}/${credentialScope}`
    const authorizationHeader = `${AWS4_ALGORITHM} Credential=${credential}, SignedHeaders=${signedHeaders}, Signature=${signature}`

    // Build request headers
    const requestHeaders: Record<string, string> = {
      Authorization: authorizationHeader,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDateTime,
      ...headers,
    }

    // Execute request
    const queryString = canonicalQueryString ? `?${canonicalQueryString}` : ''
    const url = `${endpoint}${canonicalUri}${queryString}`
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body,
    })

    return response
  }

  /**
   * Initiate a new multipart upload
   *
   * @returns The upload ID for subsequent part uploads
   */
  async initiate(): Promise<string> {
    if (this.uploadId) {
      throw new Error('Multipart upload already initiated')
    }

    if (this.useInMemory) {
      // Generate a random upload ID for in-memory storage
      const uploadId = `upload-${Date.now()}-${Math.random().toString(36).substring(2, 15)}`

      inMemoryMultipartUploads.set(uploadId, {
        uploadId,
        bucket: this.config.bucket,
        key: this.config.key,
        parts: new Map(),
        contentType: this.config.contentType,
        metadata: this.config.metadata,
        initiatedAt: new Date(),
        isComplete: false,
        isAborted: false,
      })

      this.uploadId = uploadId
      return uploadId
    }

    // Real R2 API call
    const headers: Record<string, string> = {}
    if (this.config.contentType) {
      headers['Content-Type'] = this.config.contentType
    }
    if (this.config.metadata) {
      for (const [key, value] of Object.entries(this.config.metadata)) {
        headers[`x-amz-meta-${key}`] = value
      }
    }

    const response = await this.signedRequest(
      'POST',
      this.config.key,
      { uploads: '' },
      undefined,
      headers
    )

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(
        `Failed to initiate multipart upload: ${response.status} ${response.statusText} - ${errorText}`
      )
    }

    // Parse the response XML to get the upload ID
    const responseText = await response.text()
    const uploadIdMatch = responseText.match(/<UploadId>([^<]+)<\/UploadId>/)
    if (!uploadIdMatch) {
      throw new Error('Failed to parse upload ID from response')
    }

    this.uploadId = uploadIdMatch[1]
    return this.uploadId
  }

  /**
   * Upload a part of the file
   *
   * @param partNumber - Part number (1-10000)
   * @param data - Part data
   * @returns The uploaded part information
   */
  async uploadPart(partNumber: number, data: Buffer): Promise<MultipartUploadPart> {
    if (!this.uploadId) {
      throw new Error('Multipart upload not initiated. Call initiate() first.')
    }

    if (partNumber < 1 || partNumber > MAX_PARTS) {
      throw new Error(`Part number must be between 1 and ${MAX_PARTS}`)
    }

    if (data.length === 0) {
      throw new Error('Part data cannot be empty')
    }

    if (this.useInMemory) {
      const upload = inMemoryMultipartUploads.get(this.uploadId)
      if (!upload) {
        throw new Error('Upload not found')
      }
      if (upload.isAborted) {
        throw new Error('Upload has been aborted')
      }
      if (upload.isComplete) {
        throw new Error('Upload has already been completed')
      }

      const etag = '"' + createHash('md5').update(data).digest('hex') + '"'
      upload.parts.set(partNumber, { data: Buffer.from(data), etag })

      return {
        partNumber,
        etag,
        size: data.length,
      }
    }

    // Real R2 API call
    const response = await this.signedRequest(
      'PUT',
      this.config.key,
      { partNumber: partNumber.toString(), uploadId: this.uploadId },
      data,
      { 'Content-Length': data.length.toString() }
    )

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(
        `Failed to upload part ${partNumber}: ${response.status} ${response.statusText} - ${errorText}`
      )
    }

    const etag = response.headers.get('etag')
    if (!etag) {
      throw new Error('No ETag returned for uploaded part')
    }

    return {
      partNumber,
      etag,
      size: data.length,
    }
  }

  /**
   * Complete the multipart upload
   *
   * @param parts - Array of uploaded parts (must be in order by part number)
   * @returns The final upload result
   */
  async complete(parts: MultipartUploadPart[]): Promise<R2UploadResult> {
    if (!this.uploadId) {
      throw new Error('Multipart upload not initiated. Call initiate() first.')
    }

    if (parts.length === 0) {
      throw new Error('At least one part is required to complete the upload')
    }

    // Sort parts by part number
    const sortedParts = [...parts].sort((a, b) => a.partNumber - b.partNumber)

    // Validate part numbers are sequential starting from 1
    for (let i = 0; i < sortedParts.length; i++) {
      if (sortedParts[i].partNumber !== i + 1) {
        throw new Error(`Missing or duplicate part number. Expected ${i + 1}, got ${sortedParts[i].partNumber}`)
      }
    }

    if (this.useInMemory) {
      const upload = inMemoryMultipartUploads.get(this.uploadId)
      if (!upload) {
        throw new Error('Upload not found')
      }
      if (upload.isAborted) {
        throw new Error('Upload has been aborted')
      }
      if (upload.isComplete) {
        throw new Error('Upload has already been completed')
      }

      // Combine all parts
      const allParts: Buffer[] = []
      let totalSize = 0
      for (const part of sortedParts) {
        const storedPart = upload.parts.get(part.partNumber)
        if (!storedPart) {
          throw new Error(`Part ${part.partNumber} not found`)
        }
        if (storedPart.etag !== part.etag) {
          throw new Error(`ETag mismatch for part ${part.partNumber}`)
        }
        allParts.push(storedPart.data)
        totalSize += storedPart.data.length
      }

      const combinedData = Buffer.concat(allParts)
      const etag = '"' + createHash('md5').update(combinedData).digest('hex') + '-' + sortedParts.length + '"'

      upload.isComplete = true

      // Clean up the upload from memory
      inMemoryMultipartUploads.delete(this.uploadId)

      const result: R2UploadResult = {
        key: this.config.key,
        etag,
        size: totalSize,
        uploaded: new Date(),
        httpMetadata: {
          contentType: upload.contentType,
        },
        customMetadata: upload.metadata,
      }

      this.uploadId = null
      return result
    }

    // Build completion XML
    const partsXml = sortedParts
      .map(
        (p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag}</ETag></Part>`
      )
      .join('')
    const completeXml = `<?xml version="1.0" encoding="UTF-8"?><CompleteMultipartUpload>${partsXml}</CompleteMultipartUpload>`

    const response = await this.signedRequest(
      'POST',
      this.config.key,
      { uploadId: this.uploadId },
      Buffer.from(completeXml),
      { 'Content-Type': 'application/xml' }
    )

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(
        `Failed to complete multipart upload: ${response.status} ${response.statusText} - ${errorText}`
      )
    }

    const responseText = await response.text()

    // Parse ETag from response
    const etagMatch = responseText.match(/<ETag>([^<]+)<\/ETag>/)
    const etag = etagMatch ? etagMatch[1] : ''

    // Calculate total size
    const totalSize = parts.reduce((sum, p) => sum + p.size, 0)

    const result: R2UploadResult = {
      key: this.config.key,
      etag,
      size: totalSize,
      uploaded: new Date(),
      httpMetadata: {
        contentType: this.config.contentType,
      },
      customMetadata: this.config.metadata,
    }

    this.uploadId = null
    return result
  }

  /**
   * Abort the multipart upload
   *
   * Cancels the upload and deletes all uploaded parts.
   */
  async abort(): Promise<void> {
    if (!this.uploadId) {
      throw new Error('Multipart upload not initiated. Call initiate() first.')
    }

    if (this.useInMemory) {
      const upload = inMemoryMultipartUploads.get(this.uploadId)
      if (upload) {
        upload.isAborted = true
        inMemoryMultipartUploads.delete(this.uploadId)
      }
      this.uploadId = null
      return
    }

    // Real R2 API call
    const response = await this.signedRequest('DELETE', this.config.key, {
      uploadId: this.uploadId,
    })

    if (!response.ok && response.status !== 204) {
      const errorText = await response.text()
      throw new Error(
        `Failed to abort multipart upload: ${response.status} ${response.statusText} - ${errorText}`
      )
    }

    this.uploadId = null
  }

  /**
   * Get the current upload ID
   */
  getUploadId(): string | null {
    return this.uploadId
  }

  /**
   * Set the upload ID (for resuming an existing upload)
   */
  setUploadId(uploadId: string): void {
    this.uploadId = uploadId
  }
}

/**
 * Helper function to split a buffer into parts for multipart upload
 *
 * @param data - The complete file data
 * @param partSize - Size of each part (default: 5MB)
 * @returns Array of buffer parts
 */
export function splitIntoMultipartParts(
  data: Buffer,
  partSize: number = DEFAULT_PART_SIZE
): Buffer[] {
  if (partSize < MIN_PART_SIZE) {
    throw new Error(`Part size must be at least ${MIN_PART_SIZE} bytes (5MB)`)
  }

  const parts: Buffer[] = []
  let offset = 0

  while (offset < data.length) {
    const end = Math.min(offset + partSize, data.length)
    parts.push(data.subarray(offset, end))
    offset = end
  }

  return parts
}

/**
 * Clear all in-memory multipart uploads (useful for test cleanup)
 */
export function clearMultipartUploads(): void {
  inMemoryMultipartUploads.clear()
}

/**
 * Get the number of active in-memory multipart uploads
 */
export function getActiveMultipartUploadCount(): number {
  return inMemoryMultipartUploads.size
}
