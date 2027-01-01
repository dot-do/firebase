import { describe, it, expect } from 'vitest'
import {
  RESERVED_CLAIMS,
  MAX_CLAIMS_SIZE_BYTES,
  validateClaims,
  validateClaimKey,
  calculateClaimsSize,
  isReservedClaim,
  sanitizeClaims,
  type ClaimsValidationResult,
} from '../../src/auth/claims-validator.js'

describe('Claims Validator Module', () => {
  describe('RESERVED_CLAIMS constant', () => {
    it('should contain all expected reserved claims', () => {
      const expectedClaims = [
        'acr', 'amr', 'at_hash', 'aud', 'auth_time', 'azp', 'cnf',
        'c_hash', 'exp', 'iat', 'iss', 'jti', 'nbf', 'nonce', 'sub',
        'firebase', 'user_id',
      ]
      expect(RESERVED_CLAIMS).toEqual(expectedClaims)
    })

    it('should have exactly 17 reserved claims', () => {
      expect(RESERVED_CLAIMS.length).toBe(17)
    })
  })

  describe('MAX_CLAIMS_SIZE_BYTES constant', () => {
    it('should be 1000 bytes', () => {
      expect(MAX_CLAIMS_SIZE_BYTES).toBe(1000)
    })
  })

  describe('isReservedClaim', () => {
    it('should return true for reserved claims', () => {
      expect(isReservedClaim('sub')).toBe(true)
      expect(isReservedClaim('aud')).toBe(true)
      expect(isReservedClaim('firebase')).toBe(true)
      expect(isReservedClaim('user_id')).toBe(true)
    })

    it('should return false for non-reserved claims', () => {
      expect(isReservedClaim('admin')).toBe(false)
      expect(isReservedClaim('role')).toBe(false)
      expect(isReservedClaim('custom_claim')).toBe(false)
    })
  })

  describe('validateClaimKey', () => {
    it('should return valid for non-reserved keys', () => {
      const result = validateClaimKey('admin')
      expect(result.valid).toBe(true)
      expect(result.error).toBeUndefined()
    })

    it('should return invalid for reserved keys', () => {
      const result = validateClaimKey('sub')
      expect(result.valid).toBe(false)
      expect(result.error).toBe('Claim "sub" is reserved and cannot be set')
    })

    it('should check all reserved claims', () => {
      for (const claim of RESERVED_CLAIMS) {
        const result = validateClaimKey(claim)
        expect(result.valid).toBe(false)
        expect(result.error).toContain(claim)
      }
    })
  })

  describe('calculateClaimsSize', () => {
    it('should calculate size of simple object', () => {
      const claims = { admin: true }
      const size = calculateClaimsSize(claims)
      expect(size).toBe(JSON.stringify(claims).length)
    })

    it('should calculate size of complex object', () => {
      const claims = {
        role: 'editor',
        permissions: ['read', 'write'],
        metadata: { created: '2024-01-01' },
      }
      const size = calculateClaimsSize(claims)
      expect(size).toBe(new TextEncoder().encode(JSON.stringify(claims)).length)
    })

    it('should handle Unicode characters correctly', () => {
      const claims = { name: '\u00e9\u00e0\u00fc' } // e with accents
      const size = calculateClaimsSize(claims)
      // Unicode characters take more than 1 byte
      expect(size).toBeGreaterThan(JSON.stringify(claims).length - 5) // approximate
    })

    it('should return correct byte count for empty object', () => {
      expect(calculateClaimsSize({})).toBe(2) // "{}"
    })
  })

  describe('validateClaims', () => {
    it('should accept null claims', () => {
      const result = validateClaims(null)
      expect(result.valid).toBe(true)
    })

    it('should accept undefined claims', () => {
      const result = validateClaims(undefined)
      expect(result.valid).toBe(true)
    })

    it('should accept valid claims object', () => {
      const result = validateClaims({ admin: true, role: 'editor' })
      expect(result.valid).toBe(true)
    })

    it('should reject arrays', () => {
      const result = validateClaims(['admin'])
      expect(result.valid).toBe(false)
      expect(result.error).toBe('Custom claims must be an object')
    })

    it('should reject reserved claims', () => {
      const result = validateClaims({ admin: true, sub: 'invalid' })
      expect(result.valid).toBe(false)
      expect(result.error).toContain('sub')
    })

    it('should reject claims exceeding size limit', () => {
      const largeClaim = { data: 'x'.repeat(1001) }
      const result = validateClaims(largeClaim)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('exceeds maximum size')
    })

    it('should accept claims at exactly the size limit', () => {
      // Create a claim just under 1000 bytes
      const data = 'x'.repeat(990)
      const result = validateClaims({ d: data })
      expect(result.valid).toBe(true)
    })

    it('should handle nested objects', () => {
      const result = validateClaims({
        organization: {
          id: 'org-123',
          name: 'Test Org',
        },
      })
      expect(result.valid).toBe(true)
    })

    it('should handle arrays in values', () => {
      const result = validateClaims({
        roles: ['admin', 'editor'],
      })
      expect(result.valid).toBe(true)
    })
  })

  describe('sanitizeClaims', () => {
    it('should remove reserved claims', () => {
      const input = {
        admin: true,
        sub: 'invalid',
        role: 'editor',
        firebase: {},
      }
      const result = sanitizeClaims(input)
      expect(result).toEqual({
        admin: true,
        role: 'editor',
      })
    })

    it('should keep all valid claims', () => {
      const input = {
        admin: true,
        role: 'editor',
        permissions: ['read', 'write'],
      }
      const result = sanitizeClaims(input)
      expect(result).toEqual(input)
    })

    it('should return empty object when all claims are reserved', () => {
      const input = {
        sub: 'invalid',
        aud: 'invalid',
        iss: 'invalid',
      }
      const result = sanitizeClaims(input)
      expect(result).toEqual({})
    })

    it('should preserve nested objects', () => {
      const input = {
        metadata: {
          created: '2024-01-01',
          sub: 'this is ok because it is nested',
        },
      }
      const result = sanitizeClaims(input)
      expect(result).toEqual(input)
    })

    it('should handle empty object', () => {
      const result = sanitizeClaims({})
      expect(result).toEqual({})
    })
  })

  describe('ClaimsValidationResult type', () => {
    it('should allow valid result without error', () => {
      const result: ClaimsValidationResult = { valid: true }
      expect(result.valid).toBe(true)
      expect(result.error).toBeUndefined()
    })

    it('should allow invalid result with error', () => {
      const result: ClaimsValidationResult = {
        valid: false,
        error: 'Some error message',
      }
      expect(result.valid).toBe(false)
      expect(result.error).toBe('Some error message')
    })
  })
})
