import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  handleOAuthAuthorize,
  clearOAuthStateStore,
  type OAuthAuthorizeRequest,
  type OAuthAuthorizeResponse,
} from '../../src/auth/oauth.js'

/**
 * WorkOS OAuth Flow Integration Tests
 *
 * RED TESTS: These tests verify OAuth callback handling, token exchange,
 * and user session creation from WorkOS OAuth providers.
 *
 * Issue: firebase-5ux, firebase-2wod
 * Blocks: firebase-bbk (GREEN: Implement WorkOS OAuth callback handler)
 *
 * OAuth Flow:
 * 1. User initiates OAuth flow by visiting /auth/oauth/authorize endpoint
 * 2. User is redirected to WorkOS authorization URL
 * 3. WorkOS redirects back to /auth/oauth/callback with authorization code
 * 4. Backend exchanges code for tokens via WorkOS API
 * 5. Backend creates/updates user from OAuth profile
 * 6. Backend creates Firebase session tokens
 */

const BASE_URL = process.env.FIREBASE_AUTH_EMULATOR_HOST
  ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`
  : 'http://localhost:9099/identitytoolkit.googleapis.com/v1'

const OAUTH_BASE_URL = process.env.FIREBASE_AUTH_EMULATOR_HOST
  ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/auth.do/oauth`
  : 'http://localhost:9099/auth.do/oauth'

const API_KEY = process.env.FIREBASE_API_KEY || 'test-api-key'

interface OAuthAuthorizeRequest {
  provider: string
  redirect_uri: string
  state?: string
  scope?: string
}

interface OAuthAuthorizeResponse {
  authorization_url: string
  state: string
}

interface OAuthCallbackRequest {
  code: string
  state: string
}

interface OAuthCallbackResponse {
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

interface ErrorResponse {
  error: {
    code: number
    message: string
    errors?: Array<{
      message: string
      domain: string
      reason: string
    }>
  }
}

interface LookupResponse {
  kind: string
  users: Array<{
    localId: string
    email: string
    emailVerified: boolean
    displayName?: string
    photoUrl?: string
    providerUserInfo: Array<{
      providerId: string
      federatedId?: string
      email?: string
      displayName?: string
      photoUrl?: string
    }>
  }>
}

function generateTestEmail(): string {
  return `oauth-test-${Date.now()}-${Math.random().toString(36).substring(7)}@example.com`
}

/**
 * Unit Tests for OAuth Authorization URL Generation (oauth.do)
 *
 * Issue: firebase-2wod
 *
 * RED TDD: These tests verify the handleOAuthAuthorize function which generates
 * OAuth authorization URLs compatible with WorkOS/oauth.do providers.
 *
 * oauth.do is a convenience wrapper around WorkOS AuthKit that provides:
 * - Simplified OAuth flow initiation
 * - State parameter generation for CSRF protection
 * - Support for multiple OAuth providers (Google, GitHub, Microsoft, etc.)
 */
describe('OAuth Authorization URL Generation (oauth.do) - firebase-2wod', () => {
  beforeEach(() => {
    clearOAuthStateStore()
  })

  describe('Required Parameters (client_id, redirect_uri, scope)', () => {
    it('should generate auth URL with client_id parameter', async () => {
      // RED TEST: The current implementation does not support client_id parameter
      // oauth.do should pass client_id to WorkOS authorization URL
      const request = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        client_id: 'test-client-id-12345',
        scope: 'openid email profile',
      } as OAuthAuthorizeRequest

      const result = await handleOAuthAuthorize(request)

      // Should not be an error
      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      // URL should include client_id parameter
      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('client_id')).toBe('test-client-id-12345')
    })

    it('should generate auth URL with redirect_uri parameter', async () => {
      const redirectUri = 'https://myapp.com/oauth/callback'
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: redirectUri,
        scope: 'openid email',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      // redirect_uri should be URL-encoded in the authorization URL
      expect(url.searchParams.get('redirect_uri')).toBe(redirectUri)
    })

    it('should generate auth URL with scope parameter', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        scope: 'openid email profile offline_access',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('scope')).toBe('openid email profile offline_access')
    })

