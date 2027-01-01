/**
 * Firebase Auth Module
 *
 * Re-exports all public APIs from the auth module.
 */

// Identity Toolkit API handlers and types
export {
  handleSignUp,
  handleSignInWithPassword,
  handleLookup,
  handleUpdate,
  handleDelete,
  handleSendOobCode,
  handleLinkEmailPassword,
  setProjectId,
  getProjectId,
  setCustomUserClaims,
  getCustomUserClaims,
  type IdentityToolkitError,
  type SignUpRequest,
  type SignUpResponse,
  type SignInWithPasswordRequest,
  type SignInWithPasswordResponse,
  type LookupRequest,
  type LookupResponse,
  type UpdateRequest,
  type UpdateResponse,
  type DeleteRequest,
  type DeleteResponse,
  type SendOobCodeRequest,
  type SendOobCodeResponse,
  type LinkEmailPasswordRequest,
  type LinkEmailPasswordResponse,
} from './identity-toolkit.js'

// JWT token handling
export {
  rotateSigningKey,
  generateFirebaseToken,
  verifyFirebaseToken,
  fetchGooglePublicKeys,
  clearGooglePublicKeyCache,
  setVerificationMode,
  getVerificationMode,
  type GenerateTokenOptions,
  type VerifiedTokenPayload,
  type VerifyTokenOptions,
  type VerificationMode,
} from './jwt.js'

// User management
export {
  generateUserId,
  hashPassword,
  verifyPassword,
  isValidEmail,
  isValidPassword,
  createUser,
  getUserById,
  getUserByEmail,
  updateUser,
  deleteUser,
  updateLastLoginAt,
  updateLastRefreshAt,
  clearAllUsers,
  type UserRecord,
} from './users.js'

// User factory (consolidated user creation)
export {
  createUserRecord,
  generateUid,
  generateRefreshToken,
  hashUserPassword,
  type CreateUserOptions,
  type ProviderUserInfo,
  type HashResult,
} from './user-factory.js'

// Auth emulator server
export { startEmulator, stopEmulator } from './emulator.js'

// Claims validation utilities
export {
  RESERVED_CLAIMS,
  MAX_CLAIMS_SIZE_BYTES,
  validateClaims,
  validateClaimKey,
  calculateClaimsSize,
  isReservedClaim,
  sanitizeClaims,
  type ClaimsValidationResult,
} from './claims-validator.js'

// Phone authentication (SMS verification)
export {
  handleSendVerificationCode,
  handleVerifyPhoneNumber,
  isValidPhoneNumber,
  generateSmsCode,
  generateSessionInfo,
  clearVerificationSessions,
  getVerificationCodeForTesting,
  getVerificationSessionForTesting,
  getVerificationSessionCount,
  SMS_CODE_LENGTH,
  SMS_CODE_EXPIRATION_MS,
  SMS_CODE_MAX_ATTEMPTS,
  SMS_CODE_RATE_LIMIT_MS,
  type SendVerificationCodeRequest,
  type SendVerificationCodeResponse,
  type VerifyPhoneNumberRequest,
  type VerifyPhoneNumberResponse,
  type PhoneAuthError,
  type VerificationSession,
} from './phone-auth.js'
