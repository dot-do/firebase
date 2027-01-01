import { generateFirebaseToken, verifyFirebaseToken } from './jwt.js'
import {
  createUser as createUserInMemory,
  getUserById as getUserByIdInMemory,
  getUserByEmail as getUserByEmailInMemory,
  updateUser as updateUserInMemory,
  deleteUser as deleteUserInMemory,
  updateLastLoginAt as updateLastLoginAtInMemory,
  isValidEmail,
  isValidPassword,
  verifyPassword,
  hashPassword,
  type UserRecord,
} from './users.js'
import {
  createUserRecord,
  generateRefreshToken,
  hashUserPassword,
} from './user-factory.js'
import {
  createMongoUserStorage,
  type MongoUserStorage,
  type MongoUserDocument,
} from '../storage/mongo.js'
import {
  validateClaims,
  isReservedClaim,
  MAX_CLAIMS_SIZE_BYTES,
} from './claims-validator.js'
import {
  handleSendVerificationCode as handleSendVerificationCodePhone,
  handleVerifyPhoneNumber as handleVerifyPhoneNumberPhone,
  type SendVerificationCodeRequest as PhoneSendRequest,
  type SendVerificationCodeResponse as PhoneSendResponse,
  type VerifyPhoneNumberRequest as PhoneVerifyRequest,
  type VerifyPhoneNumberResponse as PhoneVerifyResponse,
  type PhoneAuthError,
} from './phone-auth.js'

// Storage configuration
export type StorageType = 'memory' | 'mongodb'

interface StorageConfig {
  type: StorageType
  mongoStorage?: MongoUserStorage
}

let storageConfig: StorageConfig = { type: 'memory' }

/**
 * Configure the storage backend for identity toolkit
 * @param type - 'memory' or 'mongodb'
 * @param options - Optional configuration (e.g., MongoDB connection options)
 */
export function configureStorage(type: StorageType, options?: { mongoStorage?: MongoUserStorage }): void {
  if (type === 'mongodb') {
    storageConfig = {
      type: 'mongodb',
      mongoStorage: options?.mongoStorage || createMongoUserStorage(),
    }
  } else {
    storageConfig = { type: 'memory' }
  }
}

/**
 * Get the current storage configuration
 */
export function getStorageConfig(): StorageConfig {
  return storageConfig
}

/**
 * Reset storage to default (memory) - useful for testing
 */
export function resetStorage(): void {
  storageConfig = { type: 'memory' }
}

// Unified storage functions that delegate to the configured backend
function createUser(data: {
  email?: string
  password?: string
  displayName?: string
  photoUrl?: string
  emailVerified?: boolean
}): UserRecord | Promise<UserRecord> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    return createUserMongo(data, storageConfig.mongoStorage)
  }
  return createUserInMemory(data)
}

async function createUserMongo(
  data: {
    email?: string
    password?: string
    displayName?: string
    photoUrl?: string
    emailVerified?: boolean
  },
  storage: MongoUserStorage
): Promise<UserRecord> {
  // Use the factory to create a consistent user record
  const userRecord = createUserRecord({
    email: data.email,
    password: data.password,
    displayName: data.displayName,
    photoUrl: data.photoUrl,
    emailVerified: data.emailVerified,
  })

  const mongoDoc: MongoUserDocument = {
    _id: userRecord.localId,
    localId: userRecord.localId,
    email: userRecord.email,
    emailVerified: userRecord.emailVerified,
    displayName: userRecord.displayName,
    photoUrl: userRecord.photoUrl,
    passwordHash: userRecord.passwordHash,
    passwordSalt: userRecord.passwordSalt,
    passwordUpdatedAt: userRecord.passwordUpdatedAt,
    providerUserInfo: userRecord.providerUserInfo,
    disabled: userRecord.disabled,
    createdAt: userRecord.createdAt,
    lastLoginAt: userRecord.lastLoginAt,
  }

  await storage.createUser(mongoDoc)

  return userRecord
}