    it('should generate auth URL with all required parameters combined', async () => {
      // RED TEST: client_id is not currently supported
      const request = {
        provider: 'google',
        redirect_uri: 'https://app.example.com/callback',
        client_id: 'my-oauth-client',
        scope: 'openid email profile',
      } as OAuthAuthorizeRequest

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('client_id')).toBe('my-oauth-client')
      expect(url.searchParams.get('redirect_uri')).toBe('https://app.example.com/callback')
      expect(url.searchParams.get('scope')).toBe('openid email profile')
      expect(url.searchParams.get('provider')).toBe('google')
      expect(url.searchParams.get('state')).toBeTruthy()
    })
  })

  describe('State Parameter Generation for CSRF Protection', () => {
    it('should generate a secure state parameter automatically', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      expect(result).toHaveProperty('state')
      const response = result as OAuthAuthorizeResponse

      // State should be a long, cryptographically random string
      expect(response.state.length).toBeGreaterThanOrEqual(32)
      // State should be hex-encoded (64 chars for 32 bytes)
      expect(response.state).toMatch(/^[a-f0-9]+$/)
    })

    it('should include state parameter in the authorization URL', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'github',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('state')).toBe(response.state)
    })

    it('should generate unique state parameters for each request', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result1 = await handleOAuthAuthorize(request)
      const result2 = await handleOAuthAuthorize(request)
      const result3 = await handleOAuthAuthorize(request)

      const response1 = result1 as OAuthAuthorizeResponse
      const response2 = result2 as OAuthAuthorizeResponse
      const response3 = result3 as OAuthAuthorizeResponse

      // All states should be unique
      expect(response1.state).not.toBe(response2.state)
      expect(response2.state).not.toBe(response3.state)
      expect(response1.state).not.toBe(response3.state)
    })

    it('should preserve custom state parameter if provided', async () => {
      const customState = 'my-custom-csrf-token-abc123'
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        state: customState,
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      // The returned state should be the secure one (not custom)
      // but custom state should be stored for later retrieval
      expect(response.state).toBeTruthy()
      expect(response.state.length).toBeGreaterThanOrEqual(32)
    })

    it('should use cryptographically secure random values for state', async () => {
      const states: string[] = []

      // Generate 10 states and verify they're all unique
      for (let i = 0; i < 10; i++) {
        const request: OAuthAuthorizeRequest = {
          provider: 'google',
          redirect_uri: 'http://localhost:3000/auth/callback',
        }
        const result = await handleOAuthAuthorize(request)
        const response = result as OAuthAuthorizeResponse
        states.push(response.state)
      }

      // All states should be unique
      const uniqueStates = new Set(states)
      expect(uniqueStates.size).toBe(10)

      // Each state should be 64 hex characters (32 bytes)
      states.forEach((state) => {
        expect(state.length).toBe(64)
        expect(state).toMatch(/^[a-f0-9]{64}$/)
      })
    })
  })

  describe('OAuth Provider Support (Google, GitHub, etc. via oauth.do/WorkOS)', () => {
    it('should generate authorization URL for Google provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      expect(response.authorization_url).toContain('provider=google')
      expect(response.authorization_url).toMatch(/^https:\/\/api\.workos\.com/)
    })

    it('should generate authorization URL for GitHub provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'github',
        redirect_uri: 'http://localhost:3000/auth/callback',
        scope: 'user:email read:user',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      expect(response.authorization_url).toContain('provider=github')
      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('scope')).toBe('user:email read:user')
    })

    it('should generate authorization URL for Microsoft provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'microsoft',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      expect(response.authorization_url).toContain('provider=microsoft')
    })

    it('should generate authorization URL for Apple provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'apple',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      expect(response.authorization_url).toContain('provider=apple')
    })

    it('should generate authorization URL for Okta provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'okta',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      expect(response.authorization_url).toContain('provider=okta')
    })

    it('should return error for unsupported OAuth provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'linkedin',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('error')
      expect((result as any).error.message).toMatch(/INVALID_PROVIDER/)
    })

    it('should return error for empty provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: '',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('error')
      expect((result as any).error.message).toMatch(/INVALID_PROVIDER/)
    })
  })

  describe('URL Encoding of Parameters', () => {
    it('should properly URL-encode redirect_uri with query parameters', async () => {
      const redirectUri = 'https://app.example.com/callback?mode=oauth&session=abc123'
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: redirectUri,
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      // Verify URL is properly constructed
      const url = new URL(response.authorization_url)
      // The redirect_uri should be decoded back to original
      expect(url.searchParams.get('redirect_uri')).toBe(redirectUri)

      // The raw URL should contain encoded characters
      expect(response.authorization_url).toContain(encodeURIComponent('?'))
      expect(response.authorization_url).toContain(encodeURIComponent('&'))
    })

    it('should properly URL-encode scope with spaces', async () => {
      const scope = 'openid email profile offline_access'
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        scope: scope,
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('scope')).toBe(scope)
    })

    it('should handle redirect_uri with port numbers', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:8080/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:8080/callback')
    })

    it('should handle redirect_uri with path segments', async () => {
      const redirectUri = 'https://example.com/api/v1/auth/callback'
      const request: OAuthAuthorizeRequest = {
        provider: 'github',
        redirect_uri: redirectUri,
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      const url = new URL(response.authorization_url)
      expect(url.searchParams.get('redirect_uri')).toBe(redirectUri)
    })

    it('should generate valid URL that can be safely used for redirection', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'https://myapp.example.com/oauth2/callback?source=web&lang=en-US',
        scope: 'openid email profile',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
      const response = result as OAuthAuthorizeResponse

      // The authorization URL should be a valid, parseable URL
      const url = new URL(response.authorization_url)
      expect(url.protocol).toBe('https:')
      expect(url.host).toBe('api.workos.com')
      expect(url.pathname).toBe('/sso/authorize')

      // All parameters should be present and properly encoded
      expect(url.searchParams.has('provider')).toBe(true)
      expect(url.searchParams.has('redirect_uri')).toBe(true)
      expect(url.searchParams.has('state')).toBe(true)
    })
  })

  describe('Input Validation', () => {
    it('should return error for missing redirect_uri', async () => {
      const request = {
        provider: 'google',
      } as OAuthAuthorizeRequest

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('error')
      expect((result as any).error.message).toMatch(/MISSING_REDIRECT_URI/)
    })

    it('should return error for invalid redirect_uri format', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'not-a-valid-url',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('error')
      expect((result as any).error.message).toMatch(/INVALID_REDIRECT_URI/)
    })

    it('should return error for redirect_uri without protocol', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'example.com/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('error')
      expect((result as any).error.message).toMatch(/INVALID_REDIRECT_URI/)
    })

    it('should accept https redirect_uri', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'https://secure.example.com/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
    })

    it('should accept localhost redirect_uri for development', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/callback',
      }

      const result = await handleOAuthAuthorize(request)

      expect(result).toHaveProperty('authorization_url')
    })
  })
})

