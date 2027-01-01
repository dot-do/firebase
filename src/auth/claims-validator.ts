/**
 * Claims Validation Module
 *
 * Provides standardized validation logic for Firebase custom claims.
 * Custom claims are key-value pairs that can be set on user records
 * and are included in ID tokens for role-based access control.
 */

/**
 * Reserved claim names that cannot be used in custom claims.
 * These are either JWT standard claims (RFC 7519) or Firebase-specific claims.
 */
export const RESERVED_CLAIMS = [
  'acr',
  'amr',
  'at_hash',
  'aud',
  'auth_time',
  'azp',
  'cnf',
  'c_hash',
  'exp',
  'iat',
  'iss',
  'jti',
  'nbf',
  'nonce',
  'sub',
  'firebase',
  'user_id',
] as const

/**
 * Set of reserved claims for O(1) lookup.
 */
const RESERVED_CLAIMS_SET = new Set<string>(RESERVED_CLAIMS)

/**
 * Maximum size of custom claims when JSON serialized (in bytes).
 * Firebase limits custom claims to 1000 bytes.
 */
export const MAX_CLAIMS_SIZE_BYTES = 1000

/**
 * Result of claims validation operations.
 */
export interface ClaimsValidationResult {
  valid: boolean
  error?: string
}

/**
 * Validates a complete claims object.
 *
 * Checks that:
 * - Claims is a valid object (not null, not an array)
 * - No reserved claim keys are used
 * - Total serialized size does not exceed MAX_CLAIMS_SIZE_BYTES
 *
 * @param claims - The claims object to validate
 * @returns Validation result with error message if invalid
 *
 * @example
 * ```typescript
 * const result = validateClaims({ admin: true, role: 'editor' })
 * if (!result.valid) {
 *   console.error(result.error)
 * }
 * ```
 */
export function validateClaims(claims: unknown): ClaimsValidationResult {
  // Check for null/undefined
  if (claims === null || claims === undefined) {
    return { valid: true }
  }

  // Check if it's an object (and not an array)
  if (typeof claims !== 'object' || Array.isArray(claims)) {
    return {
      valid: false,
      error: 'Custom claims must be an object',
    }
  }

  // Check each key for reserved claims
  for (const key of Object.keys(claims)) {
    const keyValidation = validateClaimKey(key)
    if (!keyValidation.valid) {
      return keyValidation
    }
  }

  // Check size
  const size = calculateClaimsSize(claims as object)
  if (size > MAX_CLAIMS_SIZE_BYTES) {
    return {
      valid: false,
      error: `Custom claims payload exceeds maximum size of ${MAX_CLAIMS_SIZE_BYTES} bytes (got ${size} bytes)`,
    }
  }

  return { valid: true }
}

/**
 * Validates a single claim key.
 *
 * Checks that the key is not a reserved claim name.
 *
 * @param key - The claim key to validate
 * @returns Validation result with error message if invalid
 *
 * @example
 * ```typescript
 * const result = validateClaimKey('admin')
 * // { valid: true }
 *
 * const result2 = validateClaimKey('sub')
 * // { valid: false, error: 'Claim "sub" is reserved and cannot be set' }
 * ```
 */
export function validateClaimKey(key: string): ClaimsValidationResult {
  if (isReservedClaim(key)) {
    return {
      valid: false,
      error: `Claim "${key}" is reserved and cannot be set`,
    }
  }
  return { valid: true }
}

/**
 * Calculates the size of a claims object when JSON serialized.
 *
 * Uses TextEncoder to get accurate byte count including Unicode characters.
 *
 * @param claims - The claims object to measure
 * @returns Size in bytes
 *
 * @example
 * ```typescript
 * const size = calculateClaimsSize({ admin: true })
 * // Returns size in bytes
 * ```
 */
export function calculateClaimsSize(claims: object): number {
  return new TextEncoder().encode(JSON.stringify(claims)).length
}

/**
 * Checks if a claim key is a reserved claim name.
 *
 * @param key - The claim key to check
 * @returns true if the key is reserved, false otherwise
 *
 * @example
 * ```typescript
 * isReservedClaim('admin')  // false
 * isReservedClaim('sub')    // true
 * isReservedClaim('aud')    // true
 * ```
 */
export function isReservedClaim(key: string): boolean {
  return RESERVED_CLAIMS_SET.has(key)
}

/**
 * Removes invalid claims from an object.
 *
 * Creates a new object containing only valid claims, filtering out:
 * - Reserved claim keys
 *
 * Note: This does NOT enforce size limits. Use validateClaims() after
 * sanitizing to check size constraints.
 *
 * @param claims - The claims object to sanitize
 * @returns A new object with only valid claims
 *
 * @example
 * ```typescript
 * const sanitized = sanitizeClaims({
 *   admin: true,
 *   sub: 'invalid',      // removed (reserved)
 *   role: 'editor',
 *   firebase: {}         // removed (reserved)
 * })
 * // Returns: { admin: true, role: 'editor' }
 * ```
 */
export function sanitizeClaims(claims: object): object {
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(claims)) {
    if (!isReservedClaim(key)) {
      result[key] = value
    }
  }

  return result
}