function getUserById(localId: string): UserRecord | undefined | Promise<UserRecord | undefined> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    return storageConfig.mongoStorage.findUserById(localId).then((doc) => {
      if (!doc) return undefined
      return mongoDocToUserRecord(doc)
    })
  }
  return getUserByIdInMemory(localId)
}

function getUserByEmail(email: string): UserRecord | undefined | Promise<UserRecord | undefined> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    return storageConfig.mongoStorage.findUserByEmail(email).then((doc) => {
      if (!doc) return undefined
      return mongoDocToUserRecord(doc)
    })
  }
  return getUserByEmailInMemory(email)
}

function mongoDocToUserRecord(doc: MongoUserDocument): UserRecord {
  return {
    localId: doc.localId,
    email: doc.email,
    emailVerified: doc.emailVerified,
    displayName: doc.displayName,
    photoUrl: doc.photoUrl,
    passwordHash: doc.passwordHash,
    passwordSalt: doc.passwordSalt,
    passwordUpdatedAt: doc.passwordUpdatedAt,
    providerUserInfo: doc.providerUserInfo,
    validSince: doc.validSince,
    disabled: doc.disabled,
    lastLoginAt: doc.lastLoginAt,
    createdAt: doc.createdAt,
    lastRefreshAt: doc.lastRefreshAt,
    customClaims: doc.customClaims,
    tokensValidAfterTime: doc.tokensValidAfterTime,
  }
}

function updateUser(
  localId: string,
  updates: {
    email?: string
    password?: string
    displayName?: string | null
    photoUrl?: string | null
    emailVerified?: boolean
  }
): UserRecord | undefined | Promise<UserRecord | undefined> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    return updateUserMongo(localId, updates, storageConfig.mongoStorage)
  }
  return updateUserInMemory(localId, updates)
}

async function updateUserMongo(
  localId: string,
  updates: {
    email?: string
    password?: string
    displayName?: string | null
    photoUrl?: string | null
    emailVerified?: boolean
  },
  storage: MongoUserStorage
): Promise<UserRecord | undefined> {
  const mongoUpdates: Partial<MongoUserDocument> = {}

  if (updates.email !== undefined) {
    mongoUpdates.email = updates.email
  }
  if (updates.password !== undefined) {
    const hashed = hashPassword(updates.password)
    mongoUpdates.passwordHash = hashed.hash
    mongoUpdates.passwordSalt = hashed.salt
    mongoUpdates.passwordUpdatedAt = Date.now()
  }
  if (updates.displayName !== undefined) {
    mongoUpdates.displayName = updates.displayName === null ? undefined : updates.displayName
  }
  if (updates.photoUrl !== undefined) {
    mongoUpdates.photoUrl = updates.photoUrl === null ? undefined : updates.photoUrl
  }
  if (updates.emailVerified !== undefined) {
    mongoUpdates.emailVerified = updates.emailVerified
  }

  const updated = await storage.updateUser(localId, mongoUpdates)
  if (!updated) return undefined
  return mongoDocToUserRecord(updated)
}

function deleteUser(localId: string): boolean | Promise<boolean> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    return storageConfig.mongoStorage.deleteUser(localId)
  }
  return deleteUserInMemory(localId)
}

function updateLastLoginAt(localId: string): void | Promise<void> {
  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    storageConfig.mongoStorage.updateUser(localId, { lastLoginAt: Date.now().toString() })
    return
  }
  updateLastLoginAtInMemory(localId)
}

export interface IdentityToolkitError {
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

export interface SignUpRequest {
  email?: string
  password?: string
  returnSecureToken?: boolean
  displayName?: string
  photoUrl?: string
}

export interface SignUpResponse {
  idToken: string
  email: string
  refreshToken: string
  expiresIn: string
  localId: string
}

export interface SignInWithPasswordRequest {
  email: string
  password: string
  returnSecureToken?: boolean
}

export interface SignInWithPasswordResponse {
  idToken: string
  email: string
  refreshToken: string
  expiresIn: string
  localId: string
  registered: boolean
}

export interface LookupRequest {
  idToken?: string
  localId?: string[]
}

export interface LookupResponse {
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
    passwordHash?: string
    passwordUpdatedAt?: number
    validSince?: string
    disabled?: boolean
    lastLoginAt?: string
    createdAt?: string
    lastRefreshAt?: string
  }>
}