describe('WorkOS OAuth Flow Integration', () => {
  describe('GET /auth.do/oauth/authorize - OAuth initiation', () => {
    /**
     * RED TEST: OAuth authorization endpoint should generate authorization URL
     *
     * This endpoint initiates the OAuth flow by:
     * 1. Validating the provider (google, microsoft, okta, etc.)
     * 2. Generating a secure state parameter for CSRF protection
     * 3. Building the WorkOS authorization URL with proper parameters
     * 4. Returning the URL for client-side redirect
     */
    it('should generate WorkOS authorization URL for Google provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        scope: 'openid email profile',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthAuthorizeResponse

      expect(data).toHaveProperty('authorization_url')
      expect(data).toHaveProperty('state')
      expect(data.authorization_url).toMatch(/^https:\/\/api\.workos\.com\/sso\/authorize/)
      expect(data.authorization_url).toContain('provider=google')
      expect(data.authorization_url).toContain('redirect_uri=')
      expect(data.authorization_url).toContain('state=')
      expect(data.state).toBeTruthy()
      expect(data.state.length).toBeGreaterThan(20) // State should be cryptographically secure
    })

    it('should generate WorkOS authorization URL for Microsoft provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'microsoft',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthAuthorizeResponse

      expect(data.authorization_url).toContain('provider=microsoft')
    })

    it('should generate WorkOS authorization URL for Okta provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'okta',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthAuthorizeResponse

      expect(data.authorization_url).toContain('provider=okta')
    })

    it('should preserve custom state parameter if provided', async () => {
      const customState = 'my-custom-state-123'
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
        state: customState,
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthAuthorizeResponse

      // State should either be the custom state or include it
      expect(data.state).toBeTruthy()
      expect(data.authorization_url).toContain(`state=${encodeURIComponent(data.state)}`)
    })

    it('should return error for unsupported provider', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'invalid-provider',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/INVALID_PROVIDER|UNSUPPORTED_PROVIDER/)
    })

    it('should return error for missing redirect_uri', async () => {
      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider: 'google',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/MISSING_REDIRECT_URI|INVALID_REQUEST/)
    })

    it('should return error for invalid redirect_uri format', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'not-a-valid-url',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/INVALID_REDIRECT_URI/)
    })

    it('should return error for missing API key', async () => {
      const request: OAuthAuthorizeRequest = {
        provider: 'google',
        redirect_uri: 'http://localhost:3000/auth/callback',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/authorize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/API_KEY_INVALID|MISSING_API_KEY/)
    })
  })

  describe('POST /auth.do/oauth/callback - OAuth callback handling', () => {
    /**
     * RED TEST: OAuth callback endpoint should exchange code for tokens
     *
     * This endpoint handles the OAuth callback by:
     * 1. Validating the state parameter (CSRF protection)
     * 2. Exchanging the authorization code for tokens via WorkOS API
     * 3. Fetching user profile from WorkOS
     * 4. Creating or updating user in Firebase Auth
     * 5. Generating Firebase session tokens
     */
    it('should exchange authorization code for Firebase tokens', async () => {
      // Note: In real tests, we'd need to mock WorkOS API or use test credentials
      const request: OAuthCallbackRequest = {
        code: 'test-authorization-code-123',
        state: 'test-state-456',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      expect(data).toHaveProperty('idToken')
      expect(data).toHaveProperty('refreshToken')
      expect(data).toHaveProperty('expiresIn')
      expect(data).toHaveProperty('localId')
      expect(data).toHaveProperty('providerId')
      expect(data).toHaveProperty('federatedId')
      expect(data).toHaveProperty('emailVerified')

      expect(typeof data.idToken).toBe('string')
      expect(typeof data.refreshToken).toBe('string')
      expect(typeof data.localId).toBe('string')
      expect(data.idToken.length).toBeGreaterThan(0)
      expect(data.refreshToken.length).toBeGreaterThan(0)
      expect(data.localId.length).toBeGreaterThan(0)

      // Provider ID should be the OAuth provider (google, microsoft, etc.)
      expect(['google', 'microsoft', 'okta', 'github', 'apple']).toContain(data.providerId)

      // Federated ID should be the user's ID from the OAuth provider
      expect(data.federatedId).toBeTruthy()
    })

    it('should create new user from OAuth profile on first sign-in', async () => {
      const request: OAuthCallbackRequest = {
        code: 'test-new-user-code-789',
        state: 'test-state-abc',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      // Should have user profile data from OAuth provider
      expect(data.email).toBeTruthy()
      expect(data.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)

      // Email from OAuth provider should be verified
      expect(data.emailVerified).toBe(true)

      // Should have display name and photo from OAuth profile
      if (data.displayName) {
        expect(typeof data.displayName).toBe('string')
        expect(data.displayName.length).toBeGreaterThan(0)
      }

      if (data.photoUrl) {
        expect(typeof data.photoUrl).toBe('string')
        expect(data.photoUrl).toMatch(/^https?:\/\//)
      }

      // Verify user was created by looking them up
      const lookupResponse = await fetch(`${BASE_URL}/accounts:lookup?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          idToken: data.idToken,
        }),
      })

      expect(lookupResponse.status).toBe(200)
      const lookupData = (await lookupResponse.json()) as LookupResponse

      expect(lookupData.users.length).toBe(1)
      expect(lookupData.users[0].localId).toBe(data.localId)
      expect(lookupData.users[0].email).toBe(data.email)
      expect(lookupData.users[0].emailVerified).toBe(true)

      // User should have OAuth provider in providerUserInfo
      const oauthProvider = lookupData.users[0].providerUserInfo.find(
        (p) => p.providerId === data.providerId
      )
      expect(oauthProvider).toBeTruthy()
      expect(oauthProvider?.federatedId).toBe(data.federatedId)
      expect(oauthProvider?.email).toBe(data.email)
    })

    it('should sign in existing user with OAuth provider', async () => {
      // First OAuth sign-in to create user
      const firstRequest: OAuthCallbackRequest = {
        code: 'test-existing-user-code-first',
        state: 'test-state-first',
      }

      const firstResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(firstRequest),
      })

      expect(firstResponse.status).toBe(200)
      const firstData = (await firstResponse.json()) as OAuthCallbackResponse
      const userId = firstData.localId

      // Second OAuth sign-in with same user
      const secondRequest: OAuthCallbackRequest = {
        code: 'test-existing-user-code-second',
        state: 'test-state-second',
      }

      const secondResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(secondRequest),
      })

      expect(secondResponse.status).toBe(200)
      const secondData = (await secondResponse.json()) as OAuthCallbackResponse

      // Should return same user ID
      expect(secondData.localId).toBe(userId)

      // Should issue new tokens
      expect(secondData.idToken).not.toBe(firstData.idToken)
      expect(secondData.refreshToken).not.toBe(firstData.refreshToken)
    })

    it('should link OAuth provider to existing email/password account', async () => {
      // Create email/password account first
      const email = generateTestEmail()
      const signUpResponse = await fetch(`${BASE_URL}/accounts:signUp?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password: 'testPassword123!',
          returnSecureToken: true,
        }),
      })

      expect(signUpResponse.status).toBe(200)
      const signUpData = await signUpResponse.json()
      const userId = signUpData.localId

      // Now sign in with OAuth using same email
      // Note: This would require mocking WorkOS to return the same email
      const oauthRequest: OAuthCallbackRequest = {
        code: 'test-link-account-code',
        state: 'test-state-link',
      }

      const oauthResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(oauthRequest),
      })

      expect(oauthResponse.status).toBe(200)
      const oauthData = (await oauthResponse.json()) as OAuthCallbackResponse

      // Should link to existing user (same localId)
      // Or create new user depending on account linking policy
      expect(oauthData.localId).toBeTruthy()
      expect(oauthData.email).toBeTruthy()

      // Verify user has both providers
      const lookupResponse = await fetch(`${BASE_URL}/accounts:lookup?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          idToken: oauthData.idToken,
        }),
      })

      expect(lookupResponse.status).toBe(200)
      const lookupData = (await lookupResponse.json()) as LookupResponse

      // If account linking is enabled, should have both password and OAuth provider
      const user = lookupData.users[0]
      expect(user.providerUserInfo.length).toBeGreaterThanOrEqual(1)
    })

    it('should return error for invalid authorization code', async () => {
      const request: OAuthCallbackRequest = {
        code: 'invalid-code-xyz',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/INVALID_CODE|INVALID_AUTHORIZATION_CODE/)
    })

    it('should return error for expired authorization code', async () => {
      const request: OAuthCallbackRequest = {
        code: 'expired-code-abc',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/CODE_EXPIRED|EXPIRED_AUTHORIZATION_CODE/)
    })

    it('should return error for missing authorization code', async () => {
      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          state: 'test-state',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/MISSING_CODE|INVALID_REQUEST/)
    })

    it('should return error for invalid state parameter (CSRF protection)', async () => {
      const request: OAuthCallbackRequest = {
        code: 'valid-code',
        state: 'invalid-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/INVALID_STATE|CSRF_TOKEN_MISMATCH/)
    })

    it('should return error for missing state parameter', async () => {
      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: 'valid-code',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/MISSING_STATE|INVALID_REQUEST/)
    })

    it('should return error when WorkOS API fails', async () => {
      // This test simulates WorkOS API being down or returning an error
      const request: OAuthCallbackRequest = {
        code: 'trigger-workos-error',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(500)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/OAUTH_PROVIDER_ERROR|EXTERNAL_SERVICE_ERROR/)
    })
  })

  describe('OAuth token validation and JWT structure', () => {
    /**
     * RED TEST: OAuth-issued tokens should have proper structure
     *
     * Tokens issued after OAuth callback should:
     * 1. Be valid JWTs with proper structure
     * 2. Contain OAuth provider information in firebase.sign_in_provider
     * 3. Include OAuth identities in firebase.identities
     * 4. Have proper email_verified claim (always true for OAuth)
     */
    it('should issue JWT with OAuth provider in sign_in_provider claim', async () => {
      const request: OAuthCallbackRequest = {
        code: 'test-jwt-structure-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      // Decode JWT (without verification for testing)
      const parts = data.idToken.split('.')
      expect(parts.length).toBe(3)

      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      expect(payload).toHaveProperty('firebase')
      expect(payload.firebase).toHaveProperty('sign_in_provider')
      expect(['google.com', 'microsoft.com', 'oidc.okta', 'github.com']).toContain(
        payload.firebase.sign_in_provider
      )

      expect(payload).toHaveProperty('email_verified')
      expect(payload.email_verified).toBe(true)

      expect(payload).toHaveProperty('email')
      expect(payload).toHaveProperty('user_id')
      expect(payload.user_id).toBe(data.localId)
    })

    it('should include OAuth identities in JWT firebase.identities claim', async () => {
      const request: OAuthCallbackRequest = {
        code: 'test-identities-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      const parts = data.idToken.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      expect(payload.firebase).toHaveProperty('identities')
      expect(payload.firebase.identities).toHaveProperty('email')
      expect(Array.isArray(payload.firebase.identities.email)).toBe(true)

      // Should have OAuth provider identity
      const providerKey = `${data.providerId}.com`
      expect(payload.firebase.identities).toHaveProperty(providerKey)
      expect(Array.isArray(payload.firebase.identities[providerKey])).toBe(true)
      expect(payload.firebase.identities[providerKey]).toContain(data.federatedId)
    })

    it('should set email_verified to true for OAuth sign-ins', async () => {
      const request: OAuthCallbackRequest = {
        code: 'test-email-verified-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      // OAuth providers verify email, so emailVerified should always be true
      expect(data.emailVerified).toBe(true)

      // Verify in JWT as well
      const parts = data.idToken.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
      expect(payload.email_verified).toBe(true)
    })
  })

  describe('OAuth user profile synchronization', () => {
    /**
     * RED TEST: User profile should be updated from OAuth provider
     *
     * On each OAuth sign-in, the user's profile should be updated with:
     * 1. Latest email from OAuth provider
     * 2. Latest display name
     * 3. Latest photo URL
     * 4. Email verification status (always true)
     */
    it('should update user profile from OAuth provider on each sign-in', async () => {
      // First sign-in
      const firstRequest: OAuthCallbackRequest = {
        code: 'test-profile-update-first',
        state: 'test-state-first',
      }

      const firstResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(firstRequest),
      })

      expect(firstResponse.status).toBe(200)
      const firstData = (await firstResponse.json()) as OAuthCallbackResponse

      // Second sign-in (simulating profile changes in OAuth provider)
      const secondRequest: OAuthCallbackRequest = {
        code: 'test-profile-update-second',
        state: 'test-state-second',
      }

      const secondResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(secondRequest),
      })

      expect(secondResponse.status).toBe(200)
      const secondData = (await secondResponse.json()) as OAuthCallbackResponse

      // Should be same user
      expect(secondData.localId).toBe(firstData.localId)

      // Profile should be updated from OAuth provider
      // Note: In real implementation, this would reflect actual changes from WorkOS
      expect(secondData.email).toBeTruthy()
      expect(secondData.emailVerified).toBe(true)

      // Verify updated profile via lookup
      const lookupResponse = await fetch(`${BASE_URL}/accounts:lookup?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          idToken: secondData.idToken,
        }),
      })

      expect(lookupResponse.status).toBe(200)
      const lookupData = (await lookupResponse.json()) as LookupResponse

      const user = lookupData.users[0]
      expect(user.email).toBe(secondData.email)
      expect(user.emailVerified).toBe(true)
      expect(user.displayName).toBe(secondData.displayName)
      expect(user.photoUrl).toBe(secondData.photoUrl)
    })

    it('should preserve user data not provided by OAuth provider', async () => {
      // Create user with email/password first
      const email = generateTestEmail()
      const signUpResponse = await fetch(`${BASE_URL}/accounts:signUp?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password: 'testPassword123!',
          displayName: 'Original Name',
          returnSecureToken: true,
        }),
      })

      const signUpData = await signUpResponse.json()
      const userId = signUpData.localId

      // Sign in with OAuth
      const oauthRequest: OAuthCallbackRequest = {
        code: 'test-preserve-data-code',
        state: 'test-state',
      }

      const oauthResponse = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(oauthRequest),
      })

      expect(oauthResponse.status).toBe(200)
      const oauthData = (await oauthResponse.json()) as OAuthCallbackResponse

      // Look up user to verify profile
      const lookupResponse = await fetch(`${BASE_URL}/accounts:lookup?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          idToken: oauthData.idToken,
        }),
      })

      expect(lookupResponse.status).toBe(200)
      const lookupData = (await lookupResponse.json()) as LookupResponse

      const user = lookupData.users[0]

      // Password should still be preserved (for account with both password and OAuth)
      // Note: passwordHash should never be in API response
      expect(user).not.toHaveProperty('passwordHash')

      // User should have both password and OAuth providers
      const providers = user.providerUserInfo.map((p) => p.providerId)
      expect(providers).toContain('password')
      expect(providers.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('OAuth security and edge cases', () => {
    /**
     * RED TEST: Security considerations for OAuth flow
     */
    it('should not expose WorkOS API keys or secrets in responses', async () => {
      const request: OAuthCallbackRequest = {
        code: 'test-security-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      const responseText = await response.text()

      // Should not contain sensitive keys
      expect(responseText).not.toMatch(/sk_live/i)
      expect(responseText).not.toMatch(/client_secret/i)
      expect(responseText).not.toMatch(/workos_api_key/i)
      expect(responseText).not.toMatch(/api_secret/i)
    })

    it('should handle concurrent OAuth sign-ins for same user', async () => {
      // Simulate race condition with concurrent OAuth callbacks
      const request: OAuthCallbackRequest = {
        code: 'test-concurrent-code',
        state: 'test-state',
      }

      const promises = [
        fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        }),
        fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        }),
      ]

      const responses = await Promise.all(promises)

      // At least one should succeed
      const successResponses = responses.filter((r) => r.status === 200)
      expect(successResponses.length).toBeGreaterThanOrEqual(1)

      if (successResponses.length === 2) {
        const data1 = (await successResponses[0].json()) as OAuthCallbackResponse
        const data2 = (await successResponses[1].json()) as OAuthCallbackResponse

        // Both should return same user ID
        expect(data1.localId).toBe(data2.localId)
      }
    })

    it('should handle OAuth error responses from WorkOS', async () => {
      // Simulate OAuth provider error (e.g., user denied access)
      const request: OAuthCallbackRequest = {
        code: 'trigger-oauth-denial',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/ACCESS_DENIED|USER_CANCELLED|OAUTH_ERROR/)
    })

    it('should handle malformed OAuth profile data gracefully', async () => {
      // Test with code that returns incomplete profile
      const request: OAuthCallbackRequest = {
        code: 'malformed-profile-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should either succeed with defaults or return clear error
      expect([200, 400]).toContain(response.status)

      if (response.status === 200) {
        const data = (await response.json()) as OAuthCallbackResponse
        // Should have at minimum: localId, tokens, providerId
        expect(data.localId).toBeTruthy()
        expect(data.idToken).toBeTruthy()
        expect(data.refreshToken).toBeTruthy()
        expect(data.providerId).toBeTruthy()
      }
    })

    it('should handle OAuth provider returning no email', async () => {
      // Some OAuth providers don't always return email
      const request: OAuthCallbackRequest = {
        code: 'no-email-code',
        state: 'test-state',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should either succeed without email or return error based on policy
      expect([200, 400]).toContain(response.status)

      if (response.status === 400) {
        const data = (await response.json()) as ErrorResponse
        expect(data.error.message).toMatch(/EMAIL_REQUIRED|MISSING_EMAIL/)
      }
    })
  })

  /**
   * oauth.do Callback Handling Tests
   *
   * Issue: firebase-c3st
   * RED TDD: These tests verify OAuth callback handling for oauth.do (WorkOS AuthKit wrapper)
   *
   * Core test scenarios:
   * 1. Successful callback with valid authorization code
   * 2. Callback with invalid/missing state (CSRF check)
   * 3. Callback with error response from provider
   * 4. Callback with missing authorization code
   */
  describe('oauth.do - OAuth callback handling (firebase-c3st)', () => {
    /**
     * RED TEST 1: Successful callback with valid authorization code
     *
     * When a valid authorization code is provided, the callback should:
     * - Exchange the code for tokens via WorkOS API
     * - Create or update the user in Firebase Auth
     * - Return Firebase ID token, refresh token, and user info
     */
    it('should successfully handle callback with valid authorization code', async () => {
      const request: OAuthCallbackRequest = {
        code: 'valid-auth-code-for-oauth-do-test',
        state: 'valid-state-token-xyz',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 200 with tokens and user info
      expect(response.status).toBe(200)
      const data = (await response.json()) as OAuthCallbackResponse

      // Must return all required fields for successful OAuth callback
      expect(data).toHaveProperty('idToken')
      expect(data).toHaveProperty('refreshToken')
      expect(data).toHaveProperty('expiresIn')
      expect(data).toHaveProperty('localId')
      expect(data).toHaveProperty('providerId')
      expect(data).toHaveProperty('federatedId')
      expect(data).toHaveProperty('emailVerified')

      // Tokens should be non-empty strings
      expect(typeof data.idToken).toBe('string')
      expect(data.idToken.length).toBeGreaterThan(0)
      expect(typeof data.refreshToken).toBe('string')
      expect(data.refreshToken.length).toBeGreaterThan(0)

      // User ID should be a valid Firebase UID
      expect(typeof data.localId).toBe('string')
      expect(data.localId.length).toBeGreaterThan(0)

      // OAuth provider should be one of the supported providers
      expect(['google', 'microsoft', 'okta', 'github', 'apple']).toContain(data.providerId)

      // Email from OAuth should be verified
      expect(data.emailVerified).toBe(true)

      // Verify user exists by looking them up
      const lookupResponse = await fetch(`${BASE_URL}/accounts:lookup?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          idToken: data.idToken,
        }),
      })

      expect(lookupResponse.status).toBe(200)
      const lookupData = (await lookupResponse.json()) as LookupResponse
      expect(lookupData.users.length).toBe(1)
      expect(lookupData.users[0].localId).toBe(data.localId)
    })

    /**
     * RED TEST 2: Callback with invalid state (CSRF check)
     *
     * The state parameter is used for CSRF protection. When an invalid
     * state is provided, the callback should reject the request.
     */
    it('should reject callback with invalid state parameter (CSRF protection)', async () => {
      const request: OAuthCallbackRequest = {
        code: 'valid-authorization-code',
        state: 'invalid-state', // This specific value triggers CSRF rejection
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 400 for invalid state
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate state validation failure
      expect(data.error.message).toMatch(/INVALID_STATE|CSRF_TOKEN_MISMATCH|STATE_MISMATCH/)
    })

    /**
     * RED TEST 2b: Callback with missing state parameter
     *
     * When no state parameter is provided, the request should be rejected
     * as CSRF protection requires the state.
     */
    it('should reject callback with missing state parameter', async () => {
      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: 'valid-authorization-code',
          // state is missing
        }),
      })

      // Should return 400 for missing state
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate missing state
      expect(data.error.message).toMatch(/MISSING_STATE|INVALID_REQUEST|STATE_REQUIRED/)
    })

    /**
     * RED TEST 3: Callback with error response from provider
     *
     * When the OAuth provider returns an error (e.g., user denied access,
     * provider service error), the callback should propagate an appropriate error.
     */
    it('should handle error response from OAuth provider (access denied)', async () => {
      const request: OAuthCallbackRequest = {
        code: 'trigger-oauth-denial', // Special code that triggers provider denial error
        state: 'valid-state-for-denial-test',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 400 for provider errors (client-side denial)
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate OAuth provider error
      expect(data.error.message).toMatch(/ACCESS_DENIED|USER_CANCELLED|OAUTH_ERROR|USER_DENIED/)
    })

    it('should handle provider service error (WorkOS API failure)', async () => {
      const request: OAuthCallbackRequest = {
        code: 'trigger-workos-error', // Special code that triggers WorkOS API error
        state: 'valid-state-for-error-test',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 500 for server-side provider errors
      expect(response.status).toBe(500)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate external service error
      expect(data.error.message).toMatch(/OAUTH_PROVIDER_ERROR|EXTERNAL_SERVICE_ERROR|PROVIDER_ERROR/)
    })

    /**
     * RED TEST 4: Callback with missing authorization code
     *
     * When no authorization code is provided, the request should be rejected.
     */
    it('should reject callback with missing authorization code', async () => {
      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          state: 'valid-state-token',
          // code is missing
        }),
      })

      // Should return 400 for missing code
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate missing code
      expect(data.error.message).toMatch(/MISSING_CODE|INVALID_REQUEST|CODE_REQUIRED/)
    })

    /**
     * Additional edge case: Invalid authorization code
     *
     * When an invalid code is provided, the callback should return an error.
     */
    it('should reject callback with invalid authorization code', async () => {
      const request: OAuthCallbackRequest = {
        code: 'invalid-code-xyz', // Special code that triggers invalid code error
        state: 'valid-state-token',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 400 for invalid code
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate invalid code
      expect(data.error.message).toMatch(/INVALID_CODE|INVALID_AUTHORIZATION_CODE|CODE_INVALID/)
    })

    /**
     * Additional edge case: Expired authorization code
     *
     * Authorization codes have a short TTL. Expired codes should be rejected.
     */
    it('should reject callback with expired authorization code', async () => {
      const request: OAuthCallbackRequest = {
        code: 'expired-code-abc', // Special code that triggers expired code error
        state: 'valid-state-token',
      }

      const response = await fetch(`${OAUTH_BASE_URL}/callback?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      })

      // Should return 400 for expired code
      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      // Error message should indicate expired code
      expect(data.error.message).toMatch(/CODE_EXPIRED|EXPIRED_AUTHORIZATION_CODE|AUTHORIZATION_EXPIRED/)
    })
  })

  /**
   * WorkOS Token Exchange Tests (OAuth 2.0 Token Endpoint)
   *
   * Issue: firebase-rzcl
   * RED TDD: These tests verify the OAuth 2.0 token exchange endpoint
   * that follows the standard OAuth 2.0 specification used by WorkOS AuthKit.
   *
   * The /auth.do/oauth/token endpoint exchanges authorization codes for tokens
   * following the OAuth 2.0 specification (RFC 6749).
   *
   * Core test scenarios:
   * 1. Exchange valid authorization code for tokens
   * 2. Handle invalid authorization code
   * 3. Handle expired authorization code
   * 4. Verify token response structure (access_token, refresh_token, etc.)
   */
  describe('POST /auth.do/oauth/token - WorkOS Token Exchange (firebase-rzcl)', () => {
    const TOKEN_URL = process.env.FIREBASE_AUTH_EMULATOR_HOST
      ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/auth.do/oauth/token`
      : 'http://localhost:9099/auth.do/oauth/token'

    /**
     * Standard OAuth 2.0 Token Response structure per RFC 6749
     */
    interface WorkOSTokenResponse {
      access_token: string
      token_type: string
      expires_in: number
      refresh_token: string
      id_token?: string
      scope?: string
    }

    /**
     * RED TEST 1: Exchange valid authorization code for tokens
     *
     * This follows the OAuth 2.0 token exchange flow where:
     * 1. Client sends authorization code with grant_type=authorization_code
     * 2. Server validates the code with WorkOS
     * 3. Server returns access_token, refresh_token, and optionally id_token
     */
    it('should exchange valid authorization code for tokens', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'valid-workos-auth-code-123',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as WorkOSTokenResponse

      // Verify token response structure per OAuth 2.0 spec
      expect(data).toHaveProperty('access_token')
      expect(data).toHaveProperty('token_type')
      expect(data).toHaveProperty('expires_in')
      expect(data).toHaveProperty('refresh_token')

      expect(typeof data.access_token).toBe('string')
      expect(data.access_token.length).toBeGreaterThan(0)
      expect(data.token_type).toBe('Bearer')
      expect(typeof data.expires_in).toBe('number')
      expect(data.expires_in).toBeGreaterThan(0)
      expect(typeof data.refresh_token).toBe('string')
      expect(data.refresh_token.length).toBeGreaterThan(0)
    })

    /**
     * RED TEST 2: Handle invalid authorization code
     *
     * When an invalid code is provided, the token endpoint should return
     * an error per OAuth 2.0 specification (invalid_grant error).
     */
    it('should return error for invalid authorization code', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'invalid-code-xyz',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/invalid_grant|INVALID_CODE|INVALID_AUTHORIZATION_CODE/)
    })

    /**
     * RED TEST 3: Handle expired authorization code
     *
     * Authorization codes have a short TTL (typically 10 minutes).
     * Expired codes should be rejected with appropriate error.
     */
    it('should return error for expired authorization code', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'expired-code-abc',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/invalid_grant|CODE_EXPIRED|EXPIRED_AUTHORIZATION_CODE/)
    })

    /**
     * RED TEST 4: Verify token response structure
     *
     * Token responses must follow the RFC 6749 Section 5.1 format:
     * - access_token: REQUIRED
     * - token_type: REQUIRED (typically "Bearer")
     * - expires_in: RECOMMENDED (in seconds)
     * - refresh_token: OPTIONAL but expected for this flow
     * - scope: OPTIONAL
     */
    it('should return tokens with correct OAuth 2.0 response structure', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'test-structure-validation-code',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(200)

      // Check content-type header
      expect(response.headers.get('content-type')).toContain('application/json')

      const data = (await response.json()) as WorkOSTokenResponse

      // Per RFC 6749 Section 5.1:
      // - access_token: REQUIRED
      expect(data.access_token).toBeDefined()
      expect(typeof data.access_token).toBe('string')
      expect(data.access_token.length).toBeGreaterThan(0)

      // - token_type: REQUIRED
      expect(data.token_type).toBeDefined()
      expect(data.token_type.toLowerCase()).toBe('bearer')

      // - expires_in: RECOMMENDED (should be in seconds)
      if (data.expires_in !== undefined) {
        expect(typeof data.expires_in).toBe('number')
        expect(data.expires_in).toBeGreaterThan(0)
        expect(data.expires_in).toBeLessThanOrEqual(86400) // Max 24 hours typical
      }

      // - refresh_token: OPTIONAL but expected
      expect(data.refresh_token).toBeDefined()
      expect(typeof data.refresh_token).toBe('string')
      expect(data.refresh_token.length).toBeGreaterThan(0)
    })

    /**
     * Additional test: Include id_token for OpenID Connect flow
     */
    it('should include id_token in token response for OpenID Connect flow', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'valid-oidc-code-456',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(200)
      const data = (await response.json()) as WorkOSTokenResponse

      // For OpenID Connect, should include id_token
      expect(data).toHaveProperty('id_token')
      expect(typeof data.id_token).toBe('string')

      // id_token should be a valid JWT (3 parts)
      const parts = data.id_token!.split('.')
      expect(parts.length).toBe(3)
    })

    /**
     * Error handling: Missing authorization code
     */
    it('should return error for missing authorization code', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/invalid_request|MISSING_CODE/)
    })

    /**
     * Error handling: Unsupported grant_type
     */
    it('should return error for unsupported grant_type', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: 'test-client-id',
          client_secret: 'test-secret',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/unsupported_grant_type|INVALID_GRANT_TYPE/)
    })

    /**
     * Error handling: Missing grant_type
     */
    it('should return error for missing grant_type', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code: 'valid-code',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/invalid_request|MISSING_GRANT_TYPE/)
    })

    /**
     * Refresh token exchange: Exchange refresh token for new access token
     */
    it('should exchange refresh token for new access token', async () => {
      // First, get initial tokens
      const initialResponse = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'test-refresh-flow-code',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(initialResponse.status).toBe(200)
      const initialData = (await initialResponse.json()) as WorkOSTokenResponse
      const refreshToken = initialData.refresh_token

      // Now exchange refresh token for new access token
      const refreshResponse = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: 'test-client-id',
        }),
      })

      expect(refreshResponse.status).toBe(200)
      const refreshData = (await refreshResponse.json()) as WorkOSTokenResponse

      expect(refreshData.access_token).toBeDefined()
      expect(refreshData.token_type).toBe('Bearer')
      expect(refreshData.expires_in).toBeGreaterThan(0)

      // New access token should be different
      expect(refreshData.access_token).not.toBe(initialData.access_token)
    })

    /**
     * Error handling: Invalid refresh token
     */
    it('should return error for invalid refresh token', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: 'invalid-refresh-token-xyz',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)
      const data = (await response.json()) as ErrorResponse

      expect(data.error.message).toMatch(/invalid_grant|INVALID_REFRESH_TOKEN/)
    })

    /**
     * Security: Code reuse prevention
     *
     * Per OAuth 2.0 spec, authorization codes are single-use.
     */
    it('should reject reused authorization codes', async () => {
      const code = 'single-use-code-' + Date.now()

      // First use - should succeed
      const firstResponse = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      // Second use with same code must fail
      const secondResponse = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      // If first succeeded, second must fail (code already used)
      if (firstResponse.status === 200) {
        expect(secondResponse.status).toBe(400)
        const errorData = (await secondResponse.json()) as ErrorResponse
        expect(errorData.error.message).toMatch(/invalid_grant|CODE_ALREADY_USED|INVALID_CODE/)
      }
    })

    /**
     * Content-type: Accept JSON as well as form-urlencoded
     */
    it('should accept application/json content type', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: 'json-content-type-code',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      // Should accept JSON or return proper error
      expect([200, 400, 415]).toContain(response.status)

      if (response.status === 200) {
        const data = (await response.json()) as WorkOSTokenResponse
        expect(data.access_token).toBeTruthy()
      }
    })

    /**
     * Error response format: Should follow OAuth 2.0 error format
     */
    it('should return errors in OAuth 2.0 error response format', async () => {
      const response = await fetch(`${TOKEN_URL}?key=${API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'invalid-code-xyz',
          redirect_uri: 'http://localhost:3000/auth/callback',
          client_id: 'test-client-id',
        }),
      })

      expect(response.status).toBe(400)

      const data = await response.json()

      // OAuth 2.0 error format (RFC 6749 Section 5.2)
      // Can be either { error: string, error_description?: string }
      // or Firebase format { error: { code, message } }
      if ('error' in data && typeof data.error === 'string') {
        // Standard OAuth 2.0 format
        expect(['invalid_grant', 'invalid_request', 'invalid_client']).toContain(data.error)
      } else if ('error' in data && typeof data.error === 'object') {
        // Firebase error format
        expect(data.error).toHaveProperty('message')
      }
    })
  })
})
