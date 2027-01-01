import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import {
  handleSendVerificationCode,
  handleVerifyPhoneNumber,
  generateSmsCode,
  generateSessionInfo,
  isValidPhoneNumber,
  clearVerificationSessions,
  getVerificationCodeForTesting,
  getVerificationSessionForTesting,
  getVerificationSessionCount,
  SMS_CODE_LENGTH,
  SMS_CODE_EXPIRATION_MS,
  SMS_CODE_MAX_ATTEMPTS,
  SMS_CODE_RATE_LIMIT_MS,
  type SendVerificationCodeRequest,
  type VerifyPhoneNumberRequest,
  type PhoneAuthError,
  type VerifyPhoneNumberResponse,
} from '../../src/auth/phone-auth.js'
import { createUserRecord } from '../../src/auth/user-factory.js'
import type { UserRecord } from '../../src/auth/users.js'

/**
 * Phone Authentication SMS Code Validation Tests
 *
 * This test suite covers comprehensive SMS code validation for phone authentication:
 * - Valid code acceptance
 * - Expired code rejection
 * - Invalid code format handling
 * - Rate limiting for attempts
 * - Code reuse prevention
 * - Edge cases (empty, null, wrong length)
 *
 * Issue: firebase-r2et - RED: Phone auth - Test SMS code validation
 */

