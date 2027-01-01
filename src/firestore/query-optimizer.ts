/**
 * Query Optimizer for Firestore SQLite Adapter
 *
 * Provides query analysis, optimization, and caching utilities
 * to improve list() performance.
 */

import type { Value } from './values.js'
import {
  compareValues,
  getNestedFieldValue,
  evaluateWhereClause,
  type WhereClause,
} from './query-utils.js'

// ============================================================================
// Types
// ============================================================================

/**
 * Options for listing documents (subset of SQLiteListOptions)
 */
export interface ListOptions {
  pageSize?: number
  pageToken?: string
  fieldMask?: string[]
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
  where?: WhereClause[]
  startAt?: Record<string, Value>
  startAfter?: Record<string, Value>
}

/**
 * Query plan analysis result
 */
export interface QueryPlan {
  /** Whether an index could be used for this query */
  useIndex: boolean
  /** Whether sorting is required after filtering */
  sortRequired: boolean
  /** Number of filter conditions */
  filterCount: number
  /** Field being sorted on (if any) */
  sortField?: string
  /** Whether pagination uses cursors */
  usesCursor: boolean
  /** Whether binary search can be used for pagination */
  canUseBinarySearch: boolean
  /** Estimated complexity (for logging) */
  estimatedComplexity: 'low' | 'medium' | 'high'
}

/**
 * Cache entry for query results
 */
interface CacheEntry<T> {
  /** Cached results */
  results: T[]
  /** Timestamp when cached */
  timestamp: number
  /** Hash of the query parameters */
  queryHash: string
}

/**
 * Document with fields for optimizer
 */
interface DocumentWithFields {
  name: string
  fields?: Record<string, Value>
}

// ============================================================================
// Query Analysis
// ============================================================================

/**
 * Analyze a query and produce a query plan
 *
 * @param options - List options to analyze
 * @returns Query plan with optimization hints
 */
export function analyzeQuery(options: ListOptions): QueryPlan {
  const filterCount = options.where?.length ?? 0
  const hasOrderBy = !!options.orderBy
  const usesCursor = !!(options.startAt || options.startAfter)
  const hasPageToken = !!options.pageToken

  // Determine if we can use an index
  // Index can be used if:
  // - We have a single equality filter on the sort field, or
  // - We have range filters on the sort field
  let useIndex = false
  if (hasOrderBy && filterCount > 0) {
    const sortFieldFilters = options.where?.filter((w) => w.field === options.orderBy) ?? []
    useIndex = sortFieldFilters.length > 0
  }

  // Sort is required if we have an orderBy clause
  // (unless results are already sorted by that field)
  const sortRequired = hasOrderBy

  // Binary search can be used when:
  // - Results are sorted (either by orderBy or by document name)
  // - We have a cursor (startAt/startAfter) or pageToken
  const canUseBinarySearch = (hasOrderBy || !filterCount) && (usesCursor || hasPageToken)

  // Estimate complexity
  let estimatedComplexity: 'low' | 'medium' | 'high' = 'low'
  if (filterCount > 2 || (filterCount > 0 && sortRequired && !useIndex)) {
    estimatedComplexity = 'high'
  } else if (filterCount > 0 || sortRequired) {
    estimatedComplexity = 'medium'
  }

  return {
    useIndex,
    sortRequired,
    filterCount,
    sortField: options.orderBy,
    usesCursor,
    canUseBinarySearch,
    estimatedComplexity,
  }
}

/**
 * Log query plan for debugging
 *
 * @param plan - Query plan to log
 * @param collectionPath - Collection being queried
 */
export function logQueryPlan(plan: QueryPlan, collectionPath: string): void {
  if (process.env.FIRESTORE_DEBUG_QUERIES === 'true') {
    console.log('[QueryOptimizer] Query plan for', collectionPath, {
      useIndex: plan.useIndex,
      sortRequired: plan.sortRequired,
      filterCount: plan.filterCount,
      sortField: plan.sortField,
      usesCursor: plan.usesCursor,
      canUseBinarySearch: plan.canUseBinarySearch,
      complexity: plan.estimatedComplexity,
    })
  }
}