export interface UpdateRequest {
  idToken: string
  email?: string
  password?: string
  displayName?: string
  photoUrl?: string
  deleteAttribute?: string[]
  returnSecureToken?: boolean
}

export interface UpdateResponse {
  localId: string
  email: string
  displayName?: string
  photoUrl?: string
  passwordHash?: string
  providerUserInfo: Array<{
    providerId: string
    federatedId?: string
  }>
  idToken?: string
  refreshToken?: string
  expiresIn?: string
  emailVerified?: boolean
}

export interface DeleteRequest {
  idToken: string
}

export interface DeleteResponse {
  kind: string
}

export interface SendOobCodeRequest {
  requestType: string
  email?: string
  idToken?: string
  newEmail?: string
}

export interface SendOobCodeResponse {
  kind: string
  email: string
}

// Configurable project ID with a default value
let projectId = process.env.FIREBASE_projectId || 'test-project'

/**
 * Sets the project ID for the identity toolkit.
 * This should be called before any auth operations.
 */
export function setProjectId(id: string): void {
  if (!id || id.trim() === '') {
    throw new Error('Project ID cannot be empty')
  }
  projectId = id
}

/**
 * Gets the current project ID.
 */
export function getProjectId(): string {
  return projectId
}

function createError(message: string, code: number = 400): IdentityToolkitError {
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

export async function handleSignUp(
  request: SignUpRequest
): Promise<SignUpResponse | IdentityToolkitError> {
  // Validate email format if provided
  if (request.email !== undefined) {
    if (!isValidEmail(request.email)) {
      return createError('INVALID_EMAIL')
    }
  }

  // Validate password if provided
  if (request.password !== undefined) {
    if (!isValidPassword(request.password)) {
      return createError('WEAK_PASSWORD : Password should be at least 6 characters')
    }
  }

  // Check for duplicate email
  if (request.email) {
    const existingUser = await getUserByEmail(request.email)
    if (existingUser) {
      return createError('EMAIL_EXISTS')
    }
  }

  // Create user
  const user = await createUser({
    email: request.email,
    password: request.password,
    displayName: request.displayName,
    photoUrl: request.photoUrl,
    emailVerified: false,
  })

  // Generate tokens
  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: projectId,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: user.email ? 'password' : 'anonymous',
    identities: user.email ? { email: [user.email] } : {},
  })

  const refreshToken = generateRefreshToken()
  storeRefreshToken(refreshToken, user.localId)

  return {
    idToken,
    email: user.email || '',
    refreshToken,
    expiresIn: '3600',
    localId: user.localId,
  }
}

export async function handleSignInWithPassword(
  request: SignInWithPasswordRequest
): Promise<SignInWithPasswordResponse | IdentityToolkitError> {
  // Validate required fields
  if (!request.email) {
    return createError('MISSING_EMAIL')
  }
  if (!request.password) {
    return createError('MISSING_PASSWORD')
  }

  // Validate email format
  if (!isValidEmail(request.email)) {
    return createError('INVALID_EMAIL')
  }

  // Find user by email
  const user = await getUserByEmail(request.email)
  if (!user) {
    return createError('EMAIL_NOT_FOUND')
  }

  // Check if account is disabled
  if (user.disabled) {
    return createError('USER_DISABLED')
  }

  // Verify password
  if (!user.passwordHash || !user.passwordSalt) {
    return createError('INVALID_PASSWORD')
  }

  if (!verifyPassword(request.password, user.passwordHash, user.passwordSalt)) {
    return createError('INVALID_PASSWORD')
  }

  // Update last login
  await updateLastLoginAt(user.localId)

  // Generate tokens
  const idToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: projectId,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: 'password',
    identities: user.email ? { email: [user.email] } : {},
    claims: user.customClaims,
  })

  const refreshToken = generateRefreshToken()
  storeRefreshToken(refreshToken, user.localId)

  return {
    idToken,
    email: user.email || '',
    refreshToken,
    expiresIn: '3600',
    localId: user.localId,
    registered: true,
  }
}

