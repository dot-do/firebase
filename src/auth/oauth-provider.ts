/**
 * OAuth Provider Abstraction Layer
 *
 * This module provides a provider abstraction layer for OAuth integrations.
 * It defines interfaces for OAuth providers and includes implementations for
 * supported providers like WorkOS.
 *
 * Issue: firebase-o2eq - REFACTOR: oauth.do - Add provider abstraction layer
 */

// ============================================================================
// Core Interfaces
// ============================================================================

/**
 * Parameters for OAuth authorization URL generation
 */
export interface AuthParams {
  /** OAuth redirect URI where the provider will send the callback */
  redirectUri: string

  /** CSRF protection state parameter */
  state: string

  /** Optional OAuth scopes to request */
  scopes?: string[]

  /** Optional client ID (if different from provider default) */
  clientId?: string
}

/**
 * OAuth token response from provider
 */
export interface TokenResponse {
  /** Access token for API calls */
  accessToken: string

  /** Refresh token for obtaining new access tokens (optional) */
  refreshToken?: string

  /** Token expiration time in seconds */
  expiresIn: number

  /** Token type (typically "Bearer") */
  tokenType: string

  /** ID token for OpenID Connect flows (optional) */
  idToken?: string
}

/**
 * User profile data from OAuth provider
 */
export interface UserProfile {
  /** Unique user ID from the OAuth provider */
  id: string

  /** User's email address (optional, but typically required) */
  email?: string

  /** User's display name (optional) */
  name?: string

  /** User's first name (optional) */
  firstName?: string

  /** User's last name (optional) */
  lastName?: string

  /** User's profile picture URL (optional) */
  picture?: string

  /** Whether the email is verified by the provider */
  emailVerified?: boolean

  /** Raw attributes from the provider (provider-specific) */
  rawAttributes?: Record<string, unknown>
}

// ============================================================================
// Provider Interface
// ============================================================================

/**
 * OAuth Provider interface
 *
 * Defines the contract for OAuth provider implementations.
 * Each provider must implement methods for:
 * - Generating authorization URLs
 * - Exchanging authorization codes for tokens
 * - Fetching user profiles
 * - Optionally refreshing tokens
 */
export interface OAuthProvider {
  /** Provider name (e.g., "google", "microsoft", "workos") */
  name: string

  /**
   * Generates the OAuth authorization URL
   *
   * @param params - Authorization parameters
   * @returns Authorization URL string
   */
  getAuthorizationUrl(params: AuthParams): string

  /**
   * Exchanges authorization code for tokens
   *
   * @param code - Authorization code from OAuth callback
   * @returns Token response with access token and metadata
   */
  exchangeCode(code: string): Promise<TokenResponse>

  /**
   * Fetches user profile using access token
   *
   * @param accessToken - Access token from token exchange
   * @returns User profile data
   */
  getUserProfile(accessToken: string): Promise<UserProfile>

  /**
   * Refreshes access token using refresh token (optional)
   *
   * @param refreshToken - Refresh token from previous token exchange
   * @returns New token response
   */
  refreshToken?(refreshToken: string): Promise<TokenResponse>
}

// ============================================================================
// WorkOS Provider Implementation
// ============================================================================

/**
 * WorkOS OAuth Provider Configuration
 */
export interface WorkOSProviderConfig {
  /** WorkOS authorization endpoint URL */
  authorizationEndpoint: string

  /** WorkOS token endpoint URL */
  tokenEndpoint: string

  /** WorkOS client ID (optional for emulator) */
  clientId?: string

  /** WorkOS client secret (optional for emulator) */
  clientSecret?: string

  /** OAuth provider name (google, microsoft, etc.) */
  provider: string
}

/**
 * WorkOS OAuth Provider Implementation
 *
 * Implements OAuth flow using WorkOS as the identity provider.
 * In emulator mode, this uses mock responses for testing.
 */
export class WorkOSProvider implements OAuthProvider {
  readonly name = 'workos'

  constructor(private config: WorkOSProviderConfig) {}

  /**
   * Generates WorkOS authorization URL
   */
  getAuthorizationUrl(params: AuthParams): string {
    const url = new URL(this.config.authorizationEndpoint)

    // Required parameters
    url.searchParams.set('provider', this.config.provider)
    url.searchParams.set('redirect_uri', params.redirectUri)
    url.searchParams.set('state', params.state)

    // Optional parameters
    if (params.scopes && params.scopes.length > 0) {
      url.searchParams.set('scope', params.scopes.join(' '))
    }

    // Client ID (use provided or config default)
    const clientId = params.clientId || this.config.clientId
    if (clientId) {
      url.searchParams.set('client_id', clientId)
    }

    return url.toString()
  }

  /**
   * Exchanges authorization code for tokens via WorkOS
   *
   * In emulator mode, this uses mock responses.
   * In production, this would call the WorkOS API.
   */
  async exchangeCode(code: string): Promise<TokenResponse> {
    // In emulator mode, we don't actually call WorkOS API
    // This is handled by the mock in oauth.ts
    // For production, this would make an actual HTTP request to WorkOS

    // Mock token response for emulator
    return {
      accessToken: this.generateMockToken(),
      refreshToken: this.generateMockToken(),
      expiresIn: 3600,
      tokenType: 'Bearer',
      idToken: this.generateMockToken(),
    }
  }

  /**
   * Fetches user profile from WorkOS
   *
   * In emulator mode, this uses mock profiles.
   * In production, this would call the WorkOS API.
   */
  async getUserProfile(accessToken: string): Promise<UserProfile> {
    // In emulator mode, we don't actually call WorkOS API
    // This is handled by the mock in oauth.ts
    // For production, this would make an actual HTTP request to WorkOS

    // Mock profile for emulator
    return {
      id: `workos-${Date.now()}`,
      email: `user-${Date.now()}@example.com`,
      name: 'Test User',
      firstName: 'Test',
      lastName: 'User',
      emailVerified: true,
    }
  }

  /**
   * Refreshes access token using refresh token
   */
  async refreshToken(refreshToken: string): Promise<TokenResponse> {
    // In emulator mode, we generate new mock tokens
    // For production, this would call the WorkOS API

    return {
      accessToken: this.generateMockToken(),
      refreshToken: this.generateMockToken(),
      expiresIn: 3600,
      tokenType: 'Bearer',
      idToken: this.generateMockToken(),
    }
  }

  /**
   * Generates a mock token for emulator mode
   */
  private generateMockToken(): string {
    const bytes = new Uint8Array(32)
    // Use crypto.getRandomValues for browser/Node compatibility
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes)
    } else {
      // Fallback for older environments
      const { webcrypto } = require('crypto')
      webcrypto.getRandomValues(bytes)
    }
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
}

// ============================================================================
// Provider Factory
// ============================================================================

/**
 * Creates an OAuth provider instance
 *
 * @param providerType - Type of provider to create
 * @param config - Provider-specific configuration
 * @returns OAuth provider instance
 */
export function createOAuthProvider(
  providerType: 'workos',
  config: WorkOSProviderConfig
): OAuthProvider {
  switch (providerType) {
    case 'workos':
      return new WorkOSProvider(config)
    default:
      throw new Error(`Unsupported OAuth provider: ${providerType}`)
  }
}