// ============================================================================
// Query Result Cache
// ============================================================================

/**
 * Simple LRU cache for query results
 */
export class QueryCache<T> {
  private cache = new Map<string, CacheEntry<T>>()
  private maxSize: number
  private ttlMs: number

  /**
   * Create a new query cache
   *
   * @param maxSize - Maximum number of entries to cache (default: 100)
   * @param ttlMs - Time-to-live in milliseconds (default: 5000)
   */
  constructor(maxSize = 100, ttlMs = 5000) {
    this.maxSize = maxSize
    this.ttlMs = ttlMs
  }

  /**
   * Generate a cache key from list options
   */
  generateKey(collectionPath: string, options?: ListOptions): string {
    const parts = [collectionPath]

    if (options) {
      if (options.orderBy) parts.push(`ob:${options.orderBy}`)
      if (options.orderDirection) parts.push(`od:${options.orderDirection}`)
      if (options.where?.length) {
        const whereKey = options.where
          .map((w) => `${w.field}${w.op}${JSON.stringify(w.value)}`)
          .sort()
          .join('|')
        parts.push(`w:${whereKey}`)
      }
    }

    return parts.join(':')
  }

  /**
   * Get cached results if available and not expired
   */
  get(key: string): T[] | null {
    const entry = this.cache.get(key)
    if (!entry) return null

    // Check if expired
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.cache.delete(key)
      return null
    }

    // Move to end (LRU)
    this.cache.delete(key)
    this.cache.set(key, entry)

    return entry.results
  }

  /**
   * Store results in cache
   */
  set(key: string, results: T[]): void {
    // Evict oldest entry if at capacity
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value
      if (firstKey) {
        this.cache.delete(firstKey)
      }
    }

    this.cache.set(key, {
      results: [...results], // Copy to prevent mutation
      timestamp: Date.now(),
      queryHash: key,
    })
  }

  /**
   * Invalidate all cache entries for a collection
   */
  invalidateCollection(collectionPath: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(collectionPath)) {
        this.cache.delete(key)
      }
    }
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * Get cache statistics
   */
  stats(): { size: number; maxSize: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
    }
  }
}

// ============================================================================
// Optimized List Operations
// ============================================================================

/**
 * Binary search to find the insertion point for a value in a sorted array
 *
 * @param items - Sorted array of items
 * @param getValue - Function to extract the comparable value from an item
 * @param targetValue - Value to search for
 * @param direction - Sort direction ('asc' or 'desc')
 * @returns Index where the target would be inserted to maintain sort order
 */
export function binarySearchIndex<T>(
  items: T[],
  getValue: (item: T) => Value | undefined,
  targetValue: Value | undefined,
  direction: 'asc' | 'desc' = 'asc'
): number {
  if (items.length === 0) return 0

  let low = 0
  let high = items.length

  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    const midValue = getValue(items[mid])
    const comparison = compareValues(midValue, targetValue)

    const adjustedComparison = direction === 'desc' ? -comparison : comparison

    if (adjustedComparison < 0) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  return low
}

/**
 * Check if an array is already sorted by a given field
 *
 * @param items - Array to check
 * @param getValue - Function to extract the comparable value
 * @param direction - Expected sort direction
 * @returns True if array is sorted
 */
export function isSorted<T>(
  items: T[],
  getValue: (item: T) => Value | undefined,
  direction: 'asc' | 'desc' = 'asc'
): boolean {
  if (items.length <= 1) return true

  for (let i = 1; i < items.length; i++) {
    const prev = getValue(items[i - 1])
    const curr = getValue(items[i])
    const comparison = compareValues(prev, curr)

    if (direction === 'asc' && comparison > 0) return false
    if (direction === 'desc' && comparison < 0) return false
  }

  return true
}

/**
 * Optimized list operation that applies filters, sorting, and pagination efficiently
 *
 * @param items - Array of documents to process
 * @param options - List options
 * @returns Optimized result array
 */
