/**
 * Firebase Security Rules Type Checking Utilities
 *
 * This module provides type checking utilities for the 'is' operator
 * in Firebase Security Rules expressions.
 */

/**
 * All valid Firebase Security Rules types
 */
export type RulesType =
  | 'string'
  | 'int'
  | 'float'
  | 'number'
  | 'bool'
  | 'list'
  | 'map'
  | 'timestamp'
  | 'null'
  | 'bytes'
  | 'path'
  | 'duration'
  | 'latlng'

/**
 * Gets the Firebase Security Rules type of a value.
 * Returns 'unknown' if the value doesn't match any known type.
 */
export function getValueType(value: unknown): RulesType | 'unknown' {
  if (value === null) {
    return 'null'
  }

  if (typeof value === 'string') {
    return 'string'
  }

  if (typeof value === 'boolean') {
    return 'bool'
  }

  if (typeof value === 'number') {
    if (isNaN(value)) {
      return 'unknown'
    }
    return Number.isInteger(value) ? 'int' : 'float'
  }

  if (Array.isArray(value)) {
    return 'list'
  }

  if (typeof value === 'object' && value !== null) {
    // Check for timestamp (Firebase timestamp object with toMillis, seconds, and nanos)
    if (
      'toMillis' in value &&
      typeof (value as Record<string, unknown>).toMillis === 'function' &&
      'seconds' in value &&
      'nanos' in value
    ) {
      return 'timestamp'
    }

    // Check for bytes (Uint8Array or Buffer-like object)
    if (value instanceof Uint8Array || (value as Record<string, unknown>)._binaryString !== undefined) {
      return 'bytes'
    }

    // Check for path (has segments property that is an array)
    if ('segments' in value && Array.isArray((value as Record<string, unknown>).segments)) {
      return 'path'
    }

    // Check for duration (has seconds and nanos but no toMillis)
    if (
      'seconds' in value &&
      'nanos' in value &&
      !('toMillis' in value)
    ) {
      return 'duration'
    }

    // Check for latlng (has latitude and longitude properties)
    if (
      'latitude' in value &&
      'longitude' in value &&
      typeof (value as Record<string, unknown>).latitude === 'number' &&
      typeof (value as Record<string, unknown>).longitude === 'number'
    ) {
      return 'latlng'
    }

    // Default to map for other objects
    return 'map'
  }

  return 'unknown'
}

/**
 * Checks if a value is of the specified Firebase Security Rules type.
 * Supports: string, int, float, number, bool, list, map, timestamp, null, bytes, path, duration, latlng
 */
export function checkType(value: unknown, typeName: string): boolean {
  switch (typeName) {
    case 'string':
      return isString(value)
    case 'int':
      return isInt(value)
    case 'float':
      return isFloat(value)
    case 'number':
      return isNumber(value)
    case 'bool':
      return isBool(value)
    case 'list':
      return isList(value)
    case 'map':
      return isMap(value)
    case 'timestamp':
      return isTimestamp(value)
    case 'null':
      return isNull(value)
    case 'bytes':
      return isBytes(value)
    case 'path':
      return isPath(value)
    case 'duration':
      return isDuration(value)
    case 'latlng':
      return isLatLng(value)
    default:
      return false
  }
}

/**
 * Type guard: checks if a value is a string
 */
export function isString(value: unknown): value is string {
  return typeof value === 'string'
}

/**
 * Type guard: checks if a value is an integer
 */
export function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

/**
 * Type guard: checks if a value is a float (non-integer number)
 */
export function isFloat(value: unknown): value is number {
  return typeof value === 'number' && !Number.isInteger(value) && !isNaN(value)
}

/**
 * Type guard: checks if a value is any number (int or float)
 */
export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && !isNaN(value)
}

/**
 * Type guard: checks if a value is a boolean
 */
export function isBool(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

/**
 * Type guard: checks if a value is a list (array)
 */
export function isList(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

/**
 * Type guard: checks if a value is a map (object, not array, not null)
 */
export function isMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Checks if a value is a Firebase timestamp object.
 * Timestamps have toMillis function, seconds, and nanos properties.
 */
export function isTimestamp(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as Record<string, unknown>).toMillis === 'function' &&
    'seconds' in value &&
    'nanos' in value
  )
}

/**
 * Type guard: checks if a value is null
 */
export function isNull(value: unknown): value is null {
  return value === null
}

/**
 * Checks if a value is a bytes type (Uint8Array or similar)
 */
export function isBytes(value: unknown): boolean {
  return (
    value instanceof Uint8Array ||
    (typeof value === 'object' &&
      value !== null &&
      (value as Record<string, unknown>)._binaryString !== undefined)
  )
}

/**
 * Checks if a value is a path type (has segments array)
 */
export function isPath(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'segments' in value &&
    Array.isArray((value as Record<string, unknown>).segments)
  )
}

/**
 * Checks if a value is a duration type (has seconds and nanos but not toMillis)
 */
export function isDuration(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    'nanos' in value &&
    !('toMillis' in value)
  )
}

/**
 * Checks if a value is a latlng type (has latitude and longitude number properties)
 */
export function isLatLng(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'latitude' in value &&
    'longitude' in value &&
    typeof (value as Record<string, unknown>).latitude === 'number' &&
    typeof (value as Record<string, unknown>).longitude === 'number'
  )
}