describe('Phone Authentication - SMS Code Validation', () => {
  const TEST_PHONE = '+12025551234'
  const TEST_PROJECT_ID = 'test-project'

  // Mock user storage
  const mockUsers = new Map<string, UserRecord>()
  const mockRefreshTokens = new Map<string, string>()

  const mockGetUserByPhoneNumber = (phoneNumber: string) => {
    for (const user of mockUsers.values()) {
      const phoneProvider = user.providerUserInfo.find((p) => p.providerId === 'phone')
      if (phoneProvider?.federatedId === phoneNumber) {
        return user
      }
    }
    return undefined
  }

  const mockCreateUser = (phoneNumber: string) => {
    const user = createUserRecord({
      providerUserInfo: [
        {
          providerId: 'phone',
          federatedId: phoneNumber,
        },
      ],
    })
    mockUsers.set(user.localId, user)
    return user
  }

  const mockStoreRefreshToken = (token: string, userId: string) => {
    mockRefreshTokens.set(token, userId)
  }

  beforeEach(() => {
    clearVerificationSessions()
    mockUsers.clear()
    mockRefreshTokens.clear()
    vi.clearAllMocks()
  })

  describe('Utility Functions', () => {
    describe('generateSmsCode', () => {
      it('should generate a 6-digit code', () => {
        const code = generateSmsCode()
        expect(code).toHaveLength(SMS_CODE_LENGTH)
        expect(/^\d{6}$/.test(code)).toBe(true)
      })

      it('should generate different codes on multiple calls', () => {
        const codes = new Set<string>()
        for (let i = 0; i < 100; i++) {
          codes.add(generateSmsCode())
        }
        // With 100 codes, we should get at least 95 unique ones (allowing for rare collisions)
        expect(codes.size).toBeGreaterThan(95)
      })

      it('should pad codes with leading zeros', () => {
        // Generate many codes to increase chance of getting one with leading zero
        const codes = Array.from({ length: 1000 }, () => generateSmsCode())
        const hasLeadingZero = codes.some((code) => code.startsWith('0'))
        expect(hasLeadingZero).toBe(true)
      })
    })

    describe('generateSessionInfo', () => {
      it('should generate a session token', () => {
        const token = generateSessionInfo()
        expect(typeof token).toBe('string')
        expect(token.length).toBeGreaterThan(0)
      })

      it('should generate unique tokens', () => {
        const tokens = new Set<string>()
        for (let i = 0; i < 100; i++) {
          tokens.add(generateSessionInfo())
        }
        expect(tokens.size).toBe(100)
      })
    })

    describe('isValidPhoneNumber', () => {
      it('should accept valid E.164 format phone numbers', () => {
        expect(isValidPhoneNumber('+12025551234')).toBe(true)
        expect(isValidPhoneNumber('+447911123456')).toBe(true)
        expect(isValidPhoneNumber('+861234567890')).toBe(true)
        expect(isValidPhoneNumber('+33123456789')).toBe(true)
      })

      it('should reject phone numbers without country code', () => {
        expect(isValidPhoneNumber('2025551234')).toBe(false)
        expect(isValidPhoneNumber('07911123456')).toBe(false)
      })

      it('should reject phone numbers without + prefix', () => {
        expect(isValidPhoneNumber('12025551234')).toBe(false)
      })

      it('should reject phone numbers with invalid characters', () => {
        expect(isValidPhoneNumber('+1 202 555 1234')).toBe(false)
        expect(isValidPhoneNumber('+1-202-555-1234')).toBe(false)
        expect(isValidPhoneNumber('+1(202)5551234')).toBe(false)
      })

      it('should reject empty or null phone numbers', () => {
        expect(isValidPhoneNumber('')).toBe(false)
        expect(isValidPhoneNumber('+' as string)).toBe(false)
      })

      it('should reject phone numbers that are too long', () => {
        // E.164 allows max 15 digits after +
        expect(isValidPhoneNumber('+12345678901234567')).toBe(false)
      })

      it('should reject phone numbers starting with +0', () => {
        expect(isValidPhoneNumber('+02025551234')).toBe(false)
      })
    })
  })

  describe('handleSendVerificationCode', () => {
    it('should send a verification code successfully', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: TEST_PHONE,
      }

      const response = await handleSendVerificationCode(request)

      expect(response).toHaveProperty('sessionInfo')
      expect(typeof (response as any).sessionInfo).toBe('string')

      // Verify session was created
      const sessionInfo = (response as any).sessionInfo
      const session = getVerificationSessionForTesting(sessionInfo)
      expect(session).toBeDefined()
      expect(session?.phoneNumber).toBe(TEST_PHONE)
      expect(session?.code).toHaveLength(SMS_CODE_LENGTH)
    })

    it('should return error for missing phone number', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: '',
      }

      const response = await handleSendVerificationCode(request)
      const error = response as PhoneAuthError

      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_PHONE_NUMBER')
    })

    it('should return error for invalid phone number format', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: '1234567890', // Missing + and country code
      }

      const response = await handleSendVerificationCode(request)
      const error = response as PhoneAuthError

      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_PHONE_NUMBER')
    })

    it('should enforce rate limiting', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: TEST_PHONE,
      }

      // First request should succeed
      const response1 = await handleSendVerificationCode(request)
      expect(response1).toHaveProperty('sessionInfo')

      // Second request immediately after should fail
      const response2 = await handleSendVerificationCode(request)
      const error = response2 as PhoneAuthError

      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('TOO_MANY_ATTEMPTS_TRY_LATER')
    })

    it('should allow resend after rate limit period', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: TEST_PHONE,
      }

      // First request
      await handleSendVerificationCode(request)

      // Mock time passing
      vi.useFakeTimers()
      vi.advanceTimersByTime(SMS_CODE_RATE_LIMIT_MS + 1000)

      // Second request should succeed
      const response = await handleSendVerificationCode(request)
      expect(response).toHaveProperty('sessionInfo')

      vi.useRealTimers()
    })

    it('should generate different codes for different phone numbers', async () => {
      const request1: SendVerificationCodeRequest = {
        phoneNumber: '+12025551234',
      }
      const request2: SendVerificationCodeRequest = {
        phoneNumber: '+14155551234',
      }

      const response1 = await handleSendVerificationCode(request1)
      const response2 = await handleSendVerificationCode(request2)

      const code1 = getVerificationCodeForTesting((response1 as any).sessionInfo)
      const code2 = getVerificationCodeForTesting((response2 as any).sessionInfo)

      // Different sessions should exist
      expect((response1 as any).sessionInfo).not.toBe((response2 as any).sessionInfo)
      // Codes might be the same (1 in 1M chance), but sessions are different
      expect(code1).toBeDefined()
      expect(code2).toBeDefined()
    })

    it('should create session with correct expiration time', async () => {
      const request: SendVerificationCodeRequest = {
        phoneNumber: TEST_PHONE,
      }

      const before = Date.now()
      const response = await handleSendVerificationCode(request)
      const after = Date.now()

      const session = getVerificationSessionForTesting((response as any).sessionInfo)
      expect(session).toBeDefined()
      expect(session!.createdAt).toBeGreaterThanOrEqual(before)
      expect(session!.createdAt).toBeLessThanOrEqual(after)
      expect(session!.expiresAt).toBe(session!.createdAt + SMS_CODE_EXPIRATION_MS)
    })
  })

  describe('handleVerifyPhoneNumber - Valid Code Acceptance', () => {
    it('should accept valid verification code', async () => {
      // Send code
      const sendRequest: SendVerificationCodeRequest = {
        phoneNumber: TEST_PHONE,
      }
      const sendResponse = await handleSendVerificationCode(sendRequest)
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Verify code
      const verifyRequest: VerifyPhoneNumberRequest = {
        sessionInfo,
        code,
      }

      const response = await handleVerifyPhoneNumber(verifyRequest, {
        projectId: TEST_PROJECT_ID,
        getUserByPhoneNumber: mockGetUserByPhoneNumber,
        createUser: mockCreateUser,
        storeRefreshToken: mockStoreRefreshToken,
      })

      const result = response as VerifyPhoneNumberResponse
      expect(result.idToken).toBeDefined()
      expect(result.refreshToken).toBeDefined()
      expect(result.expiresIn).toBe('3600')
      expect(result.localId).toBeDefined()
      expect(result.phoneNumber).toBe(TEST_PHONE)
      expect(result.isNewUser).toBe(true)
    })

    it('should create new user for new phone number', async () => {
      // Send code
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Verify code
      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.isNewUser).toBe(true)
      expect(mockUsers.size).toBe(1)

      const user = mockUsers.values().next().value as UserRecord
      expect(user.providerUserInfo).toHaveLength(1)
      expect(user.providerUserInfo[0].providerId).toBe('phone')
      expect(user.providerUserInfo[0].federatedId).toBe(TEST_PHONE)
    })

    it('should return existing user for registered phone number', async () => {
      // Create existing user
      const existingUser = mockCreateUser(TEST_PHONE)

      // Send code
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Verify code
      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.isNewUser).toBe(false)
      expect(result.localId).toBe(existingUser.localId)
      expect(mockUsers.size).toBe(1) // Should not create new user
    })

    it('should store refresh token', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(mockRefreshTokens.has(result.refreshToken)).toBe(true)
      expect(mockRefreshTokens.get(result.refreshToken)).toBe(result.localId)
    })
  })

  describe('handleVerifyPhoneNumber - Invalid Code Format Handling', () => {
    it('should reject empty code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_CODE')
    })

    it('should reject code that is too short', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '123' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })

    it('should reject code that is too long', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '1234567' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })

    it('should reject code with non-numeric characters', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '12ab56' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })

    it('should reject code with spaces', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '123 456' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })

    it('should trim whitespace from code before validation', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: `  ${code}  ` },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.idToken).toBeDefined()
    })

    it('should reject null code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: null as any },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_CODE')
    })

    it('should reject undefined code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: undefined as any },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_CODE')
    })
  })

  describe('handleVerifyPhoneNumber - Expired Code Rejection', () => {
    it('should reject expired verification code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Mock time passing beyond expiration
      vi.useFakeTimers()
      vi.advanceTimersByTime(SMS_CODE_EXPIRATION_MS + 1000)

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('CODE_EXPIRED')

      vi.useRealTimers()
    })

    it('should delete session after expiration', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      expect(getVerificationSessionCount()).toBe(1)

      // Mock time passing beyond expiration
      vi.useFakeTimers()
      vi.advanceTimersByTime(SMS_CODE_EXPIRATION_MS + 1000)

      await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Session should be deleted
      expect(getVerificationSessionForTesting(sessionInfo)).toBeUndefined()

      vi.useRealTimers()
    })

    it('should accept code just before expiration', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Mock time passing to just before expiration
      vi.useFakeTimers()
      vi.advanceTimersByTime(SMS_CODE_EXPIRATION_MS - 1000)

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.idToken).toBeDefined()

      vi.useRealTimers()
    })
  })

  describe('handleVerifyPhoneNumber - Rate Limiting', () => {
    it('should allow up to maximum attempts', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const correctCode = getVerificationCodeForTesting(sessionInfo)!

      // Make max-1 wrong attempts
      for (let i = 0; i < SMS_CODE_MAX_ATTEMPTS - 1; i++) {
        const response = await handleVerifyPhoneNumber(
          { sessionInfo, code: '000000' },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        )

        const error = response as PhoneAuthError
        expect(error.error.message).toBe('INVALID_CODE')
      }

      // Last attempt with correct code should succeed
      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: correctCode },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.idToken).toBeDefined()
    })

    it('should reject after exceeding maximum attempts', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      // Make max attempts with wrong codes
      for (let i = 0; i < SMS_CODE_MAX_ATTEMPTS; i++) {
        await handleVerifyPhoneNumber(
          { sessionInfo, code: '000000' },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        )
      }

      // Next attempt should fail with rate limit error
      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '000000' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('TOO_MANY_ATTEMPTS_TRY_LATER')
    })

    it('should delete session after exceeding maximum attempts', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      // Make more than max attempts
      for (let i = 0; i <= SMS_CODE_MAX_ATTEMPTS; i++) {
        await handleVerifyPhoneNumber(
          { sessionInfo, code: '000000' },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        )
      }

      // Session should be deleted
      expect(getVerificationSessionForTesting(sessionInfo)).toBeUndefined()
    })

    it('should track attempts correctly', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      // Check initial attempts
      let session = getVerificationSessionForTesting(sessionInfo)
      expect(session?.attempts).toBe(0)

      // Make a wrong attempt
      await handleVerifyPhoneNumber(
        { sessionInfo, code: '000000' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Check attempts incremented
      session = getVerificationSessionForTesting(sessionInfo)
      expect(session?.attempts).toBe(1)
    })
  })

  describe('handleVerifyPhoneNumber - Code Reuse Prevention', () => {
    it('should reject code after successful verification', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // First verification should succeed
      const response1 = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      expect((response1 as VerifyPhoneNumberResponse).idToken).toBeDefined()

      // Second verification with same code should fail
      const response2 = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response2 as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_SESSION_INFO')
    })

    it('should delete session after successful verification', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      expect(getVerificationSessionCount()).toBe(1)

      await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Session should be deleted
      expect(getVerificationSessionForTesting(sessionInfo)).toBeUndefined()
      expect(getVerificationSessionCount()).toBe(0)
    })

    it('should prevent code reuse for same phone number', async () => {
      // Send code for session
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Verify the code - this marks both session as verified and code as used
      await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Wait for rate limit - need to track when we sent the first code
      await new Promise((resolve) => setTimeout(resolve, SMS_CODE_RATE_LIMIT_MS + 100))

      // Send a new code for the same phone (new session)
      const sendResponse2 = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo2 = (sendResponse2 as any).sessionInfo
      const code2 = getVerificationCodeForTesting(sessionInfo2)!

      // Verify session 2 doesn't match the old code
      expect(code).not.toBe(code2)

      // Try to use the old code with the new session
      // This should fail because the code is marked as used for this phone number
      const response = await handleVerifyPhoneNumber(
        { sessionInfo: sessionInfo2, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      // The code was already used with the same phone number
      expect(error.error.message).toBe('CODE_ALREADY_USED')
    }, { timeout: 70000 })
  })

  describe('handleVerifyPhoneNumber - Session Validation', () => {
    it('should return error for missing session info', async () => {
      const response = await handleVerifyPhoneNumber(
        { sessionInfo: '', code: '123456' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_SESSION_INFO')
    })

    it('should return error for invalid session info', async () => {
      const response = await handleVerifyPhoneNumber(
        { sessionInfo: 'invalid-session-token', code: '123456' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_SESSION_INFO')
    })

    it('should return error for null session info', async () => {
      const response = await handleVerifyPhoneNumber(
        { sessionInfo: null as any, code: '123456' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('MISSING_SESSION_INFO')
    })
  })

  describe('handleVerifyPhoneNumber - Incorrect Code', () => {
    it('should return error for incorrect code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const correctCode = getVerificationCodeForTesting(sessionInfo)!

      // Use wrong code
      const wrongCode = correctCode === '123456' ? '654321' : '123456'

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: wrongCode },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })

    it('should allow retry after incorrect code', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // First attempt with wrong code
      await handleVerifyPhoneNumber(
        { sessionInfo, code: '000000' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Second attempt with correct code should succeed
      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const result = response as VerifyPhoneNumberResponse
      expect(result.idToken).toBeDefined()
    })

    it('should not delete session on incorrect code (within attempt limit)', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      // Wrong attempt
      await handleVerifyPhoneNumber(
        { sessionInfo, code: '000000' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      // Session should still exist
      expect(getVerificationSessionForTesting(sessionInfo)).toBeDefined()
    })
  })

  describe('Edge Cases', () => {
    it('should handle concurrent verification attempts', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo
      const code = getVerificationCodeForTesting(sessionInfo)!

      // Try to verify concurrently (simulate race condition)
      const results = await Promise.all([
        handleVerifyPhoneNumber(
          { sessionInfo, code },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        ),
        handleVerifyPhoneNumber(
          { sessionInfo, code },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        ),
      ])

      // One should succeed, one should fail
      const successes = results.filter((r) => 'idToken' in r)
      const failures = results.filter((r) => 'error' in r)

      expect(successes.length + failures.length).toBe(2)
      // At least one should succeed
      expect(successes.length).toBeGreaterThanOrEqual(1)
    })

    it('should handle multiple phone numbers simultaneously', async () => {
      const phones = ['+12025551234', '+14155551234', '+13105551234']
      const sessions = []

      // Send codes for all phones
      for (const phone of phones) {
        const response = await handleSendVerificationCode({ phoneNumber: phone })
        sessions.push((response as any).sessionInfo)
      }

      expect(getVerificationSessionCount()).toBe(3)

      // Verify all codes
      for (let i = 0; i < phones.length; i++) {
        const code = getVerificationCodeForTesting(sessions[i])!
        const response = await handleVerifyPhoneNumber(
          { sessionInfo: sessions[i], code },
          {
            projectId: TEST_PROJECT_ID,
            getUserByPhoneNumber: mockGetUserByPhoneNumber,
            createUser: mockCreateUser,
            storeRefreshToken: mockStoreRefreshToken,
          }
        )

        const result = response as VerifyPhoneNumberResponse
        expect(result.phoneNumber).toBe(phones[i])
      }
    })

    it('should handle very long session info gracefully', async () => {
      const response = await handleVerifyPhoneNumber(
        { sessionInfo: 'a'.repeat(10000), code: '123456' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_SESSION_INFO')
    })

    it('should handle special characters in code gracefully', async () => {
      const sendResponse = await handleSendVerificationCode({ phoneNumber: TEST_PHONE })
      const sessionInfo = (sendResponse as any).sessionInfo

      const response = await handleVerifyPhoneNumber(
        { sessionInfo, code: '12@#$%' },
        {
          projectId: TEST_PROJECT_ID,
          getUserByPhoneNumber: mockGetUserByPhoneNumber,
          createUser: mockCreateUser,
          storeRefreshToken: mockStoreRefreshToken,
        }
      )

      const error = response as PhoneAuthError
      expect(error.error).toBeDefined()
      expect(error.error.message).toBe('INVALID_CODE')
    })
  })

  describe('Session Management', () => {
    it('should clear verification sessions', () => {
      // Create some sessions
      handleSendVerificationCode({ phoneNumber: '+12025551234' })
      handleSendVerificationCode({ phoneNumber: '+14155551234' })

      expect(getVerificationSessionCount()).toBeGreaterThan(0)

      clearVerificationSessions()

      expect(getVerificationSessionCount()).toBe(0)
    })

    it('should maintain session isolation between different phone numbers', async () => {
      const phone1 = '+12025551234'
      const phone2 = '+14155551234'

      const response1 = await handleSendVerificationCode({ phoneNumber: phone1 })
      const response2 = await handleSendVerificationCode({ phoneNumber: phone2 })

      const session1 = (response1 as any).sessionInfo
      const session2 = (response2 as any).sessionInfo

      expect(session1).not.toBe(session2)

      const sessionData1 = getVerificationSessionForTesting(session1)
      const sessionData2 = getVerificationSessionForTesting(session2)

      expect(sessionData1?.phoneNumber).toBe(phone1)
      expect(sessionData2?.phoneNumber).toBe(phone2)
      expect(sessionData1?.code).not.toBe(sessionData2?.code)
    })
  })
})
