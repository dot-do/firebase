import { describe, it, expect, beforeEach } from 'vitest'
import {
  handleSignUp,
  handleLookup,
  handleTokenExchange,
  clearRefreshTokenStore,
  storeRefreshToken,
  type SignUpResponse,
  type LookupResponse,
  type IdentityToolkitError,
} from '../../src/auth/identity-toolkit.js'
import { clearAllUsers } from '../../src/auth/users.js'

/**
 * Anonymous Authentication Tests
 *
 * These tests verify the anonymous user creation functionality in Firebase Auth.
 * Anonymous authentication allows users to authenticate without requiring credentials,
 * which is useful for:
 * - Guest access to features
 * - Delayed account creation
 * - Trial periods before signup
 *
 * Anonymous users can later be upgraded to permanent accounts by linking credentials.
 *
 * Reference: https://firebase.google.com/docs/auth/web/anonymous-auth
 */

describe('Anonymous Authentication', () => {
  beforeEach(() => {
    clearAllUsers()
    clearRefreshTokenStore()
  })

  describe('Creating anonymous user returns valid response', () => {
    it('should create an anonymous user when no email/password provided', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      // Should not be an error
      expect('error' in result).toBe(false)

      const response = result as SignUpResponse
      expect(response).toHaveProperty('idToken')
      expect(response).toHaveProperty('refreshToken')
      expect(response).toHaveProperty('expiresIn')
      expect(response).toHaveProperty('localId')
      expect(response.idToken.length).toBeGreaterThan(0)
      expect(response.refreshToken.length).toBeGreaterThan(0)
      expect(response.localId.length).toBeGreaterThan(0)
    })

    it('should return empty email for anonymous user', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse
      // Anonymous users have no email, so it should be empty string
      expect(response.email).toBe('')
    })

    it('should return valid expiresIn value', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse
      expect(response.expiresIn).toBe('3600')
    })
  })

  describe('Anonymous user has unique uid', () => {
    it('should generate a unique uid for anonymous user', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse
      // Firebase UIDs are typically 28 characters, alphanumeric
      expect(response.localId).toMatch(/^[a-zA-Z0-9]{20,}$/)
    })

    it('should generate uid even without returnSecureToken', async () => {
      const result = await handleSignUp({})

      const response = result as SignUpResponse
      expect(response.localId).toBeDefined()
      expect(response.localId.length).toBeGreaterThan(0)
    })
  })

  describe('Anonymous user has no email', () => {
    it('should not have email set in response', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse
      expect(response.email).toBe('')
    })

    it('should not have email in user record when looked up', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const response = signUpResult as SignUpResponse

      const lookupResult = await handleLookup({
        idToken: response.idToken,
      })

      expect('error' in lookupResult).toBe(false)
      const lookupResponse = lookupResult as LookupResponse

      expect(lookupResponse.users.length).toBe(1)
      // Email should be empty or not present for anonymous user
      expect(lookupResponse.users[0].email).toBeFalsy()
    })
  })

  describe('Anonymous user isAnonymous flag is true', () => {
    it('should have sign_in_provider set to anonymous in JWT', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      // Decode JWT payload to check sign_in_provider
      const parts = response.idToken.split('.')
      expect(parts.length).toBe(3)

      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
      expect(payload.firebase.sign_in_provider).toBe('anonymous')
    })

    it('should have empty identities in JWT for anonymous user', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      const parts = response.idToken.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      // Anonymous users should have empty identities
      expect(payload.firebase.identities).toEqual({})
    })

    it('should not have email claim in JWT for anonymous user', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      const parts = response.idToken.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      // Anonymous users should not have email in the JWT
      expect(payload.email).toBeUndefined()
    })

    it('should indicate anonymous status in lookup response providerUserInfo', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const response = signUpResult as SignUpResponse

      const lookupResult = await handleLookup({
        idToken: response.idToken,
      })

      const lookupResponse = lookupResult as LookupResponse

      // Anonymous users typically have empty providerUserInfo
      // since they haven't linked any provider
      expect(lookupResponse.users[0].providerUserInfo).toEqual([])
    })
  })

  describe('Anonymous user gets valid tokens', () => {
    it('should return valid idToken that can be verified', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      // Token should be a valid JWT (3 parts)
      const parts = response.idToken.split('.')
      expect(parts.length).toBe(3)

      // Header should have correct algorithm
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
      expect(header.alg).toBe('RS256')
      expect(header.typ).toBe('JWT')
    })

    it('should return valid refreshToken', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      // Refresh token should be a non-empty string
      expect(typeof response.refreshToken).toBe('string')
      expect(response.refreshToken.length).toBeGreaterThan(0)
    })

    it('should return idToken with correct claims for anonymous user', async () => {
      const result = await handleSignUp({
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      const parts = response.idToken.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      // Verify standard Firebase claims
      expect(payload).toHaveProperty('iss')
      expect(payload).toHaveProperty('aud')
      expect(payload).toHaveProperty('sub')
      expect(payload).toHaveProperty('user_id')
      expect(payload).toHaveProperty('auth_time')
      expect(payload).toHaveProperty('iat')
      expect(payload).toHaveProperty('exp')
      expect(payload).toHaveProperty('firebase')

      // user_id should match localId
      expect(payload.user_id).toBe(response.localId)
      expect(payload.sub).toBe(response.localId)
    })
  })

  describe('Multiple anonymous users get different uids', () => {
    it('should generate unique uids for each anonymous user', async () => {
      const result1 = await handleSignUp({ returnSecureToken: true })
      const result2 = await handleSignUp({ returnSecureToken: true })
      const result3 = await handleSignUp({ returnSecureToken: true })

      const response1 = result1 as SignUpResponse
      const response2 = result2 as SignUpResponse
      const response3 = result3 as SignUpResponse

      // All uids should be different
      expect(response1.localId).not.toBe(response2.localId)
      expect(response2.localId).not.toBe(response3.localId)
      expect(response1.localId).not.toBe(response3.localId)
    })

    it('should generate unique tokens for each anonymous user', async () => {
      const result1 = await handleSignUp({ returnSecureToken: true })
      const result2 = await handleSignUp({ returnSecureToken: true })

      const response1 = result1 as SignUpResponse
      const response2 = result2 as SignUpResponse

      // Tokens should be different
      expect(response1.idToken).not.toBe(response2.idToken)
      expect(response1.refreshToken).not.toBe(response2.refreshToken)
    })

    it('should generate unique uids when creating many anonymous users', async () => {
      const uids = new Set<string>()
      const count = 10

      for (let i = 0; i < count; i++) {
        const result = await handleSignUp({ returnSecureToken: true })
        const response = result as SignUpResponse
        uids.add(response.localId)
      }

      // All uids should be unique
      expect(uids.size).toBe(count)
    })
  })

  describe('Anonymous user can be looked up by uid', () => {
    it('should be able to lookup anonymous user by idToken', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const lookupResult = await handleLookup({
        idToken: signUpResponse.idToken,
      })

      expect('error' in lookupResult).toBe(false)
      const lookupResponse = lookupResult as LookupResponse

      expect(lookupResponse.kind).toBe('identitytoolkit#GetAccountInfoResponse')
      expect(lookupResponse.users.length).toBe(1)
      expect(lookupResponse.users[0].localId).toBe(signUpResponse.localId)
    })

    it('should return correct user data for anonymous user lookup', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const lookupResult = await handleLookup({
        idToken: signUpResponse.idToken,
      })

      const lookupResponse = lookupResult as LookupResponse
      const user = lookupResponse.users[0]

      // Verify user properties for anonymous user
      expect(user.localId).toBe(signUpResponse.localId)
      expect(user.emailVerified).toBe(false)
      expect(user.disabled).toBe(false)
      expect(user).toHaveProperty('createdAt')
      expect(user).toHaveProperty('lastLoginAt')
    })

    it('should have empty providerUserInfo for anonymous user', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const lookupResult = await handleLookup({
        idToken: signUpResponse.idToken,
      })

      const lookupResponse = lookupResult as LookupResponse
      const user = lookupResponse.users[0]

      // Anonymous users have no linked providers
      expect(user.providerUserInfo).toEqual([])
    })
  })

  describe('Anonymous user can sign in again with same tokens', () => {
    it('should be able to use refresh token to get new id token', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const exchangeResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signUpResponse.refreshToken,
      })

      expect('error' in exchangeResult).toBe(false)

      const exchangeResponse = exchangeResult as {
        access_token: string
        expires_in: string
        token_type: string
        refresh_token: string
        id_token: string
        user_id: string
        project_id: string
      }

      // Should get new valid tokens
      expect(exchangeResponse.access_token.length).toBeGreaterThan(0)
      expect(exchangeResponse.id_token.length).toBeGreaterThan(0)
      expect(exchangeResponse.refresh_token.length).toBeGreaterThan(0)

      // User ID should be the same
      expect(exchangeResponse.user_id).toBe(signUpResponse.localId)
    })

    it('should maintain anonymous status after token refresh', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const exchangeResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signUpResponse.refreshToken,
      })

      const exchangeResponse = exchangeResult as {
        id_token: string
        user_id: string
      }

      // Verify the new token still has anonymous provider
      const parts = exchangeResponse.id_token.split('.')
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())

      // RED TEST: Token refresh should preserve anonymous status
      // Current implementation incorrectly uses 'password' instead of 'anonymous'
      expect(payload.firebase.sign_in_provider).toBe('anonymous')
    })

    it('should be able to lookup user with refreshed token', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse

      const exchangeResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signUpResponse.refreshToken,
      })

      const exchangeResponse = exchangeResult as {
        id_token: string
        user_id: string
      }

      // Use the new token to lookup user
      const lookupResult = await handleLookup({
        idToken: exchangeResponse.id_token,
      })

      expect('error' in lookupResult).toBe(false)
      const lookupResponse = lookupResult as LookupResponse

      expect(lookupResponse.users.length).toBe(1)
      expect(lookupResponse.users[0].localId).toBe(signUpResponse.localId)
    })

    it('should rotate refresh token on exchange', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse
      const originalRefreshToken = signUpResponse.refreshToken

      const exchangeResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: originalRefreshToken,
      })

      const exchangeResponse = exchangeResult as {
        refresh_token: string
      }

      // New refresh token should be different (token rotation)
      expect(exchangeResponse.refresh_token).not.toBe(originalRefreshToken)
    })

    it('should invalidate old refresh token after rotation', async () => {
      const signUpResult = await handleSignUp({
        returnSecureToken: true,
      })

      const signUpResponse = signUpResult as SignUpResponse
      const originalRefreshToken = signUpResponse.refreshToken

      // First exchange should succeed
      await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: originalRefreshToken,
      })

      // Second exchange with old token should fail
      const secondExchangeResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: originalRefreshToken,
      })

      expect('error' in secondExchangeResult).toBe(true)
      const errorResponse = secondExchangeResult as IdentityToolkitError
      expect(errorResponse.error.message).toBe('INVALID_REFRESH_TOKEN')
    })
  })

  describe('Edge cases for anonymous auth', () => {
    it('should handle multiple signups in quick succession', async () => {
      const promises = Array.from({ length: 5 }, () =>
        handleSignUp({ returnSecureToken: true })
      )

      const results = await Promise.all(promises)

      const uids = new Set(
        results.map((r) => (r as SignUpResponse).localId)
      )

      // All uids should be unique even when created concurrently
      expect(uids.size).toBe(5)
    })

    it('should allow creating anonymous user without returnSecureToken flag', async () => {
      const result = await handleSignUp({})

      const response = result as SignUpResponse

      // Should still return tokens (Firebase behavior)
      expect(response).toHaveProperty('localId')
      expect(response).toHaveProperty('idToken')
    })

    it('should create anonymous user with displayName if provided', async () => {
      const result = await handleSignUp({
        displayName: 'Guest User',
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      // Lookup to verify displayName was saved
      const lookupResult = await handleLookup({
        idToken: response.idToken,
      })

      const lookupResponse = lookupResult as LookupResponse

      // Note: This may fail if displayName isn't supported for anonymous users
      expect(lookupResponse.users[0].displayName).toBe('Guest User')
    })

    it('should create anonymous user with photoUrl if provided', async () => {
      const photoUrl = 'https://example.com/avatar.jpg'
      const result = await handleSignUp({
        photoUrl,
        returnSecureToken: true,
      })

      const response = result as SignUpResponse

      // Lookup to verify photoUrl was saved
      const lookupResult = await handleLookup({
        idToken: response.idToken,
      })

      const lookupResponse = lookupResult as LookupResponse

      // Note: This may fail if photoUrl isn't supported for anonymous users
      expect(lookupResponse.users[0].photoUrl).toBe(photoUrl)
    })
  })
})