export async function handleLookup(
  request: LookupRequest
): Promise<LookupResponse | IdentityToolkitError> {
  if (!request.idToken) {
    return createError('MISSING_ID_TOKEN')
  }

  try {
    const payload = await verifyFirebaseToken(request.idToken, projectId)
    const user = await getUserById(payload.user_id)

    if (!user) {
      return createError('INVALID_ID_TOKEN')
    }

    return {
      kind: 'identitytoolkit#GetAccountInfoResponse',
      users: [
        {
          localId: user.localId,
          email: user.email || '',
          emailVerified: user.emailVerified,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          providerUserInfo: user.providerUserInfo,
          passwordHash: user.passwordHash,
          passwordUpdatedAt: user.passwordUpdatedAt,
          validSince: user.validSince,
          disabled: user.disabled,
          lastLoginAt: user.lastLoginAt,
          createdAt: user.createdAt,
          lastRefreshAt: user.lastRefreshAt,
        },
      ],
    }
  } catch (error) {
    if (error instanceof Error) {
      return createError(error.message)
    }
    return createError('INVALID_ID_TOKEN')
  }
}

export async function handleUpdate(
  request: UpdateRequest
): Promise<UpdateResponse | IdentityToolkitError> {
  if (!request.idToken) {
    return createError('MISSING_ID_TOKEN')
  }

  let payload
  try {
    payload = await verifyFirebaseToken(request.idToken, projectId)
  } catch (error) {
    if (error instanceof Error) {
      return createError(error.message)
    }
    return createError('INVALID_ID_TOKEN')
  }

  const user = await getUserById(payload.user_id)
  if (!user) {
    return createError('INVALID_ID_TOKEN')
  }

  // Check if account is disabled
  if (user.disabled) {
    return createError('USER_DISABLED')
  }

  // Validate email format if provided
  if (request.email !== undefined && request.email !== '' && !isValidEmail(request.email)) {
    return createError('INVALID_EMAIL')
  }

  // Validate password strength if provided (empty string is invalid)
  if (request.password !== undefined && !isValidPassword(request.password)) {
    return createError('WEAK_PASSWORD : Password should be at least 6 characters')
  }

  // Check if email is already in use
  if (request.email && request.email !== user.email) {
    const existingUser = await getUserByEmail(request.email)
    if (existingUser) {
      return createError('EMAIL_EXISTS')
    }
  }

  // Prepare updates
  const updates: {
    email?: string
    password?: string
    displayName?: string | null
    photoUrl?: string | null
  } = {}

  if (request.email !== undefined) {
    updates.email = request.email
  }
  if (request.password !== undefined) {
    updates.password = request.password
  }
  if (request.displayName !== undefined) {
    updates.displayName = request.displayName
  }
  if (request.photoUrl !== undefined) {
    updates.photoUrl = request.photoUrl
  }

  // Handle deleteAttribute
  if (request.deleteAttribute) {
    for (const attr of request.deleteAttribute) {
      if (attr === 'DISPLAY_NAME') {
        updates.displayName = null
      } else if (attr === 'PHOTO_URL') {
        updates.photoUrl = null
      }
    }
  }

  // Update user
  const updatedUser = await updateUser(user.localId, updates)
  if (!updatedUser) {
    return createError('INVALID_ID_TOKEN')
  }

  const response: UpdateResponse = {
    localId: updatedUser.localId,
    email: updatedUser.email || '',
    displayName: updatedUser.displayName,
    photoUrl: updatedUser.photoUrl,
    passwordHash: updatedUser.passwordHash,
    providerUserInfo: updatedUser.providerUserInfo,
    emailVerified: updatedUser.emailVerified,
  }

  // Generate new tokens if requested or if password was changed
  if (request.returnSecureToken || request.password) {
    const idToken = await generateFirebaseToken({
      uid: updatedUser.localId,
      projectId: projectId,
      email: updatedUser.email,
      emailVerified: updatedUser.emailVerified,
      displayName: updatedUser.displayName,
      photoURL: updatedUser.photoUrl,
      signInProvider: 'password',
      identities: updatedUser.email ? { email: [updatedUser.email] } : {},
      claims: updatedUser.customClaims,
    })

    response.idToken = idToken
    const newRefreshToken = generateRefreshToken()
    storeRefreshToken(newRefreshToken, updatedUser.localId)
    response.refreshToken = newRefreshToken
    response.expiresIn = '3600'
  }

  return response
}

