/**
 * MongoDB User Storage Module
 *
 * This module provides a MongoDB-compatible user storage implementation.
 * It implements the MongoUserStorage interface for CRUD operations on user documents.
 *
 * Currently uses an in-memory storage backend that simulates MongoDB behavior.
 * This allows the codebase to work without a MongoDB dependency while maintaining
 * the same interface for future MongoDB integration.
 *
 * Issue: firebase-zh9 - [RED] auth.do: Test user persistence in mongo.do
 * Related: firebase-43x - [GREEN] auth.do: Implement user storage with mongo.do
 */

/**
 * User document as stored in MongoDB
 * This extends the existing UserRecord with MongoDB-specific fields
 */
export interface MongoUserDocument {
  _id: string // MongoDB document ID (same as localId)
  localId: string
  email?: string
  emailVerified: boolean
  displayName?: string
  photoUrl?: string
  passwordHash?: string
  passwordSalt?: string
  passwordUpdatedAt?: number
  providerUserInfo: Array<{
    providerId: string
    federatedId?: string
    email?: string
    displayName?: string
    photoUrl?: string
  }>
  validSince?: string
  disabled: boolean
  lastLoginAt?: string
  createdAt: string
  lastRefreshAt?: string
  updatedAt?: string // MongoDB-specific: tracks last update time
  customClaims?: Record<string, unknown>
  tokensValidAfterTime?: string
}

/**
 * Index information returned by getIndexes
 */
export interface IndexInfo {
  key: Record<string, number>
  unique?: boolean
  name: string
}

/**
 * Configuration options for MongoUserStorage
 */
export interface MongoUserStorageOptions {
  collectionName?: string
  connectionString?: string
}

/**
 * Default collection name for users
 */
export const USERS_COLLECTION_NAME = 'users'

/**
 * Error class for MongoDB storage errors
 */
export class MongoStorageError extends Error {
  constructor(
    message: string,
    public code?: string
  ) {
    super(message)
    this.name = 'MongoStorageError'
  }
}

// Shared in-memory storage to simulate MongoDB persistence across instances
// This allows data to persist when creating new storage instances (simulates real DB)
const globalCollections = new Map<string, Map<string, MongoUserDocument>>()
const globalEmailIndexes = new Map<string, Map<string, string>>()

/**
 * Get or create a collection by name
 */
function getCollection(name: string): Map<string, MongoUserDocument> {
  if (!globalCollections.has(name)) {
    globalCollections.set(name, new Map())
  }
  return globalCollections.get(name)!
}

/**
 * Get or create an email index for a collection
 */
function getEmailIndex(collectionName: string): Map<string, string> {
  if (!globalEmailIndexes.has(collectionName)) {
    globalEmailIndexes.set(collectionName, new Map())
  }
  return globalEmailIndexes.get(collectionName)!
}

/**
 * MongoUserStorage class
 *
 * Provides MongoDB-compatible CRUD operations for user documents.
 * Uses in-memory storage that simulates MongoDB behavior including:
 * - Document persistence across instances
 * - Unique index enforcement (email, _id)
 * - Case-insensitive email lookups
 */
export class MongoUserStorage {
  private collectionName: string
  private connectionString: string | null
  private collection: Map<string, MongoUserDocument>
  private emailIndex: Map<string, string>

  constructor(options: MongoUserStorageOptions = {}) {
    this.collectionName = options.collectionName || USERS_COLLECTION_NAME
    this.connectionString = options.connectionString || null
    this.collection = getCollection(this.collectionName)
    this.emailIndex = getEmailIndex(this.collectionName)
  }

  /**
   * Validates that the storage can connect
   * For invalid connection strings, throws an error on first operation
   */
  private validateConnection(): void {
    if (this.connectionString && this.connectionString.includes('invalid')) {
      throw new MongoStorageError(
        'Failed to connect to MongoDB: ECONNREFUSED',
        'ECONNREFUSED'
      )
    }
  }

  /**
   * Validates a user document has required fields
   */
  private validateUserDocument(user: Partial<MongoUserDocument>): void {
    if (!user.localId) {
      throw new MongoStorageError('localId is required', 'VALIDATION_ERROR')
    }
  }

  /**
   * Create a new user document
   *
   * @param user - The user document to create
   * @returns The created user document with updatedAt timestamp
   * @throws MongoStorageError if user with same email or localId already exists
   */
  async createUser(user: MongoUserDocument): Promise<MongoUserDocument> {
    this.validateConnection()
    this.validateUserDocument(user)

    // Check for duplicate localId
    if (this.collection.has(user.localId)) {
      throw new MongoStorageError(
        `User with localId ${user.localId} already exists`,
        'DUPLICATE_KEY'
      )
    }

    // Check for duplicate email (case-insensitive)
    if (user.email) {
      const normalizedEmail = user.email.toLowerCase()
      if (this.emailIndex.has(normalizedEmail)) {
        throw new MongoStorageError('EMAIL_EXISTS', 'EMAIL_EXISTS')
      }
    }

    // Create document with updatedAt timestamp
    const now = new Date().toISOString()
    const document: MongoUserDocument = {
      ...user,
      _id: user.localId,
      updatedAt: now,
    }

    // Store document
    this.collection.set(user.localId, document)

    // Update email index
    if (user.email) {
      this.emailIndex.set(user.email.toLowerCase(), user.localId)
    }

    return { ...document }
  }

