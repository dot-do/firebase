import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  setCustomUserClaims,
  getCustomUserClaims,
  handleSignUp,
  handleSignInWithPassword,
  clearAllUsers,
  setProjectId,
} from '../../src/auth/index.js'
import { clearRefreshTokenStore } from '../../src/auth/identity-toolkit.js'

/**
 * Custom Claims API Tests
 *
 * Tests the setCustomUserClaims and getCustomUserClaims functions
 * which allow setting arbitrary claims on user records that are
 * included in ID tokens.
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

describe('Custom Claims API', () => {
  const projectId = 'test-project'
  let testUserId: string

  beforeEach(async () => {
    setProjectId(projectId)
    clearAllUsers()
    clearRefreshTokenStore()

    // Create a test user
    const result = await handleSignUp({
      email: 'claims-test@example.com',
      password: 'password123',
    })

    if ('error' in result) {
      throw new Error(`Failed to create test user: ${result.error.message}`)
    }

    testUserId = result.localId
  })

  afterEach(() => {
    clearAllUsers()
    clearRefreshTokenStore()
  })

  describe('setCustomUserClaims', () => {
    it('should set custom claims on a user', async () => {
      await setCustomUserClaims(testUserId, { admin: true })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ admin: true })
    })

    it('should overwrite existing custom claims', async () => {
      await setCustomUserClaims(testUserId, { role: 'user' })
      await setCustomUserClaims(testUserId, { role: 'admin' })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ role: 'admin' })
    })

    it('should support multiple claims', async () => {
      await setCustomUserClaims(testUserId, {
        role: 'editor',
        department: 'engineering',
        accessLevel: 3,
      })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        role: 'editor',
        department: 'engineering',
        accessLevel: 3,
      })
    })

    it('should support nested objects in claims', async () => {
      await setCustomUserClaims(testUserId, {
        organization: {
          id: 'org-123',
          name: 'Test Org',
          roles: ['member', 'admin'],
        },
      })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({
        organization: {
          id: 'org-123',
          name: 'Test Org',
          roles: ['member', 'admin'],
        },
      })
    })

    it('should clear claims when null is passed', async () => {
      await setCustomUserClaims(testUserId, { admin: true })
      await setCustomUserClaims(testUserId, null)

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toBeUndefined()
    })

    it('should throw error for non-existent user', async () => {
      await expect(
        setCustomUserClaims('non-existent-uid', { admin: true })
      ).rejects.toThrow('USER_NOT_FOUND')
    })

    it('should throw error for empty uid', async () => {
      await expect(setCustomUserClaims('', { admin: true })).rejects.toThrow(
        'uid must be a non-empty string'
      )
    })

    it('should throw error for whitespace-only uid', async () => {
      await expect(setCustomUserClaims('   ', { admin: true })).rejects.toThrow(
        'uid must be a non-empty string'
      )
    })

    describe('reserved claims validation', () => {
      const reservedClaims = [
        'aud',
        'auth_time',
        'exp',
        'iat',
        'iss',
        'sub',
        'firebase',
        'user_id',
        'acr',
        'amr',
        'at_hash',
        'azp',
        'cnf',
        'c_hash',
        'jti',
        'nbf',
        'nonce',
      ]

      for (const claim of reservedClaims) {
        it(`should reject reserved claim: ${claim}`, async () => {
          await expect(
            setCustomUserClaims(testUserId, { [claim]: 'value' })
          ).rejects.toThrow(`Claim "${claim}" is reserved and cannot be set`)
        })
      }
    })

    describe('size validation', () => {
      it('should accept claims up to 1000 bytes', async () => {
        // Create a claim that's just under 1000 bytes
        const data = 'x'.repeat(900)
        await expect(
          setCustomUserClaims(testUserId, { data })
        ).resolves.toBeUndefined()
      })

      it('should reject claims over 1000 bytes', async () => {
        // Create a claim that's over 1000 bytes
        const data = 'x'.repeat(1001)
        await expect(
          setCustomUserClaims(testUserId, { data })
        ).rejects.toThrow('Custom claims payload exceeds maximum size of 1000 bytes')
      })
    })
  })

  describe('getCustomUserClaims', () => {
    it('should return undefined for user without custom claims', async () => {
      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toBeUndefined()
    })

    it('should return claims for user with custom claims', async () => {
      await setCustomUserClaims(testUserId, { premium: true })

      const claims = await getCustomUserClaims(testUserId)
      expect(claims).toEqual({ premium: true })
    })

    it('should throw error for non-existent user', async () => {
      await expect(getCustomUserClaims('non-existent-uid')).rejects.toThrow(
        'USER_NOT_FOUND'
      )
    })

    it('should throw error for empty uid', async () => {
      await expect(getCustomUserClaims('')).rejects.toThrow(
        'uid must be a non-empty string'
      )
    })
  })

  describe('claims in JWT tokens', () => {
    it('should include custom claims in ID token on sign-in', async () => {
      // Set custom claims
      await setCustomUserClaims(testUserId, { admin: true, role: 'editor' })

      // Sign in again to get a token with the claims
      const result = await handleSignInWithPassword({
        email: 'claims-test@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      const { payload } = decodeJwt(result.idToken)

      // Custom claims should be in the token
      expect(payload.admin).toBe(true)
      expect(payload.role).toBe('editor')
    })

    it('should not include claims that are not set', async () => {
      const result = await handleSignInWithPassword({
        email: 'claims-test@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      const { payload } = decodeJwt(result.idToken)

      // No custom claims should be present (only standard ones)
      expect(payload.admin).toBeUndefined()
      expect(payload.role).toBeUndefined()
    })

    it('should include nested claims in token', async () => {
      await setCustomUserClaims(testUserId, {
        permissions: {
          read: true,
          write: false,
          admin: true,
        },
      })

      const result = await handleSignInWithPassword({
        email: 'claims-test@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      const { payload } = decodeJwt(result.idToken)

      expect(payload.permissions).toEqual({
        read: true,
        write: false,
        admin: true,
      })
    })

    it('should not include cleared claims in new tokens', async () => {
      // Set and then clear claims
      await setCustomUserClaims(testUserId, { admin: true })
      await setCustomUserClaims(testUserId, null)

      const result = await handleSignInWithPassword({
        email: 'claims-test@example.com',
        password: 'password123',
      })

      expect('idToken' in result).toBe(true)
      if (!('idToken' in result)) return

      const { payload } = decodeJwt(result.idToken)

      expect(payload.admin).toBeUndefined()
    })
  })

  describe('tokensValidAfterTime', () => {
    it('should update tokensValidAfterTime when setting claims', async () => {
      const { getUserById } = await import('../../src/auth/users.js')

      // Get the user before setting claims
      const userBefore = getUserById(testUserId)
      expect(userBefore?.tokensValidAfterTime).toBeUndefined()

      // Set claims
      await setCustomUserClaims(testUserId, { admin: true })

      // Get the user after setting claims
      const userAfter = getUserById(testUserId)
      expect(userAfter?.tokensValidAfterTime).toBeDefined()

      // Verify it's a valid ISO timestamp
      const timestamp = new Date(userAfter!.tokensValidAfterTime!)
      expect(timestamp.getTime()).not.toBeNaN()
    })

    it('should update tokensValidAfterTime when clearing claims', async () => {
      const { getUserById } = await import('../../src/auth/users.js')

      // Set and then clear claims
      await setCustomUserClaims(testUserId, { admin: true })
      const timestampAfterSet = getUserById(testUserId)?.tokensValidAfterTime

      // Small delay to ensure different timestamp
      await new Promise((resolve) => setTimeout(resolve, 10))

      await setCustomUserClaims(testUserId, null)
      const timestampAfterClear = getUserById(testUserId)?.tokensValidAfterTime

      // Both should be defined
      expect(timestampAfterSet).toBeDefined()
      expect(timestampAfterClear).toBeDefined()

      // Clear timestamp should be newer or same (time resolution dependent)
      const setDate = new Date(timestampAfterSet!)
      const clearDate = new Date(timestampAfterClear!)
      expect(clearDate.getTime()).toBeGreaterThanOrEqual(setDate.getTime())
    })
  })
})