export async function handleDelete(
  request: DeleteRequest
): Promise<DeleteResponse | IdentityToolkitError> {
  if (!request.idToken) {
    return createError('MISSING_ID_TOKEN')
  }

  let payload
  try {
    payload = await verifyFirebaseToken(request.idToken, projectId)
  } catch (error) {
    if (error instanceof Error) {
      return createError(error.message)
    }
    return createError('INVALID_ID_TOKEN')
  }

  const user = await getUserById(payload.user_id)
  if (!user) {
    return createError('INVALID_ID_TOKEN')
  }

  // Check if account is disabled
  if (user.disabled) {
    return createError('USER_DISABLED')
  }

  const deleted = await deleteUser(payload.user_id)
  if (!deleted) {
    return createError('INVALID_ID_TOKEN')
  }

  return {
    kind: 'identitytoolkit#DeleteAccountResponse',
  }
}

export async function handleSendOobCode(
  request: SendOobCodeRequest
): Promise<SendOobCodeResponse | IdentityToolkitError> {
  const validRequestTypes = ['VERIFY_EMAIL', 'PASSWORD_RESET', 'VERIFY_AND_CHANGE_EMAIL']

  if (!request.requestType || !validRequestTypes.includes(request.requestType)) {
    return createError('INVALID_REQ_TYPE')
  }

  if (request.requestType === 'VERIFY_EMAIL' || request.requestType === 'VERIFY_AND_CHANGE_EMAIL') {
    if (!request.idToken) {
      return createError('MISSING_ID_TOKEN')
    }

    let payload
    try {
      payload = await verifyFirebaseToken(request.idToken, projectId)
    } catch (error) {
      if (error instanceof Error) {
        return createError(error.message)
      }
      return createError('INVALID_ID_TOKEN')
    }

    const user = await getUserById(payload.user_id)
    if (!user) {
      return createError('INVALID_ID_TOKEN')
    }

    // Check if account is disabled
    if (user.disabled) {
      return createError('USER_DISABLED')
    }

    return {
      kind: 'identitytoolkit#GetOobConfirmationCodeResponse',
      email: request.newEmail || user.email || '',
    }
  }

  if (request.requestType === 'PASSWORD_RESET') {
    if (!request.email) {
      return createError('MISSING_EMAIL')
    }

    // Validate email format
    if (!isValidEmail(request.email)) {
      return createError('INVALID_EMAIL')
    }

    const user = await getUserByEmail(request.email)
    if (!user) {
      return createError('EMAIL_NOT_FOUND')
    }

    // Check if account is disabled
    if (user.disabled) {
      return createError('USER_DISABLED')
    }

    return {
      kind: 'identitytoolkit#GetOobConfirmationCodeResponse',
      email: request.email,
    }
  }

  return createError('INVALID_REQ_TYPE')
}

// Token Exchange Types and Functions
export interface TokenExchangeRequest {
  grant_type: string
  refresh_token: string
}

export interface TokenExchangeResponse {
  access_token: string
  expires_in: string
  token_type: string
  refresh_token: string
  id_token: string
  user_id: string
  project_id: string
}

// Refresh token store
const refreshTokenStore = new Map<string, { userId: string; createdAt: number }>()
const REFRESH_TOKEN_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

export function clearRefreshTokenStore(): void {
  refreshTokenStore.clear()
}

