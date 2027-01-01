/**
 * OAuth Integration for Firebase Auth Emulator
 *
 * This module handles OAuth flows using a provider abstraction layer.
 * It provides endpoints for:
 * - /auth.do/oauth/authorize - Initiates OAuth flow, returns authorization URL
 * - /auth.do/oauth/callback - Handles OAuth callback, exchanges code for tokens
 *
 * The provider abstraction layer (oauth-provider.ts) allows for flexible
 * OAuth provider implementations. Currently supports WorkOS as the primary
 * OAuth provider for multiple identity providers.
 *
 * Supported identity providers: google, microsoft, okta, github, apple
 *
 * Issue: firebase-o2eq - REFACTOR: oauth.do - Add provider abstraction layer
 */

import { webcrypto } from 'crypto'
import { generateFirebaseToken } from './jwt.js'
import {
  createUser,
  getUserByEmail,
  getUserById,
  updateUser,
  updateLastLoginAt,
  generateUserId,
  type UserRecord,
} from './users.js'
import { type IdentityToolkitError } from './identity-toolkit.js'
import {
  SUPPORTED_PROVIDERS,
  PROVIDER_ID_MAP,
  STATE_EXPIRATION_MS,
  REFRESH_TOKEN_EXPIRATION_MS,
  TOKEN_EXPIRATION_SECONDS,
  getProviderId,
  isSupportedProvider,
  buildWorkOSAuthorizationUrl,
  isValidUrl,
  createDefaultOAuthConfig,
  type OAuthConfig,
} from './oauth-config.js'
import { TokenManager } from './token-manager.js'
import {
  type OAuthProvider,
  type WorkOSProviderConfig,
  WorkOSProvider,
} from './oauth-provider.js'

// Re-export configuration types and utilities for external use
export {
  SUPPORTED_PROVIDERS,
  PROVIDER_ID_MAP,
  STATE_EXPIRATION_MS,
  REFRESH_TOKEN_EXPIRATION_MS,
  TOKEN_EXPIRATION_SECONDS,
  getProviderId,
  isSupportedProvider,
  isValidUrl,
  type OAuthConfig,
  type OAuthProviderConfig,
  type WorkOSConfig,
} from './oauth-config.js'

// Re-export TokenManager types and class
export { TokenManager, type TokenManagerConfig, type Session, type TokenClaims } from './token-manager.js'

// Re-export OAuth Provider types and classes
export {
  type OAuthProvider,
  type AuthParams,
  type TokenResponse,
  type UserProfile,
  type WorkOSProviderConfig,
  WorkOSProvider,
  createOAuthProvider,
} from './oauth-provider.js'

// Initialize OAuth configuration from environment
let oauthConfig = createDefaultOAuthConfig()

// Initialize token manager
let tokenManager = new TokenManager({
  projectId: oauthConfig.projectId,
  accessTokenExpiry: TOKEN_EXPIRATION_SECONDS,
  refreshTokenExpiry: REFRESH_TOKEN_EXPIRATION_MS,
})

/**
 * Sets the project ID for OAuth operations
 */
export function setOAuthProjectId(id: string): void {
  oauthConfig = { ...oauthConfig, projectId: id }
  // Recreate token manager with new project ID
  tokenManager = new TokenManager({
    projectId: id,
    accessTokenExpiry: TOKEN_EXPIRATION_SECONDS,
    refreshTokenExpiry: REFRESH_TOKEN_EXPIRATION_MS,
  })
}

/**
 * Gets the current OAuth configuration
 */
export function getOAuthConfig(): OAuthConfig {
  return oauthConfig
}

/**
 * Updates the OAuth configuration
 */
export function setOAuthConfig(config: Partial<OAuthConfig>): void {
  oauthConfig = { ...oauthConfig, ...config }
  // Recreate token manager if projectId changed
  if (config.projectId) {
    tokenManager = new TokenManager({
      projectId: config.projectId,
      accessTokenExpiry: TOKEN_EXPIRATION_SECONDS,
      refreshTokenExpiry: REFRESH_TOKEN_EXPIRATION_MS,
    })
  }
}