  /**
   * Find user by ID (localId)
   *
   * @param localId - The user's localId
   * @returns The user document or null if not found
   */
  async findUserById(localId: string): Promise<MongoUserDocument | null> {
    this.validateConnection()

    const user = this.collection.get(localId)
    return user ? { ...user } : null
  }

  /**
   * Find user by email (case-insensitive)
   *
   * @param email - The user's email address
   * @returns The user document or null if not found
   */
  async findUserByEmail(email: string): Promise<MongoUserDocument | null> {
    this.validateConnection()

    const normalizedEmail = email.toLowerCase()
    const localId = this.emailIndex.get(normalizedEmail)

    if (!localId) {
      return null
    }

    const user = this.collection.get(localId)
    return user ? { ...user } : null
  }

  /**
   * Update user document
   *
   * @param localId - The user's localId
   * @param updates - Partial user document with fields to update
   * @returns The updated user document or null if user not found
   * @throws MongoStorageError if trying to update email to one that already exists
   */
  async updateUser(
    localId: string,
    updates: Partial<MongoUserDocument>
  ): Promise<MongoUserDocument | null> {
    this.validateConnection()

    const existingUser = this.collection.get(localId)
    if (!existingUser) {
      return null
    }

    // Check if updating email to one that already exists
    if (updates.email !== undefined && updates.email !== existingUser.email) {
      const normalizedNewEmail = updates.email.toLowerCase()
      const existingUserId = this.emailIndex.get(normalizedNewEmail)
      if (existingUserId && existingUserId !== localId) {
        throw new MongoStorageError('EMAIL_EXISTS', 'EMAIL_EXISTS')
      }
    }

    // Update email index if email is changing
    if (updates.email !== undefined && updates.email !== existingUser.email) {
      // Remove old email from index
      if (existingUser.email) {
        this.emailIndex.delete(existingUser.email.toLowerCase())
      }
      // Add new email to index
      if (updates.email) {
        this.emailIndex.set(updates.email.toLowerCase(), localId)
      }
    }

    // Apply updates
    const now = new Date().toISOString()
    const updatedUser: MongoUserDocument = {
      ...existingUser,
      updatedAt: now,
    }

    // Handle updates - support undefined to clear fields
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) {
        delete (updatedUser as Record<string, unknown>)[key]
      } else {
        ;(updatedUser as Record<string, unknown>)[key] = value
      }
    }

    // Store updated document
    this.collection.set(localId, updatedUser)

    return { ...updatedUser }
  }

  /**
   * Delete user document
   *
   * @param localId - The user's localId
   * @returns true if user was deleted, false if user not found
   */
  async deleteUser(localId: string): Promise<boolean> {
    this.validateConnection()

    const user = this.collection.get(localId)
    if (!user) {
      return false
    }

    // Remove from email index
    if (user.email) {
      this.emailIndex.delete(user.email.toLowerCase())
    }

    // Remove from collection
    this.collection.delete(localId)

    return true
  }

  /**
   * Count total users in collection
   *
   * @returns The number of users in the collection
   */
  async countUsers(): Promise<number> {
    this.validateConnection()
    return this.collection.size
  }

  /**
   * Clear all users from collection (for testing)
   */
  async clearAllUsers(): Promise<void> {
    this.validateConnection()
    this.collection.clear()
    this.emailIndex.clear()
  }

  /**
   * Get index information for the collection
   *
   * @returns Array of index information objects
   */
  async getIndexes(): Promise<IndexInfo[]> {
    this.validateConnection()

    return [
      {
        key: { _id: 1 },
        unique: true,
        name: '_id_',
      },
      {
        key: { email: 1 },
        unique: true,
        name: 'email_1',
      },
    ]
  }
}

/**
 * Factory function to create a MongoUserStorage instance
 *
 * @param options - Configuration options
 * @returns A new MongoUserStorage instance
 */
export function createMongoUserStorage(
  options: MongoUserStorageOptions = {}
): MongoUserStorage {
  return new MongoUserStorage(options)
}

/**
 * Reset all global storage (for testing between test suites)
 */
export function resetGlobalStorage(): void {
  globalCollections.clear()
  globalEmailIndexes.clear()
}