export function getRefreshTokenStoreSize(): number {
  return refreshTokenStore.size
}

export function getRefreshTokenExpirationMs(): number {
  return REFRESH_TOKEN_EXPIRATION_MS
}

export function storeRefreshToken(token: string, userId: string): void {
  refreshTokenStore.set(token, { userId, createdAt: Date.now() })
}

export function validateRefreshToken(token: string): { valid: boolean; userId?: string } {
  const entry = refreshTokenStore.get(token)
  if (!entry) {
    return { valid: false }
  }

  // Check if expired
  if (Date.now() - entry.createdAt > REFRESH_TOKEN_EXPIRATION_MS) {
    refreshTokenStore.delete(token)
    return { valid: false }
  }

  return { valid: true, userId: entry.userId }
}

// Link Email/Password Types and Functions (Anonymous to Permanent Upgrade)
export interface LinkEmailPasswordRequest {
  idToken: string // Token from anonymous user
  email: string
  password: string
  returnSecureToken?: boolean
}

export interface LinkEmailPasswordResponse {
  idToken: string
  email: string
  refreshToken: string
  expiresIn: string
  localId: string
  providerUserInfo: Array<{
    providerId: string
    federatedId?: string
    email?: string
  }>
}

/**
 * Links an email/password credential to an anonymous user account.
 * This upgrades the anonymous user to a permanent account while preserving
 * the same uid/localId and any data associated with the anonymous account.
 */
export async function handleLinkEmailPassword(
  request: LinkEmailPasswordRequest
): Promise<LinkEmailPasswordResponse | IdentityToolkitError> {
  // Validate required fields
  if (!request.idToken) {
    return createError('MISSING_ID_TOKEN')
  }
  if (!request.email) {
    return createError('MISSING_EMAIL')
  }
  if (!request.password) {
    return createError('MISSING_PASSWORD')
  }

  // Validate email format
  if (!isValidEmail(request.email)) {
    return createError('INVALID_EMAIL')
  }

  // Validate password strength
  if (!isValidPassword(request.password)) {
    return createError('WEAK_PASSWORD : Password should be at least 6 characters')
  }

  // Verify the idToken
  let payload
  try {
    payload = await verifyFirebaseToken(request.idToken, projectId)
  } catch (error) {
    if (error instanceof Error) {
      return createError(error.message)
    }
    return createError('INVALID_ID_TOKEN')
  }

  // Get the user
  const user = await getUserById(payload.user_id)
  if (!user) {
    return createError('INVALID_ID_TOKEN')
  }

  // Check if account is disabled
  if (user.disabled) {
    return createError('USER_DISABLED')
  }

  // Check if user is anonymous (no email and no password)
  // A user is considered anonymous if they have no email set
  if (user.email) {
    return createError('CREDENTIAL_ALREADY_LINKED')
  }

  // Check if the email is already in use by another account
  const existingUser = await getUserByEmail(request.email)
  if (existingUser) {
    return createError('EMAIL_EXISTS')
  }

  // Update the user record with email and password
  const updatedUser = await updateUser(user.localId, {
    email: request.email,
    password: request.password,
    emailVerified: false,
  })

  if (!updatedUser) {
    return createError('OPERATION_NOT_ALLOWED')
  }

  // Generate new tokens with updated claims
  const idToken = await generateFirebaseToken({
    uid: updatedUser.localId,
    projectId: projectId,
    email: updatedUser.email,
    emailVerified: updatedUser.emailVerified,
    displayName: updatedUser.displayName,
    photoURL: updatedUser.photoUrl,
    signInProvider: 'password',
    identities: { email: [updatedUser.email!] },
    claims: updatedUser.customClaims,
  })

  const refreshToken = generateRefreshToken()
  storeRefreshToken(refreshToken, updatedUser.localId)

  return {
    idToken,
    email: updatedUser.email!,
    refreshToken,
    expiresIn: '3600',
    localId: updatedUser.localId,
    providerUserInfo: updatedUser.providerUserInfo.map((p) => ({
      providerId: p.providerId,
      federatedId: p.federatedId,
      email: p.email,
    })),
  }
}

