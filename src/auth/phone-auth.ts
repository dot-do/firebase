/**
 * Phone Authentication Module
 *
 * Implements SMS code validation for phone-based authentication.
 * This module handles:
 * - Sending verification codes via SMS
 * - Validating SMS codes
 * - Rate limiting verification attempts
 * - Preventing code reuse
 * - Managing code expiration
 *
 * Issue: firebase-r2et - Phone auth - Test SMS code validation
 */

import { webcrypto } from 'crypto'
import { createUserRecord, generateRefreshToken } from './user-factory.js'
import { generateFirebaseToken } from './jwt.js'
import type { UserRecord } from './users.js'

/**
 * Configuration for SMS verification codes
 */
export const SMS_CODE_LENGTH = 6
export const SMS_CODE_EXPIRATION_MS = 5 * 60 * 1000 // 5 minutes
export const SMS_CODE_MAX_ATTEMPTS = 3 // Max attempts per phone number
export const SMS_CODE_RATE_LIMIT_MS = 60 * 1000 // 1 minute between sends

/**
 * Verification session data
 */
export interface VerificationSession {
  phoneNumber: string
  code: string
  createdAt: number
  expiresAt: number
  attempts: number
  verified: boolean
  sessionInfo: string // Opaque token returned to client
}

/**
 * In-memory storage for verification sessions
 * In production, this should be Redis or similar
 */
const verificationSessions = new Map<string, VerificationSession>()
const phoneNumberLastSent = new Map<string, number>()
const usedCodes = new Set<string>()

/**
 * Generates a random 6-digit SMS verification code
 */
export function generateSmsCode(): string {
  const bytes = new Uint8Array(4)
  webcrypto.getRandomValues(bytes)
  const num = new DataView(bytes.buffer).getUint32(0, false)
  // Generate 6-digit code (000000-999999)
  const code = (num % 1000000).toString().padStart(SMS_CODE_LENGTH, '0')
  return code
}

/**
 * Generates a session token for verification
 */
