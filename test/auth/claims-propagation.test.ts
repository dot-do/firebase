import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  setCustomUserClaims,
  getCustomUserClaims,
  handleSignUp,
  handleSignInWithPassword,
  handleUpdate,
  clearAllUsers,
  setProjectId,
  getUserById,
} from '../../src/auth/index.js'
import { clearRefreshTokenStore, storeRefreshToken, handleTokenExchange } from '../../src/auth/identity-toolkit.js'

/**
 * Custom Claims Propagation Tests
 *
 * Issue: firebase-isg1
 *
 * These tests verify that custom claims properly propagate through the
 * authentication flow - appearing in ID tokens after sign-in, after token
 * refresh, and being updated correctly when setCustomClaims is called.
 *
 * Claims should:
 * - Appear in idToken after sign in (if set before sign-in)
 * - Appear in tokens after refresh (if set after initial sign-in)
 * - Be updated when setCustomClaims is called
 * - Not appear in old tokens until refreshed
 * - Be subject to 1000 byte size limit
 * - Reject reserved claim names
 * - Be clearable with null
 * - Survive user update operations
 */

const decodeJwt = (token: string): { header: unknown; payload: Record<string, unknown> } => {
  const parts = token.split('.')
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format: expected 3 parts')
  }

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8'))
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'))

  return { header, payload }
}

