/**
 * Query Utilities for Firestore
 *
 * This module contains utility functions for query building and evaluation,
 * extracted from the SQLite adapter to promote reusability.
 */

import type { Value } from './values.js'

/**
 * Where clause for filtering documents
 */
export interface WhereClause {
  /** Field path to filter on (supports dot notation for nested fields) */
  field: string
  /** Comparison operator */
  op: '==' | '!=' | '>' | '<' | '>=' | '<=' | 'array-contains' | 'in' | 'not-in'
  /** Value to compare against */
  value: Value
}

/**
 * Document structure with fields
 */
export interface DocumentWithFields {
  fields?: Record<string, Value>
}

// ============================================================================
// Value Comparison and Extraction
// ============================================================================

/**
 * Extract a primitive value from a Firestore Value
 *
 * @param value - Firestore Value to extract from
 * @returns Primitive value (string, number, boolean, or null)
 */
export function extractPrimitiveValue(value: Value): string | number | boolean | null {
  if (value.nullValue !== undefined) return null
  if (value.booleanValue !== undefined) return value.booleanValue
  if (value.integerValue !== undefined) return parseInt(value.integerValue, 10)
  if (value.doubleValue !== undefined) return value.doubleValue
  if (value.stringValue !== undefined) return value.stringValue
  if (value.timestampValue !== undefined) return value.timestampValue
  if (value.referenceValue !== undefined) return value.referenceValue
  return null
}

/**
 * Compare two Firestore values for sorting
 *
 * @param a - First value to compare
 * @param b - Second value to compare
 * @returns Negative if a < b, positive if a > b, zero if equal
 */
export function compareValues(a: Value | undefined, b: Value | undefined): number {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return -1
  if (b === undefined) return 1

  // Extract primitive values for comparison
  const aVal = extractPrimitiveValue(a)
  const bVal = extractPrimitiveValue(b)

  if (aVal === null && bVal === null) return 0
  if (aVal === null) return -1
  if (bVal === null) return 1

  if (typeof aVal === 'string' && typeof bVal === 'string') {
    return aVal.localeCompare(bVal)
  }

  if (typeof aVal === 'number' && typeof bVal === 'number') {
    return aVal - bVal
  }

  if (typeof aVal === 'boolean' && typeof bVal === 'boolean') {
    return (aVal ? 1 : 0) - (bVal ? 1 : 0)
  }

  // Fallback to string comparison
  return String(aVal).localeCompare(String(bVal))
}

/**
 * Check if two Firestore values are equal
 *
 * @param a - First value to compare
 * @param b - Second value to compare
 * @returns True if values are equal, false otherwise
 */
export function valuesEqual(a: Value | undefined, b: Value | undefined): boolean {
  if (a === undefined && b === undefined) return true
  if (a === undefined || b === undefined) return false

  const aVal = extractPrimitiveValue(a)
  const bVal = extractPrimitiveValue(b)

  return aVal === bVal
}

// ============================================================================
// Field Path Navigation
// ============================================================================

/**
 * Get a nested field value using dot notation
 *
 * @param fields - Record of fields to navigate
 * @param fieldPath - Dot-separated field path (e.g., "user.name")
 * @returns Value at the field path, or undefined if not found
 */
export function getNestedFieldValue(
  fields: Record<string, Value>,
  fieldPath: string
): Value | undefined {
  const parts = fieldPath.split('.')

  if (parts.length === 1) {
    return fields[fieldPath]
  }

  // Navigate through nested maps
  let current: Record<string, Value> | undefined = fields

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]
    const value = current?.[part]

    if (value?.mapValue?.fields) {
      current = value.mapValue.fields
    } else {
      return undefined
    }
  }

  return current?.[parts[parts.length - 1]]
}

/**
 * Apply a field mask to filter fields
 *
 * @param fields - Record of all fields
 * @param mask - Array of field paths to include
 * @returns Filtered record containing only masked fields
 */
export function applyFieldMask(
  fields: Record<string, Value>,
  mask: string[]
): Record<string, Value> {
  const result: Record<string, Value> = {}

  for (const fieldPath of mask) {
    const value = getNestedFieldValue(fields, fieldPath)
    if (value !== undefined) {
      setNestedFieldValue(result, fieldPath, value)
    }
  }

  return result
}

/**
 * Set a nested field value using dot notation
 *
 * @param fields - Record of fields to modify
 * @param fieldPath - Dot-separated field path (e.g., "user.name")
 * @param value - Value to set at the field path
 */
export function setNestedFieldValue(
  fields: Record<string, Value>,
  fieldPath: string,
  value: Value
): void {
  const parts = fieldPath.split('.')

  if (parts.length === 1) {
    fields[fieldPath] = value
    return
  }

  // Navigate and create nested maps as needed
  let current = fields

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]

    if (!current[part]) {
      current[part] = { mapValue: { fields: {} } }
    }

    if (!current[part].mapValue) {
      current[part] = { mapValue: { fields: {} } }
    }

    if (!current[part].mapValue!.fields) {
      current[part].mapValue!.fields = {}
    }

    current = current[part].mapValue!.fields!
  }

  current[parts[parts.length - 1]] = value
}

// ============================================================================
// Array Operations
// ============================================================================

/**
 * Check if an array field contains a specific value
 *
 * @param fieldValue - Array field value to search in
 * @param searchValue - Value to search for
 * @returns True if the array contains the value, false otherwise
 */
export function arrayContains(fieldValue: Value | undefined, searchValue: Value): boolean {
  if (!fieldValue?.arrayValue?.values) return false

  return fieldValue.arrayValue.values.some((v) => valuesEqual(v, searchValue))
}

/**
 * Check if a field value is in an array of values
 *
 * @param fieldValue - Value to search for
 * @param arrayValue - Array value to search in
 * @returns True if the value is in the array, false otherwise
 */
export function valueInArray(fieldValue: Value | undefined, arrayValue: Value): boolean {
  if (!arrayValue?.arrayValue?.values) return false

  return arrayValue.arrayValue.values.some((v) => valuesEqual(fieldValue, v))
}

// ============================================================================
// Where Clause Evaluation
// ============================================================================

/**
 * Evaluate a where clause against a document
 *
 * @param doc - Document to evaluate against
 * @param clause - Where clause to evaluate
 * @returns True if the document matches the clause, false otherwise
 */
export function evaluateWhereClause(doc: DocumentWithFields, clause: WhereClause): boolean {
  const fieldValue = getNestedFieldValue(doc.fields || {}, clause.field)
  const compareValue = clause.value

  switch (clause.op) {
    case '==':
      return valuesEqual(fieldValue, compareValue)
    case '!=':
      return !valuesEqual(fieldValue, compareValue)
    case '>':
      return compareValues(fieldValue, compareValue) > 0
    case '<':
      return compareValues(fieldValue, compareValue) < 0
    case '>=':
      return compareValues(fieldValue, compareValue) >= 0
    case '<=':
      return compareValues(fieldValue, compareValue) <= 0
    case 'array-contains':
      return arrayContains(fieldValue, compareValue)
    case 'in':
      return valueInArray(fieldValue, compareValue)
    case 'not-in':
      return !valueInArray(fieldValue, compareValue)
    default:
      return false
  }
}