export async function handleTokenExchange(
  request: TokenExchangeRequest
): Promise<TokenExchangeResponse | IdentityToolkitError> {
  // Validate grant_type
  if (!request.grant_type) {
    return createError('MISSING_GRANT_TYPE')
  }

  if (request.grant_type !== 'refresh_token') {
    return createError('INVALID_GRANT_TYPE')
  }

  // Validate refresh_token
  if (!request.refresh_token) {
    return createError('MISSING_REFRESH_TOKEN')
  }

  if (typeof request.refresh_token !== 'string' || request.refresh_token.trim() === '') {
    return createError('INVALID_REFRESH_TOKEN')
  }

  // Validate the refresh token
  const validation = validateRefreshToken(request.refresh_token)
  if (!validation.valid || !validation.userId) {
    return createError('INVALID_REFRESH_TOKEN')
  }

  // Get the user
  const user = await getUserById(validation.userId)
  if (!user) {
    return createError('USER_NOT_FOUND')
  }

  // Check if user is disabled
  if (user.disabled) {
    return createError('USER_DISABLED')
  }

  // Generate new tokens
  const { generateFirebaseToken } = await import('./jwt.js')
  const newIdToken = await generateFirebaseToken({
    uid: user.localId,
    projectId: projectId,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoURL: user.photoUrl,
    signInProvider: 'password',
    identities: user.email ? { email: [user.email] } : {},
    claims: user.customClaims,
  })
  const newRefreshToken = generateRefreshToken()

  // Delete old refresh token and store new one (token rotation)
  refreshTokenStore.delete(request.refresh_token)
  storeRefreshToken(newRefreshToken, user.localId)

  return {
    access_token: newIdToken,
    expires_in: '3600',
    token_type: 'Bearer',
    refresh_token: newRefreshToken,
    id_token: newIdToken,
    user_id: user.localId,
    project_id: projectId,
  }
}

// Note: Reserved claims and max size constants are now imported from claims-validator.js

/**
 * Sets custom claims on a user record.
 *
 * Custom claims are merged into the ID token payload when the user signs in
 * or their token is refreshed. They can be used for role-based access control
 * or storing user metadata that should be available in security rules.
 *
 * @param uid - The user's uid (localId)
 * @param claims - Custom claims to set on the user, or null to clear all claims
 * @throws Error if uid doesn't exist, claims are too large, or reserved claims are used
 *
 * @example
 * ```typescript
 * // Set admin role
 * await setCustomUserClaims('user-123', { admin: true })
 *
 * // Set multiple claims
 * await setCustomUserClaims('user-123', {
 *   role: 'editor',
 *   department: 'engineering',
 *   accessLevel: 3
 * })
 *
 * // Clear all custom claims
 * await setCustomUserClaims('user-123', null)
 * ```
 */
export async function setCustomUserClaims(
  uid: string,
  claims: Record<string, unknown> | null
): Promise<void> {
  // Validate uid
  if (!uid || typeof uid !== 'string' || uid.trim() === '') {
    throw new Error('uid must be a non-empty string')
  }

  // Check if user exists
  const user = await getUserById(uid)
  if (!user) {
    throw new Error('USER_NOT_FOUND')
  }

  // If claims is null, clear custom claims
  if (claims === null) {
    await updateUserCustomClaims(uid, undefined)
    return
  }

  // Validate claims using the standardized validator
  const validationResult = validateClaims(claims)
  if (!validationResult.valid) {
    throw new Error(validationResult.error)
  }

  // Store claims on user record
  await updateUserCustomClaims(uid, claims)
}

/**
 * Updates custom claims on a user record in the appropriate storage backend.
 */
async function updateUserCustomClaims(
  localId: string,
  customClaims: Record<string, unknown> | undefined
): Promise<void> {
  const tokensValidAfterTime = new Date().toISOString()

  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    await storageConfig.mongoStorage.updateUser(localId, {
      customClaims,
      tokensValidAfterTime,
    })
  } else {
    // In-memory storage: directly update the user record
    const user = getUserByIdInMemory(localId)
    if (user) {
      user.customClaims = customClaims
      user.tokensValidAfterTime = tokensValidAfterTime
    }
  }
}