describe('Custom Claims Propagation', () => {
  const projectId = 'test-project'
  let testUserId: string
  let testRefreshToken: string

  beforeEach(async () => {
    setProjectId(projectId)
    clearAllUsers()
    clearRefreshTokenStore()

    // Create a test user
    const result = await handleSignUp({
      email: 'claims-propagation@example.com',
      password: 'password123',
    })

    if ('error' in result) {
      throw new Error(`Failed to create test user: ${result.error.message}`)
    }

    testUserId = result.localId
    testRefreshToken = result.refreshToken
  })

  afterEach(() => {
    clearAllUsers()
    clearRefreshTokenStore()
  })

  describe('Claims appear in idToken after sign in', () => {
    it('should include custom claims in idToken when signing in after claims are set', async () => {
      // Set custom claims before sign-in
      await setCustomUserClaims(testUserId, { admin: true, role: 'superuser' })

      // Sign in to get a new token
      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)

      // Custom claims should be in the token
      expect(payload.admin).toBe(true)
      expect(payload.role).toBe('superuser')
    })

    it('should include all claim types (string, number, boolean, array, object) in idToken', async () => {
      await setCustomUserClaims(testUserId, {
        stringClaim: 'hello',
        numberClaim: 42,
        booleanClaim: true,
        arrayClaim: ['a', 'b', 'c'],
        objectClaim: { nested: true, value: 123 },
      })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)

      expect(payload.stringClaim).toBe('hello')
      expect(payload.numberClaim).toBe(42)
      expect(payload.booleanClaim).toBe(true)
      expect(payload.arrayClaim).toEqual(['a', 'b', 'c'])
      expect(payload.objectClaim).toEqual({ nested: true, value: 123 })
    })

    it('should not include any custom claims in idToken when none are set', async () => {
      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)

      // Only standard claims should be present
      expect(payload.admin).toBeUndefined()
      expect(payload.role).toBeUndefined()
      expect(payload.customClaim).toBeUndefined()
    })
  })

  describe('Claims appear after token refresh', () => {
    it('should include custom claims in new token after refresh', async () => {
      // Sign in first (no claims yet)
      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('refreshToken' in signInResult).toBe(true)
      if (!('refreshToken' in signInResult)) return

      // Set custom claims after initial sign-in
      await setCustomUserClaims(testUserId, { premium: true, tier: 'gold' })

      // Refresh the token
      const refreshResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signInResult.refreshToken,
      })

      expect('id_token' in refreshResult).toBe(true)
      if (!('id_token' in refreshResult)) return

      const { payload } = decodeJwt(refreshResult.id_token)

      // New claims should be present after refresh
      expect(payload.premium).toBe(true)
      expect(payload.tier).toBe('gold')
    })

    it('should include updated claims after multiple refreshes', async () => {
      await setCustomUserClaims(testUserId, { version: 1 })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('refreshToken' in signInResult).toBe(true)
      if (!('refreshToken' in signInResult)) return

      // First refresh
      const refresh1 = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signInResult.refreshToken,
      })

      expect('refresh_token' in refresh1).toBe(true)
      if (!('refresh_token' in refresh1)) return

      // Update claims
      await setCustomUserClaims(testUserId, { version: 2 })

      // Second refresh with new refresh token
      const refresh2 = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: refresh1.refresh_token,
      })

      expect('id_token' in refresh2).toBe(true)
      if (!('id_token' in refresh2)) return

      const { payload } = decodeJwt(refresh2.id_token)
      expect(payload.version).toBe(2)
    })
  })

  describe('Claims are updated when setCustomClaims is called', () => {
    it('should reflect new claims in subsequent sign-ins', async () => {
      // Set initial claims
      await setCustomUserClaims(testUserId, { role: 'user' })

      // Sign in
      let result = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      let { payload } = decodeJwt(result.idToken)
      expect(payload.role).toBe('user')

      // Update claims
      await setCustomUserClaims(testUserId, { role: 'admin', permissions: ['read', 'write'] })

      // Sign in again
      result = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      payload = decodeJwt(result.idToken).payload
      expect(payload.role).toBe('admin')
      expect(payload.permissions).toEqual(['read', 'write'])
    })

    it('should completely replace claims when setCustomClaims is called', async () => {
      // Set initial claims with multiple properties
      await setCustomUserClaims(testUserId, {
        admin: true,
        moderator: true,
        level: 5,
      })

      // Replace with different claims (not a merge)
      await setCustomUserClaims(testUserId, {
        guest: true,
      })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)

      // Old claims should be gone
      expect(payload.admin).toBeUndefined()
      expect(payload.moderator).toBeUndefined()
      expect(payload.level).toBeUndefined()

      // New claim should be present
      expect(payload.guest).toBe(true)
    })
  })

  describe('Old tokens do not have new claims until refreshed', () => {
    it('should keep old claims in existing token after setCustomClaims', async () => {
      // Set initial claims and sign in
      await setCustomUserClaims(testUserId, { version: 'v1' })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const oldToken = signInResult.idToken

      // Verify old token has v1
      const { payload: oldPayload } = decodeJwt(oldToken)
      expect(oldPayload.version).toBe('v1')

      // Update claims to v2
      await setCustomUserClaims(testUserId, { version: 'v2' })

      // Old token still has v1 (tokens are immutable JWTs)
      const { payload: stillOldPayload } = decodeJwt(oldToken)
      expect(stillOldPayload.version).toBe('v1')

      // New sign-in gets v2
      const newSignInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in newSignInResult).toBe(true)
      if (!('idToken' in newSignInResult)) return

      const { payload: newPayload } = decodeJwt(newSignInResult.idToken)
      expect(newPayload.version).toBe('v2')
    })

    it('should require token refresh to get updated claims', async () => {
      await setCustomUserClaims(testUserId, { initialClaim: true })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      expect('refreshToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult) || !('refreshToken' in signInResult)) return

      // Token has initial claim
      let { payload } = decodeJwt(signInResult.idToken)
      expect(payload.initialClaim).toBe(true)
      expect(payload.newClaim).toBeUndefined()

      // Add new claim
      await setCustomUserClaims(testUserId, { initialClaim: true, newClaim: 'added' })

      // Refresh token to get updated claims
      const refreshResult = await handleTokenExchange({
        grant_type: 'refresh_token',
        refresh_token: signInResult.refreshToken,
      })

      expect('id_token' in refreshResult).toBe(true)
      if (!('id_token' in refreshResult)) return

      payload = decodeJwt(refreshResult.id_token).payload
      expect(payload.initialClaim).toBe(true)
      expect(payload.newClaim).toBe('added')
    })
  })

  describe('Claims size limit (1000 bytes) is enforced', () => {
    it('should allow claims up to exactly 1000 bytes', async () => {
      // Create a claim payload that's exactly 1000 bytes when serialized
      // {"data":"xxx..."} = 10 bytes overhead + content
      const targetSize = 1000
      const overhead = '{"data":""}'.length // 11 bytes
      const contentLength = targetSize - overhead
      const data = 'x'.repeat(contentLength)

      // Verify our calculation
      const testPayload = { data }
      const serialized = JSON.stringify(testPayload)
      expect(new TextEncoder().encode(serialized).length).toBeLessThanOrEqual(1000)

      await expect(setCustomUserClaims(testUserId, testPayload)).resolves.toBeUndefined()

      // Verify claims are stored and retrievable
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual(testPayload)
    })

    it('should reject claims over 1000 bytes', async () => {
      // Create a payload that's over 1000 bytes
      const data = 'x'.repeat(1001)

      await expect(setCustomUserClaims(testUserId, { data })).rejects.toThrow(
        /Custom claims payload exceeds maximum size of 1000 bytes/
      )
    })

    it('should enforce size limit across multiple claim keys', async () => {
      // Multiple keys that together exceed 1000 bytes
      const claims: Record<string, string> = {}
      for (let i = 0; i < 50; i++) {
        claims[`key${i}`] = 'x'.repeat(30) // ~50 * (8 + 30) = ~1900 bytes
      }

      await expect(setCustomUserClaims(testUserId, claims)).rejects.toThrow(
        /Custom claims payload exceeds maximum size of 1000 bytes/
      )
    })

    it('should count UTF-8 bytes correctly for unicode claims', async () => {
      // Unicode characters take more bytes than their length
      // Each emoji is typically 4 bytes in UTF-8
      const emojis = '\u{1F600}'.repeat(250) // 1000 bytes of emojis

      // This should be exactly at the limit
      const payload = { e: emojis }
      const bytes = new TextEncoder().encode(JSON.stringify(payload)).length

      if (bytes <= 1000) {
        await expect(setCustomUserClaims(testUserId, payload)).resolves.toBeUndefined()
      } else {
        await expect(setCustomUserClaims(testUserId, payload)).rejects.toThrow(
          /Custom claims payload exceeds maximum size of 1000 bytes/
        )
      }
    })
  })

  describe('Reserved claim names are rejected', () => {
    const reservedClaims = [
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
    ]

    for (const claimName of reservedClaims) {
      it(`should reject reserved claim name: ${claimName}`, async () => {
        await expect(
          setCustomUserClaims(testUserId, { [claimName]: 'value' })
        ).rejects.toThrow(`Claim "${claimName}" is reserved and cannot be set`)
      })
    }

    it('should reject reserved claims even when mixed with valid claims', async () => {
      await expect(
        setCustomUserClaims(testUserId, {
          validClaim: true,
          sub: 'should-fail', // reserved
          anotherValid: 'value',
        })
      ).rejects.toThrow(/Claim "sub" is reserved/)
    })

    it('should allow claims with similar but different names', async () => {
      // These are NOT reserved (slight variations)
      await expect(
        setCustomUserClaims(testUserId, {
          subscriber: true,
          audience: 'users',
          issuer_name: 'test',
          expiration: 12345,
          firebase_role: 'admin', // "firebase" alone is reserved, but "firebase_role" is not
        })
      ).resolves.toBeUndefined()
    })
  })

  describe('Null claims clears all custom claims', () => {
    it('should clear all claims when null is passed', async () => {
      // Set some claims
      await setCustomUserClaims(testUserId, {
        admin: true,
        role: 'superuser',
        permissions: ['read', 'write', 'delete'],
      })

      // Verify claims are set
      let claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        admin: true,
        role: 'superuser',
        permissions: ['read', 'write', 'delete'],
      })

      // Clear claims with null
      await setCustomUserClaims(testUserId, null)

      // Verify claims are cleared
      claims = await getCustomUserClaims(testUserId)
      expect(claims).toBeUndefined()
    })

    it('should not include cleared claims in new tokens', async () => {
      await setCustomUserClaims(testUserId, { admin: true, secret: 'data' })

      // Clear claims
      await setCustomUserClaims(testUserId, null)

      // Sign in
      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)

      // Cleared claims should not be present
      expect(payload.admin).toBeUndefined()
      expect(payload.secret).toBeUndefined()
    })

    it('should allow setting new claims after clearing with null', async () => {
      await setCustomUserClaims(testUserId, { oldClaim: true })
      await setCustomUserClaims(testUserId, null)
      await setCustomUserClaims(testUserId, { newClaim: 'fresh' })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ newClaim: 'fresh' })
      expect((claims as Record<string, unknown>).oldClaim).toBeUndefined()
    })

    it('should be safe to clear claims multiple times', async () => {
      await setCustomUserClaims(testUserId, { data: 'value' })
      await setCustomUserClaims(testUserId, null)
      await setCustomUserClaims(testUserId, null)
      await setCustomUserClaims(testUserId, null)

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toBeUndefined()
    })
  })

  describe('Claims survive user update operations', () => {
    it('should preserve claims after updating email', async () => {
      await setCustomUserClaims(testUserId, { admin: true, tier: 'premium' })

      // Get current token for update
      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Update email
      await handleUpdate({
        idToken: signInResult.idToken,
        email: 'updated-claims@example.com',
      })

      // Claims should still be present
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ admin: true, tier: 'premium' })
    })

    it('should preserve claims after updating password', async () => {
      await setCustomUserClaims(testUserId, { role: 'editor', canPublish: true })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Update password
      const updateResult = await handleUpdate({
        idToken: signInResult.idToken,
        password: 'newPassword456',
        returnSecureToken: true,
      })

      expect('idToken' in updateResult).toBe(true)
      if (!('idToken' in updateResult)) return

      // Claims should still be present in new token after password update
      const { payload } = decodeJwt(updateResult.idToken)
      expect(payload.role).toBe('editor')
      expect(payload.canPublish).toBe(true)

      // And in storage
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ role: 'editor', canPublish: true })
    })

    it('should preserve claims after updating display name', async () => {
      await setCustomUserClaims(testUserId, { verified: true })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Update display name
      await handleUpdate({
        idToken: signInResult.idToken,
        displayName: 'New Display Name',
      })

      // Claims should still be present
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ verified: true })
    })

    it('should preserve claims after updating photo URL', async () => {
      await setCustomUserClaims(testUserId, { customData: { key: 'value' } })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Update photo URL
      await handleUpdate({
        idToken: signInResult.idToken,
        photoUrl: 'https://example.com/new-photo.jpg',
      })

      // Claims should still be present
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ customData: { key: 'value' } })
    })

    it('should preserve claims through multiple sequential updates', async () => {
      await setCustomUserClaims(testUserId, {
        admin: true,
        permissions: ['read', 'write'],
      })

      let signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Multiple updates
      await handleUpdate({
        idToken: signInResult.idToken,
        displayName: 'Name 1',
      })

      signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      await handleUpdate({
        idToken: signInResult.idToken,
        photoUrl: 'https://example.com/photo.jpg',
      })

      // Claims should still be preserved
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        admin: true,
        permissions: ['read', 'write'],
      })
    })
  })

  describe('Claims propagation with token operations', () => {
    it('should include claims when returnSecureToken is true on update', async () => {
      await setCustomUserClaims(testUserId, { memberSince: 2024 })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Update with returnSecureToken
      const updateResult = await handleUpdate({
        idToken: signInResult.idToken,
        displayName: 'Updated Name',
        returnSecureToken: true,
      })

      expect('idToken' in updateResult).toBe(true)
      if (!('idToken' in updateResult)) return

      const { payload } = decodeJwt(updateResult.idToken)
      expect(payload.memberSince).toBe(2024)
    })

    it('should propagate claims to token from handleUpdate with password change', async () => {
      await setCustomUserClaims(testUserId, { securityLevel: 'high' })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Password change always returns new tokens
      const updateResult = await handleUpdate({
        idToken: signInResult.idToken,
        password: 'newSecurePassword789',
      })

      expect('idToken' in updateResult).toBe(true)
      if (!('idToken' in updateResult)) return

      const { payload } = decodeJwt(updateResult.idToken)
      expect(payload.securityLevel).toBe('high')
    })
  })

  describe('Edge cases and special scenarios', () => {
    it('should handle empty object claims', async () => {
      await setCustomUserClaims(testUserId, {})

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({})

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      // Token should still be valid, just without custom claims
      const { payload } = decodeJwt(signInResult.idToken)
      expect(payload.sub).toBe(testUserId)
    })

    it('should handle claims with special characters in values', async () => {
      await setCustomUserClaims(testUserId, {
        message: 'Hello "World" with \'quotes\'',
        unicode: '\u00e9\u00e8\u00ea', // accented characters
        newlines: 'line1\nline2\tindented',
      })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)
      expect(payload.message).toBe('Hello "World" with \'quotes\'')
      expect(payload.unicode).toBe('\u00e9\u00e8\u00ea')
      expect(payload.newlines).toBe('line1\nline2\tindented')
    })

    it('should handle numeric claim keys', async () => {
      await setCustomUserClaims(testUserId, {
        '123': 'numeric key',
        '0': 'zero key',
      })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        '123': 'numeric key',
        '0': 'zero key',
      })
    })

    it('should handle deeply nested claim objects', async () => {
      await setCustomUserClaims(testUserId, {
        level1: {
          level2: {
            level3: {
              level4: {
                value: 'deep',
              },
            },
          },
        },
      })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)
      expect((payload.level1 as Record<string, unknown>).level2).toBeDefined()
    })

    it('should handle claims with null and undefined values', async () => {
      await setCustomUserClaims(testUserId, {
        nullValue: null,
        definedValue: 'present',
      })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        nullValue: null,
        definedValue: 'present',
      })
    })

    it('should handle claims with array of objects', async () => {
      await setCustomUserClaims(testUserId, {
        permissions: [
          { resource: 'posts', actions: ['read', 'write'] },
          { resource: 'users', actions: ['read'] },
        ],
      })

      const signInResult = await handleSignInWithPassword({
        email: 'claims-propagation@example.com',
        password: 'password123',
      })

      expect('idToken' in signInResult).toBe(true)
      if (!('idToken' in signInResult)) return

      const { payload } = decodeJwt(signInResult.idToken)
      expect(payload.permissions).toEqual([
        { resource: 'posts', actions: ['read', 'write'] },
        { resource: 'users', actions: ['read'] },
      ])
    })
  })
})