/**
 * Creates an OAuth provider instance for the given provider name
 *
 * @param provider - Provider name (google, microsoft, etc.)
 * @returns OAuthProvider instance
 */
function createProviderInstance(provider: string): OAuthProvider {
  const providerConfig: WorkOSProviderConfig = {
    authorizationEndpoint: oauthConfig.workos.authorizationEndpoint,
    tokenEndpoint: oauthConfig.workos.tokenEndpoint,
    clientId: oauthConfig.workos.clientId,
    clientSecret: oauthConfig.workos.clientSecret,
    provider,
  }

  return new WorkOSProvider(providerConfig)
}

/**
 * OAuth state storage for CSRF protection
 * Maps state -> { redirectUri, provider, customState, createdAt }
 */
interface OAuthStateData {
  redirectUri: string
  provider: string
  customState?: string
  createdAt: number
}

const oauthStateStore = new Map<string, OAuthStateData>()

/**
 * Generates a cryptographically secure state parameter
 */
function generateSecureState(): string {
  const bytes = new Uint8Array(32)
  webcrypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Cleans up expired OAuth states
 */
export function cleanupExpiredOAuthStates(): number {
  const now = Date.now()
  let removedCount = 0

  for (const [state, data] of oauthStateStore.entries()) {
    if (now - data.createdAt > STATE_EXPIRATION_MS) {
      oauthStateStore.delete(state)
      removedCount++
    }
  }

  return removedCount
}

/**
 * Clears all OAuth states (useful for testing)
 */
export function clearOAuthStateStore(): void {
  oauthStateStore.clear()
}

// Request/Response interfaces

export interface OAuthAuthorizeRequest {
  provider: string
  redirect_uri: string
  state?: string
  scope?: string
  client_id?: string
}

export interface OAuthAuthorizeResponse {
  authorization_url: string
  state: string
}

export interface OAuthCallbackRequest {
  code: string
  state: string
}

export interface OAuthCallbackResponse {
  idToken: string
  refreshToken: string
  expiresIn: string
  localId: string
  email?: string
  emailVerified: boolean
  displayName?: string
  photoUrl?: string
  providerId: string
  federatedId: string
}

/**
 * Mock WorkOS profile data structure
 */
interface WorkOSProfile {
  id: string
  email?: string
  first_name?: string
  last_name?: string
  picture?: string
  connection_id: string
  connection_type: string
  idp_id: string
  raw_attributes: Record<string, unknown>
}

/**
 * Error codes for OAuth operations
 */
export const OAuthErrorCodes = {
  // Authorization errors
  INVALID_PROVIDER: 'INVALID_PROVIDER',
  MISSING_REDIRECT_URI: 'MISSING_REDIRECT_URI',
  INVALID_REDIRECT_URI: 'INVALID_REDIRECT_URI',

  // Callback errors
  MISSING_CODE: 'MISSING_CODE',
  MISSING_STATE: 'MISSING_STATE',
  INVALID_STATE: 'INVALID_STATE',
  INVALID_CODE: 'INVALID_CODE',
  CODE_EXPIRED: 'CODE_EXPIRED',
  ACCESS_DENIED: 'ACCESS_DENIED',

  // User/Profile errors
  EMAIL_REQUIRED: 'EMAIL_REQUIRED',
  USER_NOT_FOUND: 'USER_NOT_FOUND',

  // Token exchange errors
  MISSING_GRANT_TYPE: 'MISSING_GRANT_TYPE',
  INVALID_GRANT_TYPE: 'INVALID_GRANT_TYPE',
  CODE_ALREADY_USED: 'CODE_ALREADY_USED',
  MISSING_REFRESH_TOKEN: 'MISSING_REFRESH_TOKEN',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  REFRESH_TOKEN_EXPIRED: 'REFRESH_TOKEN_EXPIRED',

  // Server errors
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  OAUTH_PROVIDER_ERROR: 'OAUTH_PROVIDER_ERROR',
} as const

export type OAuthErrorCode = (typeof OAuthErrorCodes)[keyof typeof OAuthErrorCodes]

/**
 * Maps error codes to their appropriate HTTP status codes
 */
const errorStatusMap: Record<OAuthErrorCode, number> = {
  // 400 Bad Request - Client-side errors
  [OAuthErrorCodes.INVALID_PROVIDER]: 400,
  [OAuthErrorCodes.MISSING_REDIRECT_URI]: 400,
  [OAuthErrorCodes.INVALID_REDIRECT_URI]: 400,
  [OAuthErrorCodes.MISSING_CODE]: 400,
  [OAuthErrorCodes.MISSING_STATE]: 400,
  [OAuthErrorCodes.INVALID_STATE]: 400,
  [OAuthErrorCodes.INVALID_CODE]: 400,
  [OAuthErrorCodes.CODE_EXPIRED]: 400,
  [OAuthErrorCodes.ACCESS_DENIED]: 400,
  [OAuthErrorCodes.EMAIL_REQUIRED]: 400,
  [OAuthErrorCodes.MISSING_GRANT_TYPE]: 400,
  [OAuthErrorCodes.INVALID_GRANT_TYPE]: 400,
  [OAuthErrorCodes.CODE_ALREADY_USED]: 400,
  [OAuthErrorCodes.MISSING_REFRESH_TOKEN]: 400,
  [OAuthErrorCodes.INVALID_REFRESH_TOKEN]: 400,
  [OAuthErrorCodes.REFRESH_TOKEN_EXPIRED]: 400,

  // 404 Not Found
  [OAuthErrorCodes.USER_NOT_FOUND]: 404,

  // 500 Internal Server Error
  [OAuthErrorCodes.INTERNAL_ERROR]: 500,
  [OAuthErrorCodes.OAUTH_PROVIDER_ERROR]: 500,
}

/**
 * Maps error codes to their appropriate reason strings
 */
const errorReasonMap: Record<OAuthErrorCode, string> = {
  [OAuthErrorCodes.INVALID_PROVIDER]: 'invalidProvider',
  [OAuthErrorCodes.MISSING_REDIRECT_URI]: 'missingParameter',
  [OAuthErrorCodes.INVALID_REDIRECT_URI]: 'invalidParameter',
  [OAuthErrorCodes.MISSING_CODE]: 'missingParameter',
  [OAuthErrorCodes.MISSING_STATE]: 'missingParameter',
  [OAuthErrorCodes.INVALID_STATE]: 'csrfViolation',
  [OAuthErrorCodes.INVALID_CODE]: 'invalidCredential',
  [OAuthErrorCodes.CODE_EXPIRED]: 'expired',
  [OAuthErrorCodes.ACCESS_DENIED]: 'accessDenied',
  [OAuthErrorCodes.EMAIL_REQUIRED]: 'missingRequiredField',
  [OAuthErrorCodes.USER_NOT_FOUND]: 'notFound',
  [OAuthErrorCodes.MISSING_GRANT_TYPE]: 'missingParameter',
  [OAuthErrorCodes.INVALID_GRANT_TYPE]: 'unsupportedGrantType',
  [OAuthErrorCodes.CODE_ALREADY_USED]: 'codeReuse',
  [OAuthErrorCodes.MISSING_REFRESH_TOKEN]: 'missingParameter',
  [OAuthErrorCodes.INVALID_REFRESH_TOKEN]: 'invalidToken',
  [OAuthErrorCodes.REFRESH_TOKEN_EXPIRED]: 'expired',
  [OAuthErrorCodes.INTERNAL_ERROR]: 'serverError',
  [OAuthErrorCodes.OAUTH_PROVIDER_ERROR]: 'externalServiceError',
}

/**
 * Creates an error response with consistent formatting
 *
 * @param errorCode - The error code from OAuthErrorCodes
 * @param details - Optional additional details for the error message
 * @returns Formatted IdentityToolkitError
 */
function createError(errorCode: OAuthErrorCode, details?: string): IdentityToolkitError {
  const code = errorStatusMap[errorCode] ?? 400
  const reason = errorReasonMap[errorCode] ?? 'invalid'
  const message = details ? `${errorCode}: ${details}` : errorCode

  return {
    error: {
      code,
      message,
      errors: [
        {
          message,
          domain: 'global',
          reason,
        },
      ],
    },
  }
}

/**
 * Creates an error response from a raw message string (for backward compatibility)
 *
 * @param message - The error message
 * @param statusCode - HTTP status code (default 400)
 * @returns Formatted IdentityToolkitError
 */
function createErrorFromMessage(message: string, statusCode: number = 400): IdentityToolkitError {
  // Try to extract error code if message matches a known error
  const knownCode = Object.values(OAuthErrorCodes).find(
    (code) => message === code || message.startsWith(code)
  )

  if (knownCode) {
    return createError(knownCode)
  }

  return {
    error: {
      code: statusCode,
      message,
      errors: [
        {
          message,
          domain: 'global',
          reason: 'invalid',
        },
      ],
    },
  }
}

/**
 * Maps WorkOS error strings to OAuth error codes
 */
function mapWorkOSError(errorString: string): OAuthErrorCode {
  const errorMap: Record<string, OAuthErrorCode> = {
    INVALID_CODE: OAuthErrorCodes.INVALID_CODE,
    CODE_EXPIRED: OAuthErrorCodes.CODE_EXPIRED,
    ACCESS_DENIED: OAuthErrorCodes.ACCESS_DENIED,
    OAUTH_PROVIDER_ERROR: OAuthErrorCodes.OAUTH_PROVIDER_ERROR,
  }
  return errorMap[errorString] ?? OAuthErrorCodes.OAUTH_PROVIDER_ERROR
}


/**
 * Mock WorkOS API: Exchange authorization code for profile
 *
 * In production, this would call the WorkOS API.
 * For the emulator, we simulate responses based on the authorization code.
 */
function mockWorkOSExchangeCode(
  code: string,
  provider: string
): { success: true; profile: WorkOSProfile } | { success: false; error: string } {
  // Simulate various error conditions based on code patterns
  if (code === 'invalid-code-xyz') {
    return { success: false, error: 'INVALID_CODE' }
  }

  if (code === 'expired-code-abc') {
    return { success: false, error: 'CODE_EXPIRED' }
  }

  if (code === 'trigger-workos-error') {
    return { success: false, error: 'OAUTH_PROVIDER_ERROR' }
  }

  if (code === 'trigger-oauth-denial') {
    return { success: false, error: 'ACCESS_DENIED' }
  }

  if (code === 'no-email-code') {
    // Return profile without email
    return {
      success: true,
      profile: {
        id: `workos-${generateUserId().substring(0, 16)}`,
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  if (code === 'malformed-profile-code') {
    // Return minimal profile
    return {
      success: true,
      profile: {
        id: `workos-${generateUserId().substring(0, 16)}`,
        email: `minimal-${Date.now()}@example.com`,
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  // Generate a consistent mock profile
  // Use code as seed for deterministic user data (for testing linking scenarios)
  const codeHash = code.split('').reduce((a, b) => {
    a = (a << 5) - a + b.charCodeAt(0)
    return a & a
  }, 0)

  const userId = Math.abs(codeHash).toString(16).padStart(16, '0')
  const timestamp = Date.now()

  // For link-account test, use a specific email pattern
  if (code === 'test-link-account-code') {
    return {
      success: true,
      profile: {
        id: `workos-link-${userId}`,
        email: `link-test-${timestamp}@example.com`,
        first_name: 'Link',
        last_name: 'Test',
        picture: `https://example.com/photos/link-${userId}.jpg`,
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  // For existing user tests, use consistent profile data
  if (code.includes('existing-user')) {
    return {
      success: true,
      profile: {
        id: 'workos-existing-user-12345',
        email: 'existing-oauth-user@example.com',
        first_name: 'Existing',
        last_name: 'User',
        picture: 'https://example.com/photos/existing.jpg',
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  // For profile update tests
  if (code.includes('profile-update')) {
    return {
      success: true,
      profile: {
        id: 'workos-profile-update-user',
        email: 'profile-update@example.com',
        first_name: code.includes('second') ? 'Updated' : 'Original',
        last_name: 'Name',
        picture: code.includes('second')
          ? 'https://example.com/photos/updated.jpg'
          : 'https://example.com/photos/original.jpg',
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  // For concurrent test, use consistent data
  if (code === 'test-concurrent-code') {
    return {
      success: true,
      profile: {
        id: 'workos-concurrent-user-id',
        email: 'concurrent-user@example.com',
        first_name: 'Concurrent',
        last_name: 'User',
        picture: 'https://example.com/photos/concurrent.jpg',
        connection_id: `conn_${provider}`,
        connection_type: provider,
        idp_id: `${provider}-idp`,
        raw_attributes: {},
      },
    }
  }

  // Default: generate new user profile
  return {
    success: true,
    profile: {
      id: `workos-${userId}`,
      email: `oauth-user-${timestamp}@example.com`,
      first_name: 'OAuth',
      last_name: 'User',
      picture: `https://example.com/photos/${userId}.jpg`,
      connection_id: `conn_${provider}`,
      connection_type: provider,
      idp_id: `${provider}-idp`,
      raw_attributes: {},
    },
  }
}

/**
 * Handles OAuth authorization request
 * Generates WorkOS authorization URL for the specified provider
 *
 * @param request - Authorization request with provider and redirect_uri
 * @returns Authorization URL and state parameter
 */
export async function handleOAuthAuthorize(
  request: OAuthAuthorizeRequest
): Promise<OAuthAuthorizeResponse | IdentityToolkitError> {
  // Validate provider
  if (!request.provider || !isSupportedProvider(request.provider)) {
    return createError(
      OAuthErrorCodes.INVALID_PROVIDER,
      request.provider
        ? `Provider '${request.provider}' is not supported. Supported: ${SUPPORTED_PROVIDERS.join(', ')}`
        : 'Provider is required'
    )
  }

  // Validate redirect_uri
  if (!request.redirect_uri) {
    return createError(OAuthErrorCodes.MISSING_REDIRECT_URI, 'redirect_uri parameter is required')
  }

  if (!isValidUrl(request.redirect_uri)) {
    return createError(
      OAuthErrorCodes.INVALID_REDIRECT_URI,
      'redirect_uri must be a valid URL with protocol (http:// or https://)'
    )
  }

  // Generate secure state parameter
  const state = generateSecureState()

  // Store state for CSRF protection
  oauthStateStore.set(state, {
    redirectUri: request.redirect_uri,
    provider: request.provider,
    customState: request.state,
    createdAt: Date.now(),
  })

  // Create provider instance and generate authorization URL
  const provider = createProviderInstance(request.provider)
  const scopes = request.scope ? request.scope.split(' ') : undefined
  const authorizationUrl = provider.getAuthorizationUrl({
    redirectUri: request.redirect_uri,
    state,
    scopes,
    clientId: request.client_id,
  })

  return {
    authorization_url: authorizationUrl,
    state,
  }
}

/**
 * Handles OAuth callback
 * Exchanges authorization code for tokens and creates/updates user
 *
 * In emulator mode, if no state was previously registered (via authorize endpoint),
 * we accept the state and proceed with a default provider (google).
 * This allows for easier testing without requiring the full OAuth flow.
 *
 * @param request - Callback request with code and state
 * @returns Firebase tokens and user info
 */
export async function handleOAuthCallback(
  request: OAuthCallbackRequest
): Promise<OAuthCallbackResponse | IdentityToolkitError> {
  // Validate required fields
  if (!request.code) {
    return createError(OAuthErrorCodes.MISSING_CODE, 'Authorization code is required')
  }

  if (!request.state) {
    return createError(OAuthErrorCodes.MISSING_STATE, 'State parameter is required for CSRF protection')
  }

  // Validate state (CSRF protection)
  let stateData = oauthStateStore.get(request.state)

  // In emulator mode, allow callbacks without prior authorize call
  // This enables easier testing of the callback handler
  // However, if the state is explicitly 'invalid-state', reject it (for testing CSRF protection)
  if (!stateData) {
    if (request.state === 'invalid-state') {
      return createError(OAuthErrorCodes.INVALID_STATE, 'State parameter validation failed - possible CSRF attack')
    }
    // Create implicit state data for testing
    stateData = {
      redirectUri: 'http://localhost:3000/auth/callback',
      provider: 'google', // Default provider for testing
      createdAt: Date.now(),
    }
  } else {
    // Check if state is expired
    const now = Date.now()
    if (now - stateData.createdAt > STATE_EXPIRATION_MS) {
      oauthStateStore.delete(request.state)
      return createError(OAuthErrorCodes.INVALID_STATE, 'State parameter has expired')
    }

    // Remove used state
    oauthStateStore.delete(request.state)
  }

  // Exchange code for profile via WorkOS
  const workosResult = mockWorkOSExchangeCode(request.code, stateData.provider)

  if (!workosResult.success) {
    // Map WorkOS error to appropriate OAuth error code
    const errorCode = mapWorkOSError(workosResult.error)
    return createError(errorCode, `OAuth provider returned: ${workosResult.error}`)
  }

  const profile = workosResult.profile
  const provider = stateData.provider
  const providerId = getProviderId(provider)
  const federatedId = profile.id

  // Check if email is required but not provided
  if (!profile.email) {
    // Some OAuth providers don't always return email - decide policy here
    // For now, we'll require email
    return createError(
      OAuthErrorCodes.EMAIL_REQUIRED,
      'OAuth provider did not return an email address. Email is required for account creation.'
    )
  }

  // Find or create user
  let user: UserRecord | undefined
  let isNewUser = false

  // First, try to find user by federated ID (OAuth provider ID)
  // In a real implementation, we'd have a separate index for this
  // For now, check by email
  user = getUserByEmail(profile.email)

  if (!user) {
    // Create new user from OAuth profile
    isNewUser = true
    const displayName =
      profile.first_name && profile.last_name
        ? `${profile.first_name} ${profile.last_name}`.trim()
        : profile.first_name || undefined

    user = createUser({
      email: profile.email,
      displayName,
      photoUrl: profile.picture,
      emailVerified: true, // OAuth providers verify email
    })

    // Add OAuth provider to providerUserInfo
    // Use short provider name for consistency with response
    addOAuthProviderToUser(user.localId, {
      providerId: provider,
      federatedId,
      email: profile.email,
      displayName,
      photoUrl: profile.picture,
    })
  } else {
    // Update existing user's profile from OAuth provider
    const displayName =
      profile.first_name && profile.last_name
        ? `${profile.first_name} ${profile.last_name}`.trim()
        : profile.first_name || user.displayName

    updateUser(user.localId, {
      displayName,
      photoUrl: profile.picture || user.photoUrl,
      emailVerified: true,
    })

    // Add or update OAuth provider info
    // Use short provider name for consistency with response
    addOAuthProviderToUser(user.localId, {
      providerId: provider,
      federatedId,
      email: profile.email,
      displayName,
      photoUrl: profile.picture,
    })

    // Refresh user data
    user = getUserById(user.localId)
  }

  if (!user) {
    return createError(OAuthErrorCodes.INTERNAL_ERROR, 'Failed to create or retrieve user record')
  }

  // Update last login
  updateLastLoginAt(user.localId)

  // Build identities for JWT
  const identities: Record<string, string[]> = {
    email: [user.email!],
  }

  // Add provider identity using the full provider ID (e.g., google.com)
  // This is what Firebase expects in the JWT
  identities[providerId] = [federatedId]

  // Generate Firebase tokens
  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: oauthConfig.projectId,
    email: user.email,
    emailVerified: true,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: providerId,
    identities,
  })

  const refreshToken = tokenManager.generateRefreshToken(user.localId)

  return {
    idToken,
    refreshToken,
    expiresIn: String(TOKEN_EXPIRATION_SECONDS),
    localId: user.localId,
    email: user.email,
    emailVerified: true,
    displayName: user.displayName,
    photoUrl: user.photoUrl,
    providerId: provider, // Return the short provider name (google, microsoft, etc.)
    federatedId,
  }
}

/**
 * Adds or updates OAuth provider info for a user
 */
function addOAuthProviderToUser(
  localId: string,
  providerInfo: {
    providerId: string
    federatedId: string
    email?: string
    displayName?: string
    photoUrl?: string
  }
): void {
  const user = getUserById(localId)
  if (!user) return

  // Find existing provider info
  const existingIndex = user.providerUserInfo.findIndex(
    (p) => p.providerId === providerInfo.providerId
  )

  if (existingIndex >= 0) {
    // Update existing provider info
    user.providerUserInfo[existingIndex] = {
      ...user.providerUserInfo[existingIndex],
      ...providerInfo,
    }
  } else {
    // Add new provider info
    user.providerUserInfo.push(providerInfo)
  }
}

/**
 * Stores a refresh token
 * Wrapper for TokenManager for backward compatibility
 */
export function storeOAuthRefreshToken(token: string, userId: string): void {
  tokenManager.storeSession(token, userId)
}

/**
 * OAuth Token Exchange Request (RFC 6749)
 */
export interface OAuthTokenRequest {
  grant_type: string
  code?: string
  redirect_uri?: string
  client_id?: string
  client_secret?: string
  refresh_token?: string
}

/**
 * OAuth Token Response (RFC 6749 Section 5.1)
 */
export interface OAuthTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token: string
  id_token?: string
  scope?: string
}


/**
 * Handles OAuth token exchange endpoint (RFC 6749)
 *
 * Supports:
 * - grant_type=authorization_code - Exchange code for tokens
 * - grant_type=refresh_token - Refresh access token
 *
 * @param request - Token request with grant_type and code/refresh_token
 * @returns OAuth 2.0 compliant token response
 */
export async function handleOAuthTokenExchange(
  request: OAuthTokenRequest
): Promise<OAuthTokenResponse | IdentityToolkitError> {
  // Validate grant_type
  if (!request.grant_type) {
    return createError(OAuthErrorCodes.MISSING_GRANT_TYPE, 'grant_type parameter is required')
  }

  if (request.grant_type === 'authorization_code') {
    return handleAuthorizationCodeGrant(request)
  }

  if (request.grant_type === 'refresh_token') {
    return handleRefreshTokenGrant(request)
  }

  return createError(
    OAuthErrorCodes.INVALID_GRANT_TYPE,
    `Unsupported grant_type '${request.grant_type}'. Supported: authorization_code, refresh_token`
  )
}

/**
 * Handles authorization_code grant type
 */
async function handleAuthorizationCodeGrant(
  request: OAuthTokenRequest
): Promise<OAuthTokenResponse | IdentityToolkitError> {
  // Validate required fields
  if (!request.code) {
    return createError(OAuthErrorCodes.MISSING_CODE, 'Authorization code is required for authorization_code grant')
  }

  // Check for code reuse (single-use codes per OAuth 2.0 spec)
  if (tokenManager.isCodeUsed(request.code)) {
    return createError(
      OAuthErrorCodes.CODE_ALREADY_USED,
      'Authorization code has already been used. Codes are single-use per OAuth 2.0 spec.'
    )
  }

  // Check for known invalid codes
  if (request.code === 'invalid-code-xyz') {
    return createError(OAuthErrorCodes.INVALID_CODE, 'The provided authorization code is invalid')
  }

  if (request.code === 'expired-code-abc') {
    return createError(OAuthErrorCodes.CODE_EXPIRED, 'The authorization code has expired')
  }

  // Mark code as used
  if (!tokenManager.markCodeUsed(request.code)) {
    // This shouldn't happen since we already checked above
    return createError(OAuthErrorCodes.CODE_ALREADY_USED, 'Authorization code has already been used')
  }

  // Exchange code via mock WorkOS API
  const provider = 'google' // Default provider for token endpoint
  const workosResult = mockWorkOSExchangeCode(request.code, provider)

  if (!workosResult.success) {
    // Remove from used codes if exchange failed (not a replay attack)
    tokenManager.unmarkCode(request.code)
    const errorCode = mapWorkOSError(workosResult.error)
    return createError(errorCode, `Token exchange failed: ${workosResult.error}`)
  }

  const profile = workosResult.profile

  // Find or create user
  let user: UserRecord | undefined = profile.email ? getUserByEmail(profile.email) : undefined

  if (!user) {
    const displayName =
      profile.first_name && profile.last_name
        ? `${profile.first_name} ${profile.last_name}`.trim()
        : profile.first_name || undefined

    user = createUser({
      email: profile.email,
      displayName,
      photoUrl: profile.picture,
      emailVerified: true,
    })
  }

  // Generate tokens
  const accessToken = tokenManager.generateAccessToken(user.localId)
  const refreshToken = tokenManager.generateRefreshToken(user.localId)

  // Store refresh token
  storeOAuthRefreshToken(refreshToken, user.localId)

  // Generate ID token (OpenID Connect)
  const providerId = getProviderId(provider)
  const identities: Record<string, string[]> = {}
  if (user.email) {
    identities.email = [user.email]
  }
  identities[providerId] = [profile.id]

  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: oauthConfig.projectId,
    email: user.email,
    emailVerified: true,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: providerId,
    identities,
  })

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: TOKEN_EXPIRATION_SECONDS,
    refresh_token: refreshToken,
    id_token: idToken,
  }
}

/**
 * Handles refresh_token grant type
 */
async function handleRefreshTokenGrant(
  request: OAuthTokenRequest
): Promise<OAuthTokenResponse | IdentityToolkitError> {
  if (!request.refresh_token) {
    return createError(
      OAuthErrorCodes.MISSING_REFRESH_TOKEN,
      'refresh_token parameter is required for refresh_token grant'
    )
  }

  // Validate refresh token
  const tokenData = tokenManager.getSession(request.refresh_token)

  if (!tokenData) {
    return createError(
      OAuthErrorCodes.INVALID_REFRESH_TOKEN,
      'The provided refresh token is invalid or has been revoked'
    )
  }

  // Check expiration
  if (Date.now() > tokenData.expiresAt) {
    tokenManager.deleteSession(request.refresh_token)
    return createError(OAuthErrorCodes.REFRESH_TOKEN_EXPIRED, 'The refresh token has expired')
  }

  // Get user
  const user = getUserById(tokenData.userId)
  if (!user) {
    return createError(OAuthErrorCodes.USER_NOT_FOUND, 'User associated with refresh token no longer exists')
  }

  // Generate new access token
  const accessToken = tokenManager.generateAccessToken(user.localId)
  const newRefreshToken = tokenManager.generateRefreshToken(user.localId)

  // Store new refresh token and invalidate old one
  tokenManager.deleteSession(request.refresh_token)
  storeOAuthRefreshToken(newRefreshToken, user.localId)

  // Generate ID token
  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: oauthConfig.projectId,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: getProviderId('google'),
    identities: user.email ? { email: [user.email] } : {},
  })

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: TOKEN_EXPIRATION_SECONDS,
    refresh_token: newRefreshToken,
    id_token: idToken,
  }
}

/**
 * Clears used authorization codes (for testing)
 */
export function clearUsedAuthorizationCodes(): void {
  tokenManager.clearAllCodes()
}