/**
 * Gets custom claims for a user.
 *
 * @param uid - The user's uid (localId)
 * @returns The user's custom claims, or undefined if none are set
 * @throws Error if uid doesn't exist
 */
export async function getCustomUserClaims(
  uid: string
): Promise<Record<string, unknown> | undefined> {
  // Validate uid
  if (!uid || typeof uid !== 'string' || uid.trim() === '') {
    throw new Error('uid must be a non-empty string')
  }

  // Get user
  const user = await getUserById(uid)
  if (!user) {
    throw new Error('USER_NOT_FOUND')
  }

  return user.customClaims
}

// Phone number to UID mapping (for phone auth)
const phoneToUidMap = new Map<string, string>()

/**
 * Gets a user by phone number
 */
async function getUserByPhoneNumber(phoneNumber: string): Promise<UserRecord | undefined> {
  const localId = phoneToUidMap.get(phoneNumber)
  if (!localId) {
    return undefined
  }
  return await getUserById(localId)
}

/**
 * Creates a user with phone number
 */
async function createUserWithPhone(phoneNumber: string): Promise<UserRecord> {
  // Create user record with phone provider
  const userRecord = createUserRecord({
    emailVerified: false,
    providerUserInfo: [
      {
        providerId: 'phone',
        federatedId: phoneNumber,
        phoneNumber: phoneNumber,
      },
    ],
  })

  // Store phone mapping
  phoneToUidMap.set(phoneNumber, userRecord.localId)

  if (storageConfig.type === 'mongodb' && storageConfig.mongoStorage) {
    const mongoDoc: MongoUserDocument = {
      _id: userRecord.localId,
      localId: userRecord.localId,
      email: userRecord.email,
      emailVerified: userRecord.emailVerified,
      displayName: userRecord.displayName,
      photoUrl: userRecord.photoUrl,
      passwordHash: userRecord.passwordHash,
      passwordSalt: userRecord.passwordSalt,
      passwordUpdatedAt: userRecord.passwordUpdatedAt,
      providerUserInfo: userRecord.providerUserInfo,
      disabled: userRecord.disabled,
      createdAt: userRecord.createdAt,
      lastLoginAt: userRecord.lastLoginAt,
    }

    await storageConfig.mongoStorage.createUser(mongoDoc)
  } else {
    // For in-memory storage, we need to manually create the user in the users map
    const user = createUserInMemory({ emailVerified: false })

    // Update provider info to include phone
    user.providerUserInfo = [
      {
        providerId: 'phone',
        federatedId: phoneNumber,
        phoneNumber: phoneNumber,
      },
    ]

    phoneToUidMap.set(phoneNumber, user.localId)
    return user
  }

  return userRecord
}

// Re-export phone auth types
export type SendVerificationCodeRequest = PhoneSendRequest
export type SendVerificationCodeResponse = PhoneSendResponse
export type VerifyPhoneNumberRequest = PhoneVerifyRequest
export type VerifyPhoneNumberResponse = PhoneVerifyResponse

/**
 * Sends a verification code to a phone number.
 * Wraps the phone-auth module with identity toolkit integration.
 */
export async function handleSendVerificationCode(
  request: SendVerificationCodeRequest
): Promise<SendVerificationCodeResponse | IdentityToolkitError> {
  return handleSendVerificationCodePhone(request)
}

/**
 * Verifies a phone number with a verification code.
 * Wraps the phone-auth module with identity toolkit integration.
 */
export async function handleVerifyPhoneNumber(
  request: VerifyPhoneNumberRequest
): Promise<VerifyPhoneNumberResponse | IdentityToolkitError> {
  return handleVerifyPhoneNumberPhone(request, {
    projectId,
    getUserByPhoneNumber,
    createUser: createUserWithPhone,
    storeRefreshToken,
  })
}
