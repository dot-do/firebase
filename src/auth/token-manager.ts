/**
 * Token Manager for OAuth Authentication
 *
 * Consolidates all token management functionality:
 * - Token generation (access, refresh, ID tokens)
 * - Token storage and retrieval
 * - Authorization code tracking
 */

import { webcrypto } from 'crypto'
import { generateFirebaseToken } from './jwt.js'

export interface TokenManagerConfig {
  projectId: string
  accessTokenExpiry: number // in seconds
  refreshTokenExpiry: number // in milliseconds
}

export interface Session {
  userId: string
  createdAt: number
  expiresAt: number
}

export interface TokenClaims {
  uid: string
  email?: string
  emailVerified?: boolean
  displayName?: string
  photoURL?: string
  signInProvider?: string
  identities?: Record<string, string[]>
}

/**
 * TokenManager handles all token-related operations for OAuth flows
 */
export class TokenManager {
  private config: TokenManagerConfig
  private refreshTokenStore: Map<string, Session>
  private usedAuthorizationCodes: Set<string>

  constructor(config: TokenManagerConfig) {
    this.config = config
    this.refreshTokenStore = new Map()
    this.usedAuthorizationCodes = new Set()
  }

  /**
   * Generates a cryptographically secure random token
   * Used for both access tokens and refresh tokens
   */
  private generateSecureToken(): string {
    const bytes = new Uint8Array(32)
    webcrypto.getRandomValues(bytes)
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }

  /**
   * Generates an access token for the given user
   * @param userId - The user ID
   * @param claims - Optional additional claims
   * @returns Access token string
   */
  generateAccessToken(userId: string, claims?: object): string {
    // For now, access tokens use the same format as refresh tokens
    // In a production system, these would be JWTs with shorter expiry
    return this.generateSecureToken()
  }

  /**
   * Generates a refresh token for the given user
   * @param userId - The user ID
   * @returns Refresh token string
   */
  generateRefreshToken(userId: string): string {
    return this.generateSecureToken()
  }

  /**
   * Generates a Firebase ID token (JWT)
   * @param userId - The user ID
   * @param claims - Token claims
   * @returns Promise resolving to ID token string
   */
  async generateIdToken(userId: string, claims?: TokenClaims): Promise<string> {
    const tokenClaims = claims || { uid: userId }
    return generateFirebaseToken({
      ...tokenClaims,
      projectId: this.config.projectId,
    })
  }

  /**
   * Stores a session associated with a refresh token
   * @param token - The refresh token
   * @param userId - The user ID
   */
  storeSession(token: string, userId: string): void {
    const now = Date.now()
    this.refreshTokenStore.set(token, {
      userId,
      createdAt: now,
      expiresAt: now + this.config.refreshTokenExpiry,
    })
  }

  /**
   * Retrieves a session by refresh token
   * @param token - The refresh token
   * @returns Session data or undefined if not found
   */
  getSession(token: string): Session | undefined {
    return this.refreshTokenStore.get(token)
  }

  /**
   * Deletes a session (used when rotating refresh tokens)
   * @param token - The refresh token to invalidate
   */
  deleteSession(token: string): void {
    this.refreshTokenStore.delete(token)
  }

  /**
   * Marks an authorization code as used to prevent replay attacks
   * @param code - The authorization code
   * @returns True if code was newly marked (not previously used), false if already used
   */
  markCodeUsed(code: string): boolean {
    if (this.usedAuthorizationCodes.has(code)) {
      return false
    }
    this.usedAuthorizationCodes.add(code)
    return true
  }

  /**
   * Checks if an authorization code has been used
   * @param code - The authorization code
   * @returns True if code has been used, false otherwise
   */
  isCodeUsed(code: string): boolean {
    return this.usedAuthorizationCodes.has(code)
  }

  /**
   * Unmarks an authorization code (for error recovery scenarios)
   * @param code - The authorization code to unmark
   */
  unmarkCode(code: string): void {
    this.usedAuthorizationCodes.delete(code)
  }

  /**
   * Clears expired authorization codes
   * Note: In the current implementation, codes don't have individual expiry times
   * This method clears all codes (useful for testing or periodic cleanup)
   */
  clearExpiredCodes(): void {
    this.usedAuthorizationCodes.clear()
  }

  /**
   * Clears all authorization codes (primarily for testing)
   */
  clearAllCodes(): void {
    this.usedAuthorizationCodes.clear()
  }

  /**
   * Clears all sessions (primarily for testing)
   */
  clearAllSessions(): void {
    this.refreshTokenStore.clear()
  }

  /**
   * Cleans up expired sessions
   * @returns Number of sessions removed
   */
  cleanupExpiredSessions(): number {
    const now = Date.now()
    let removedCount = 0

    for (const [token, session] of this.refreshTokenStore.entries()) {
      if (now > session.expiresAt) {
        this.refreshTokenStore.delete(token)
        removedCount++
      }
    }

    return removedCount
  }
}