export function optimizeList<T extends DocumentWithFields>(
  items: T[],
  options: ListOptions
): T[] {
  const plan = analyzeQuery(options)
  let result = items

  // Step 1: Apply where clause filtering
  if (options.where && options.where.length > 0) {
    result = result.filter((doc) => {
      return options.where!.every((clause) => evaluateWhereClause(doc, clause))
    })
  }

  // Step 2: Apply sorting (with optimization)
  const orderBy = options.orderBy
  const orderDirection = options.orderDirection || 'asc'

  if (orderBy) {
    // Check if already sorted to skip sort operation
    const getValue = (doc: T) => getNestedFieldValue(doc.fields || {}, orderBy)

    if (!isSorted(result, getValue, orderDirection)) {
      result = [...result].sort((a, b) => {
        const aValue = getValue(a)
        const bValue = getValue(b)
        const comparison = compareValues(aValue, bValue)
        return orderDirection === 'desc' ? -comparison : comparison
      })
    }
  } else {
    // Default sort by document name
    const isNameSorted = isSorted(
      result,
      (doc) => ({ stringValue: doc.name }),
      'asc'
    )

    if (!isNameSorted) {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name))
    }
  }

  // Step 3: Apply cursor-based pagination with binary search
  let startIndex = 0

  if (options.startAt || options.startAfter) {
    const cursor = options.startAt || options.startAfter
    const isInclusive = !!options.startAt

    if (orderBy && cursor && plan.canUseBinarySearch) {
      const cursorValue = cursor[orderBy]
      const getValue = (doc: T) => getNestedFieldValue(doc.fields || {}, orderBy)

      // Use binary search for efficient cursor positioning
      startIndex = binarySearchIndex(result, getValue, cursorValue, orderDirection)

      // Adjust for inclusive/exclusive
      if (!isInclusive && startIndex < result.length) {
        const valueAtIndex = getValue(result[startIndex])
        if (compareValues(valueAtIndex, cursorValue) === 0) {
          // Find the first item after all equal values
          while (
            startIndex < result.length &&
            compareValues(getValue(result[startIndex]), cursorValue) === 0
          ) {
            startIndex++
          }
        }
      }
    } else if (orderBy && cursor) {
      // Fallback to linear search
      const cursorValue = cursor[orderBy]
      startIndex = result.findIndex((doc) => {
        const docValue = getNestedFieldValue(doc.fields || {}, orderBy)
        const comparison = compareValues(docValue, cursorValue)

        if (orderDirection === 'desc') {
          return isInclusive ? comparison <= 0 : comparison < 0
        } else {
          return isInclusive ? comparison >= 0 : comparison > 0
        }
      })
      if (startIndex === -1) {
        startIndex = result.length
      }
    }
  } else if (options.pageToken && plan.canUseBinarySearch) {
    // Use binary search for page token (sorted by name)
    const getValue = (doc: T) => ({ stringValue: doc.name })
    const targetValue = { stringValue: options.pageToken }

    startIndex = binarySearchIndex(result, getValue, targetValue, 'asc')

    // Page token is exclusive, so find the item after the token
    while (
      startIndex < result.length &&
      result[startIndex].name <= options.pageToken
    ) {
      startIndex++
    }
  } else if (options.pageToken) {
    // Fallback to linear search for page token
    const tokenIndex = result.findIndex((doc) => doc.name === options.pageToken)
    if (tokenIndex !== -1) {
      startIndex = tokenIndex + 1
    }
  }

  // Step 4: Apply page size limit
  if (startIndex > 0 || options.pageSize) {
    const pageSize = options.pageSize || result.length
    result = result.slice(startIndex, startIndex + pageSize)
  }

  return result
}

/**
 * Create a shared query cache instance
 */
export function createQueryCache<T>(maxSize = 100, ttlMs = 5000): QueryCache<T> {
  return new QueryCache<T>(maxSize, ttlMs)
}