export function generateSessionInfo(): string {
  const bytes = new Uint8Array(32)
  webcrypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Validates phone number format (E.164 format)
 * Examples: +12025551234, +447911123456
 */
export function isValidPhoneNumber(phoneNumber: string): boolean {
  // E.164 format: + followed by 1-15 digits
  const phoneRegex = /^\+[1-9]\d{1,14}$/
  return phoneRegex.test(phoneNumber)
}

/**
 * Send verification code request
 */
export interface SendVerificationCodeRequest {
  phoneNumber: string
  recaptchaToken?: string // Optional reCAPTCHA token (not validated in emulator)
}

/**
 * Send verification code response
 */
export interface SendVerificationCodeResponse {
  sessionInfo: string // Opaque token to be used in verification
}

/**
 * Verify phone number request
 */
export interface VerifyPhoneNumberRequest {
  sessionInfo: string
  code: string
}

/**
 * Verify phone number response
 */
export interface VerifyPhoneNumberResponse {
  idToken: string
  refreshToken: string
  expiresIn: string
  localId: string
  phoneNumber: string
  isNewUser: boolean
}

/**
 * Error types for phone authentication
 */
export interface PhoneAuthError {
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

/**
 * Creates a standardized error response
 */
function createError(message: string, code: number = 400): PhoneAuthError {
  return {
    error: {
      code,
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
 * Sends a verification code to the specified phone number.
 * In production, this would integrate with an SMS provider (Twilio, AWS SNS, etc.)
 * In the emulator, the code is stored in memory for testing.
 *
 * @param request - The phone number to send the code to
 * @returns Session info token or error
 */
export async function handleSendVerificationCode(
  request: SendVerificationCodeRequest
): Promise<SendVerificationCodeResponse | PhoneAuthError> {
  // Validate phone number
  if (!request.phoneNumber) {
    return createError('MISSING_PHONE_NUMBER')
  }

  if (!isValidPhoneNumber(request.phoneNumber)) {
    return createError('INVALID_PHONE_NUMBER')
  }

  // Check rate limiting
  const lastSent = phoneNumberLastSent.get(request.phoneNumber)
  if (lastSent && Date.now() - lastSent < SMS_CODE_RATE_LIMIT_MS) {
    return createError('TOO_MANY_ATTEMPTS_TRY_LATER')
  }

  // Generate verification code and session info
  const code = generateSmsCode()
  const sessionInfo = generateSessionInfo()
  const now = Date.now()

  // Store verification session
  const session: VerificationSession = {
    phoneNumber: request.phoneNumber,
    code,
    createdAt: now,
    expiresAt: now + SMS_CODE_EXPIRATION_MS,
    attempts: 0,
    verified: false,
    sessionInfo,
  }

  verificationSessions.set(sessionInfo, session)
  phoneNumberLastSent.set(request.phoneNumber, now)

  // In production, send SMS here via provider
  // For emulator/testing, the code is accessible via getVerificationCodeForTesting
  console.log(`[Phone Auth Emulator] Verification code for ${request.phoneNumber}: ${code}`)

  return {
    sessionInfo,
  }
}

/**
 * Verifies a phone number using the SMS code.
 * Creates a new user if the phone number is not already registered.
 *
 * @param request - Session info and verification code
 * @returns Authentication tokens or error
 */
export async function handleVerifyPhoneNumber(
  request: VerifyPhoneNumberRequest,
  options?: {
    projectId?: string
    getUserByPhoneNumber?: (phoneNumber: string) => Promise<UserRecord | undefined> | UserRecord | undefined
    createUser?: (phoneNumber: string) => Promise<UserRecord> | UserRecord
    storeRefreshToken?: (token: string, userId: string) => void
  }
): Promise<VerifyPhoneNumberResponse | PhoneAuthError> {
  // Validate required fields
  if (!request.sessionInfo) {
    return createError('MISSING_SESSION_INFO')
  }

  if (!request.code) {
    return createError('MISSING_CODE')
  }

  // Validate code format
  if (typeof request.code !== 'string') {
    return createError('INVALID_CODE')
  }

  const trimmedCode = request.code.trim()
  if (trimmedCode.length !== SMS_CODE_LENGTH) {
    return createError('INVALID_CODE')
  }

  if (!/^\d+$/.test(trimmedCode)) {
    return createError('INVALID_CODE')
  }

  // Get verification session
  const session = verificationSessions.get(request.sessionInfo)
  if (!session) {
    return createError('INVALID_SESSION_INFO')
  }

  // Check if already verified (code reuse prevention)
  if (session.verified) {
    return createError('CODE_ALREADY_USED')
  }

  // Check if code is used
  const codeKey = `${session.phoneNumber}:${trimmedCode}`
  if (usedCodes.has(codeKey)) {
    return createError('CODE_ALREADY_USED')
  }

  // Check expiration
  if (Date.now() > session.expiresAt) {
    verificationSessions.delete(request.sessionInfo)
    return createError('CODE_EXPIRED')
  }

  // Increment attempt counter
  session.attempts++

  // Check max attempts
  if (session.attempts > SMS_CODE_MAX_ATTEMPTS) {
    verificationSessions.delete(request.sessionInfo)
    return createError('TOO_MANY_ATTEMPTS_TRY_LATER')
  }

  // Verify code
  if (trimmedCode !== session.code) {
    // Don't delete session on wrong code, allow retry up to max attempts
    return createError('INVALID_CODE')
  }

  // Mark session as verified and code as used
  session.verified = true
  usedCodes.add(codeKey)

  // Check if user exists or create new user
  const getUserByPhoneNumber = options?.getUserByPhoneNumber || (() => undefined)
  let user = await getUserByPhoneNumber(session.phoneNumber)
  let isNewUser = false

  if (!user) {
    isNewUser = true
    const createUser = options?.createUser || defaultCreatePhoneUser
    user = await createUser(session.phoneNumber)
  }

  // Get project ID from options or environment
  const projectId = options?.projectId || process.env.FIREBASE_projectId || 'test-project'

  // Generate tokens
  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: projectId,
    phoneNumber: session.phoneNumber,
    signInProvider: 'phone',
    identities: { phone: [session.phoneNumber] },
    claims: user.customClaims,
  })

  const refreshToken = generateRefreshToken()
  if (options?.storeRefreshToken) {
    options.storeRefreshToken(refreshToken, user.localId)
  }

  // Clean up session (one-time use)
  verificationSessions.delete(request.sessionInfo)

  return {
    idToken,
    refreshToken,
    expiresIn: '3600',
    localId: user.localId,
    phoneNumber: session.phoneNumber,
    isNewUser,
  }
}

/**
 * Default user creation for phone auth
 * Creates a minimal user record with phone number
 */
function defaultCreatePhoneUser(phoneNumber: string): UserRecord {
  return createUserRecord({
    providerUserInfo: [
      {
        providerId: 'phone',
        federatedId: phoneNumber,
        phoneNumber: phoneNumber,
      },
    ],
  })
}

/**
 * Testing utilities
 */

/**
 * Gets the verification code for a given session info (testing only)
 */
export function getVerificationCodeForTesting(sessionInfo: string): string | undefined {
  return verificationSessions.get(sessionInfo)?.code
}

/**
 * Gets the verification session for a given session info (testing only)
 */
export function getVerificationSessionForTesting(sessionInfo: string): VerificationSession | undefined {
  return verificationSessions.get(sessionInfo)
}

/**
 * Clears all verification sessions (testing only)
 */
export function clearVerificationSessions(): void {
  verificationSessions.clear()
  phoneNumberLastSent.clear()
  usedCodes.clear()
}

/**
 * Gets the number of active verification sessions (testing only)
 */
export function getVerificationSessionCount(): number {
  return verificationSessions.size
}
