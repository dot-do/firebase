/**
 * User Factory Module
 *
 * Consolidates user creation logic to reduce code duplication across:
 * - identity-toolkit.ts (handleSignUp, createUserMongo)
 * - users.ts (createUser)
 * - oauth.ts (user creation from OAuth profile)
 *
 * Issue: firebase-rkoa - REFACTOR: Anonymous auth - Consolidate user creation paths
 */

import { webcrypto, pbkdf2Sync } from 'crypto'
import type { UserRecord } from './users.js'

/**
 * Provider information for linked accounts (OAuth, password, phone, etc.)
 */
export interface ProviderUserInfo {
  providerId: string
  federatedId?: string
  email?: string
  displayName?: string
  photoUrl?: string
  phoneNumber?: string // For phone auth provider
}

/**
 * Options for creating a new user record.
 * All fields are optional to support various creation scenarios:
 * - Anonymous auth (no email/password)
 * - Email/password signup
 * - OAuth signup (email from provider)
 */
export interface CreateUserOptions {
  email?: string
  password?: string
  displayName?: string
  photoUrl?: string
  isAnonymous?: boolean
  emailVerified?: boolean
  disabled?: boolean
  providerUserInfo?: ProviderUserInfo[]
}

/**
 * Hash result containing the password hash and salt
 */
export interface HashResult {
  hash: string
  salt: string
}

/**
 * Generates a cryptographically secure user ID.
 * Firebase UIDs are typically 28 characters using alphanumeric characters.
 *
 * @returns A 28-character alphanumeric user ID
 */
export function generateUid(): string {
  const bytes = new Uint8Array(28)
  webcrypto.getRandomValues(bytes)
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (const byte of bytes) {
    result += chars[byte % chars.length]
  }
  return result
}

/**
 * Generates a cryptographically secure refresh token.
 * Uses 32 random bytes encoded as hexadecimal (64 characters).
 *
 * @returns A 64-character hexadecimal refresh token
 */
export function generateRefreshToken(): string {
  const bytes = new Uint8Array(32)
  webcrypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Hashes a password using PBKDF2 with SHA-512.
 * Uses 100,000 iterations for security.
 *
 * @param password - The plaintext password to hash
 * @param salt - Optional salt (generated if not provided)
 * @returns Object containing the hash and salt
 */
export function hashUserPassword(password: string, salt?: string): HashResult {
  const passwordSalt = salt || webcrypto.randomUUID()
  const hash = pbkdf2Sync(password, passwordSalt, 100000, 64, 'sha512').toString('base64')
  return { hash, salt: passwordSalt }
}

/**
 * Builds the provider user info array based on user options.
 * For email/password auth, creates a 'password' provider entry.
 * For OAuth, the providerUserInfo should be passed directly.
 *
 * @param options - User creation options
 * @returns Array of provider user info entries
 */
function buildProviderUserInfo(options: CreateUserOptions): ProviderUserInfo[] {
  // If explicit providerUserInfo is provided, use it
  if (options.providerUserInfo && options.providerUserInfo.length > 0) {
    return options.providerUserInfo
  }

  // For email/password users, create the password provider
  const providers: ProviderUserInfo[] = []
  if (options.email) {
    providers.push({
      providerId: 'password',
      email: options.email,
      federatedId: options.email,
      displayName: options.displayName,
      photoUrl: options.photoUrl,
    })
  }

  return providers
}

/**
 * Creates a complete UserRecord from the given options.
 * This is the central factory function that consolidates all user creation logic.
 *
 * Features:
 * - Generates a unique user ID
 * - Hashes password if provided
 * - Sets appropriate timestamps
 * - Builds provider user info
 * - Handles anonymous users
 *
 * @param options - Options for creating the user
 * @returns A complete UserRecord ready for storage
 *
 * @example
 * ```typescript
 * // Anonymous user
 * const anonUser = createUserRecord({ isAnonymous: true })
 *
 * // Email/password user
 * const emailUser = createUserRecord({
 *   email: 'user@example.com',
 *   password: 'secret123',
 *   displayName: 'John Doe'
 * })
 *
 * // OAuth user
 * const oauthUser = createUserRecord({
 *   email: 'oauth@example.com',
 *   emailVerified: true,
 *   displayName: 'OAuth User',
 *   providerUserInfo: [{
 *     providerId: 'google.com',
 *     federatedId: 'google-uid-123',
 *     email: 'oauth@example.com'
 *   }]
 * })
 * ```
 */
export function createUserRecord(options: CreateUserOptions): UserRecord {
  const localId = generateUid()
  const now = Date.now().toString()

  // Hash password if provided
  let passwordHash: string | undefined
  let passwordSalt: string | undefined
  let passwordUpdatedAt: number | undefined

  if (options.password) {
    const hashed = hashUserPassword(options.password)
    passwordHash = hashed.hash
    passwordSalt = hashed.salt
    passwordUpdatedAt = Date.now()
  }

  // Build provider user info
  const providerUserInfo = buildProviderUserInfo(options)

  // Determine emailVerified:
  // - Explicitly set if provided
  // - Default false for email/password auth
  // - Anonymous users have no email so it's false
  const emailVerified = options.emailVerified ?? false

  const user: UserRecord = {
    localId,
    email: options.email,
    emailVerified,
    displayName: options.displayName,
    photoUrl: options.photoUrl,
    passwordHash,
    passwordSalt,
    passwordUpdatedAt,
    providerUserInfo,
    disabled: options.disabled ?? false,
    createdAt: now,
    lastLoginAt: now,
  }

  return user
}
