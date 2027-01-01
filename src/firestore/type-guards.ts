/**
 * Type Guards for Firestore Value Discriminated Unions
 *
 * This module provides type guards for safely narrowing Firestore Value types.
 * Each type guard checks for the presence of a specific value type field and
 * narrows the type accordingly.
 *
 * The Value type is a discriminated union where exactly one field is set,
 * representing the value's type (nullValue, booleanValue, integerValue, etc.).
 */

import type { Value, GeoPoint, ArrayValue, MapValue } from './values'

// =============================================================================
// Individual Value Type Guards
// =============================================================================

/**
 * Type guard for null values.
 * Checks if the Value contains a nullValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains nullValue
 *
 * @example
 * ```typescript
 * const value: Value = { nullValue: null }
 * if (isNullValue(value)) {
 *   // TypeScript knows value.nullValue is null
 *   console.log(value.nullValue) // null
 * }
 * ```
 */
export function isNullValue(value: Value): value is { nullValue: null } {
  return 'nullValue' in value
}

/**
 * Type guard for boolean values.
 * Checks if the Value contains a booleanValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains booleanValue
 *
 * @example
 * ```typescript
 * const value: Value = { booleanValue: true }
 * if (isBooleanValue(value)) {
 *   // TypeScript knows value.booleanValue is boolean
 *   console.log(value.booleanValue) // true
 * }
 * ```
 */
export function isBooleanValue(value: Value): value is { booleanValue: boolean } {
  return 'booleanValue' in value
}

/**
 * Type guard for integer values.
 * Checks if the Value contains an integerValue field.
 *
 * Note: Firestore represents integers as strings to preserve 64-bit precision.
 *
 * @param value - The Value to check
 * @returns true if value contains integerValue
 *
 * @example
 * ```typescript
 * const value: Value = { integerValue: '42' }
 * if (isIntegerValue(value)) {
 *   // TypeScript knows value.integerValue is string
 *   const num = parseInt(value.integerValue, 10) // 42
 * }
 * ```
 */
export function isIntegerValue(value: Value): value is { integerValue: string } {
  return 'integerValue' in value
}

/**
 * Type guard for double (floating-point) values.
 * Checks if the Value contains a doubleValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains doubleValue
 *
 * @example
 * ```typescript
 * const value: Value = { doubleValue: 3.14 }
 * if (isDoubleValue(value)) {
 *   // TypeScript knows value.doubleValue is number
 *   console.log(value.doubleValue * 2) // 6.28
 * }
 * ```
 */
export function isDoubleValue(value: Value): value is { doubleValue: number } {
  return 'doubleValue' in value
}

/**
 * Type guard for string values.
 * Checks if the Value contains a stringValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains stringValue
 *
 * @example
 * ```typescript
 * const value: Value = { stringValue: 'hello' }
 * if (isStringValue(value)) {
 *   // TypeScript knows value.stringValue is string
 *   console.log(value.stringValue.toUpperCase()) // 'HELLO'
 * }
 * ```
 */
export function isStringValue(value: Value): value is { stringValue: string } {
  return 'stringValue' in value
}

/**
 * Type guard for timestamp values.
 * Checks if the Value contains a timestampValue field.
 *
 * Timestamp values are stored as RFC3339 UTC timestamp strings.
 *
 * @param value - The Value to check
 * @returns true if value contains timestampValue
 *
 * @example
 * ```typescript
 * const value: Value = { timestampValue: '2024-01-01T00:00:00.000Z' }
 * if (isTimestampValue(value)) {
 *   // TypeScript knows value.timestampValue is string
 *   const date = new Date(value.timestampValue)
 * }
 * ```
 */
export function isTimestampValue(value: Value): value is { timestampValue: string } {
  return 'timestampValue' in value
}

/**
 * Type guard for bytes values.
 * Checks if the Value contains a bytesValue field.
 *
 * Bytes values are stored as base64-encoded strings.
 *
 * @param value - The Value to check
 * @returns true if value contains bytesValue
 *
 * @example
 * ```typescript
 * const value: Value = { bytesValue: 'SGVsbG8gV29ybGQ=' }
 * if (isBytesValue(value)) {
 *   // TypeScript knows value.bytesValue is string (base64)
 *   const bytes = Buffer.from(value.bytesValue, 'base64')
 * }
 * ```
 */
export function isBytesValue(value: Value): value is { bytesValue: string } {
  return 'bytesValue' in value
}

/**
 * Type guard for reference values.
 * Checks if the Value contains a referenceValue field.
 *
 * Reference values are document paths in the format:
 * projects/{project}/databases/{database}/documents/{path}
 *
 * @param value - The Value to check
 * @returns true if value contains referenceValue
 *
 * @example
 * ```typescript
 * const value: Value = {
 *   referenceValue: 'projects/my-project/databases/(default)/documents/users/user123'
 * }
 * if (isReferenceValue(value)) {
 *   // TypeScript knows value.referenceValue is string
 *   console.log(value.referenceValue)
 * }
 * ```
 */
export function isReferenceValue(value: Value): value is { referenceValue: string } {
  return 'referenceValue' in value
}

/**
 * Type guard for geopoint values.
 * Checks if the Value contains a geoPointValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains geoPointValue
 *
 * @example
 * ```typescript
 * const value: Value = {
 *   geoPointValue: { latitude: 37.7749, longitude: -122.4194 }
 * }
 * if (isGeoPointValue(value)) {
 *   // TypeScript knows value.geoPointValue is GeoPoint
 *   console.log(value.geoPointValue.latitude) // 37.7749
 * }
 * ```
 */
export function isGeoPointValue(value: Value): value is { geoPointValue: GeoPoint } {
  return 'geoPointValue' in value
}

/**
 * Type guard for array values.
 * Checks if the Value contains an arrayValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains arrayValue
 *
 * @example
 * ```typescript
 * const value: Value = {
 *   arrayValue: {
 *     values: [{ stringValue: 'a' }, { stringValue: 'b' }]
 *   }
 * }
 * if (isArrayValue(value)) {
 *   // TypeScript knows value.arrayValue is ArrayValue
 *   const items = value.arrayValue.values || []
 * }
 * ```
 */
export function isArrayValue(value: Value): value is { arrayValue: ArrayValue } {
  return 'arrayValue' in value
}

/**
 * Type guard for map values.
 * Checks if the Value contains a mapValue field.
 *
 * @param value - The Value to check
 * @returns true if value contains mapValue
 *
 * @example
 * ```typescript
 * const value: Value = {
 *   mapValue: {
 *     fields: {
 *       name: { stringValue: 'John' },
 *       age: { integerValue: '30' }
 *     }
 *   }
 * }
 * if (isMapValue(value)) {
 *   // TypeScript knows value.mapValue is MapValue
 *   const fields = value.mapValue.fields || {}
 * }
 * ```
 */
export function isMapValue(value: Value): value is { mapValue: MapValue } {
  return 'mapValue' in value
}

// =============================================================================
// Composite Type Guards
// =============================================================================

/**
 * Type guard for numeric values (integer or double).
 * Checks if the Value contains either integerValue or doubleValue.
 *
 * @param value - The Value to check
 * @returns true if value is a numeric type
 *
 * @example
 * ```typescript
 * const intValue: Value = { integerValue: '42' }
 * const doubleValue: Value = { doubleValue: 3.14 }
 *
 * if (isNumericValue(intValue)) {
 *   // Could be integer or double
 * }
 * ```
 */
export function isNumericValue(
  value: Value
): value is { integerValue: string } | { doubleValue: number } {
  return 'integerValue' in value || 'doubleValue' in value
}

/**
 * Type guard for primitive values (null, boolean, integer, double, string).
 * Checks if the Value is a primitive type (not composite like array or map).
 *
 * @param value - The Value to check
 * @returns true if value is a primitive type
 *
 * @example
 * ```typescript
 * const value: Value = { stringValue: 'hello' }
 * if (isPrimitiveValue(value)) {
 *   // Is null, boolean, integer, double, or string
 * }
 * ```
 */
export function isPrimitiveValue(
  value: Value
): value is
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string } {
  return (
    'nullValue' in value ||
    'booleanValue' in value ||
    'integerValue' in value ||
    'doubleValue' in value ||
    'stringValue' in value
  )
}

/**
 * Type guard for composite values (array or map).
 * Checks if the Value is a composite type containing other values.
 *
 * @param value - The Value to check
 * @returns true if value is a composite type
 *
 * @example
 * ```typescript
 * const value: Value = {
 *   arrayValue: { values: [{ stringValue: 'a' }] }
 * }
 * if (isCompositeValue(value)) {
 *   // Is array or map
 * }
 * ```
 */
export function isCompositeValue(
  value: Value
): value is { arrayValue: ArrayValue } | { mapValue: MapValue } {
  return 'arrayValue' in value || 'mapValue' in value
}

// =============================================================================
// Helper Functions for Type Extraction
// =============================================================================

/**
 * Gets the type name of a Value.
 * Returns a string indicating which type field is set.
 *
 * @param value - The Value to check
 * @returns The type name (e.g., 'string', 'integer', 'array')
 *
 * @example
 * ```typescript
 * getValueType({ stringValue: 'hello' }) // 'string'
 * getValueType({ integerValue: '42' }) // 'integer'
 * getValueType({ arrayValue: { values: [] } }) // 'array'
 * ```
 */
export function getValueType(value: Value): ValueTypeName {
  if ('nullValue' in value) return 'null'
  if ('booleanValue' in value) return 'boolean'
  if ('integerValue' in value) return 'integer'
  if ('doubleValue' in value) return 'double'
  if ('stringValue' in value) return 'string'
  if ('timestampValue' in value) return 'timestamp'
  if ('bytesValue' in value) return 'bytes'
  if ('referenceValue' in value) return 'reference'
  if ('geoPointValue' in value) return 'geopoint'
  if ('arrayValue' in value) return 'array'
  if ('mapValue' in value) return 'map'

  // TypeScript exhaustiveness check
  const _exhaustive: never = value
  throw new Error(`Unknown Value type: ${JSON.stringify(_exhaustive)}`)
}

/**
 * Type name literals for Value types
 */
export type ValueTypeName =
  | 'null'
  | 'boolean'
  | 'integer'
  | 'double'
  | 'string'
  | 'timestamp'
  | 'bytes'
  | 'reference'
  | 'geopoint'
  | 'array'
  | 'map'

/**
 * Checks if a Value matches a specific type name.
 *
 * @param value - The Value to check
 * @param typeName - The expected type name
 * @returns true if the value matches the type
 *
 * @example
 * ```typescript
 * const value: Value = { stringValue: 'hello' }
 * isValueType(value, 'string') // true
 * isValueType(value, 'integer') // false
 * ```
 */
export function isValueType(value: Value, typeName: ValueTypeName): boolean {
  return getValueType(value) === typeName
}

// =============================================================================
// Type Assertion Helpers
// =============================================================================

/**
 * Asserts that a Value is of a specific type, throwing if it's not.
 * Useful for cases where you expect a specific type and want to fail fast.
 *
 * @param value - The Value to check
 * @param typeName - The expected type name
 * @param message - Optional custom error message
 * @throws Error if the value is not of the expected type
 *
 * @example
 * ```typescript
 * const value: Value = { stringValue: 'hello' }
 * assertValueType(value, 'string') // passes
 * assertValueType(value, 'integer') // throws Error
 * ```
 */
export function assertValueType(
  value: Value,
  typeName: ValueTypeName,
  message?: string
): asserts value is Value {
  const actualType = getValueType(value)
  if (actualType !== typeName) {
    throw new Error(
      message || `Expected Value type '${typeName}', got '${actualType}'`
    )
  }
}

/**
 * Asserts that a Value is a string value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not a string
 */
export function assertStringValue(
  value: Value
): asserts value is { stringValue: string } {
  if (!isStringValue(value)) {
    throw new Error(`Expected stringValue, got ${getValueType(value)}`)
  }
}

/**
 * Asserts that a Value is an integer value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not an integer
 */
export function assertIntegerValue(
  value: Value
): asserts value is { integerValue: string } {
  if (!isIntegerValue(value)) {
    throw new Error(`Expected integerValue, got ${getValueType(value)}`)
  }
}

/**
 * Asserts that a Value is a double value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not a double
 */
export function assertDoubleValue(
  value: Value
): asserts value is { doubleValue: number } {
  if (!isDoubleValue(value)) {
    throw new Error(`Expected doubleValue, got ${getValueType(value)}`)
  }
}

/**
 * Asserts that a Value is a boolean value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not a boolean
 */
export function assertBooleanValue(
  value: Value
): asserts value is { booleanValue: boolean } {
  if (!isBooleanValue(value)) {
    throw new Error(`Expected booleanValue, got ${getValueType(value)}`)
  }
}

/**
 * Asserts that a Value is an array value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not an array
 */
export function assertArrayValue(
  value: Value
): asserts value is { arrayValue: ArrayValue } {
  if (!isArrayValue(value)) {
    throw new Error(`Expected arrayValue, got ${getValueType(value)}`)
  }
}

/**
 * Asserts that a Value is a map value.
 *
 * @param value - The Value to check
 * @throws Error if the value is not a map
 */
export function assertMapValue(
  value: Value
): asserts value is { mapValue: MapValue } {
  if (!isMapValue(value)) {
    throw new Error(`Expected mapValue, got ${getValueType(value)}`)
  }
}

// =============================================================================
// Pattern Matching Utilities
// =============================================================================

/**
 * Match handler for exhaustive pattern matching on Value types.
 */
export interface ValueMatchHandlers<T> {
  null: (value: null) => T
  boolean: (value: boolean) => T
  integer: (value: string) => T
  double: (value: number) => T
  string: (value: string) => T
  timestamp: (value: string) => T
  bytes: (value: string) => T
  reference: (value: string) => T
  geopoint: (value: GeoPoint) => T
  array: (value: ArrayValue) => T
  map: (value: MapValue) => T
}

/**
 * Performs exhaustive pattern matching on a Value.
 * Provides a functional style for handling all possible Value types.
 *
 * @param value - The Value to match
 * @param handlers - Handler functions for each value type
 * @returns The result from the matched handler
 *
 * @example
 * ```typescript
 * const result = matchValue({ stringValue: 'hello' }, {
 *   null: () => 'is null',
 *   boolean: (v) => `is boolean: ${v}`,
 *   integer: (v) => `is integer: ${v}`,
 *   double: (v) => `is double: ${v}`,
 *   string: (v) => `is string: ${v.toUpperCase()}`,
 *   timestamp: (v) => `is timestamp: ${v}`,
 *   bytes: (v) => `is bytes: ${v}`,
 *   reference: (v) => `is reference: ${v}`,
 *   geopoint: (v) => `is geopoint: ${v.latitude},${v.longitude}`,
 *   array: (v) => `is array of ${v.values?.length || 0}`,
 *   map: (v) => `is map with ${Object.keys(v.fields || {}).length} keys`,
 * })
 * // result: 'is string: HELLO'
 * ```
 */
export function matchValue<T>(value: Value, handlers: ValueMatchHandlers<T>): T {
  if ('nullValue' in value) return handlers.null(value.nullValue)
  if ('booleanValue' in value) return handlers.boolean(value.booleanValue)
  if ('integerValue' in value) return handlers.integer(value.integerValue)
  if ('doubleValue' in value) return handlers.double(value.doubleValue)
  if ('stringValue' in value) return handlers.string(value.stringValue)
  if ('timestampValue' in value) return handlers.timestamp(value.timestampValue)
  if ('bytesValue' in value) return handlers.bytes(value.bytesValue)
  if ('referenceValue' in value) return handlers.reference(value.referenceValue)
  if ('geoPointValue' in value) return handlers.geopoint(value.geoPointValue)
  if ('arrayValue' in value) return handlers.array(value.arrayValue)
  if ('mapValue' in value) return handlers.map(value.mapValue)

  // TypeScript exhaustiveness check
  const _exhaustive: never = value
  throw new Error(`Unhandled Value type: ${JSON.stringify(_exhaustive)}`)
}

/**
 * Partial match handler for pattern matching on specific Value types.
 * Unhandled types fall through to the default handler.
 */
export type PartialValueMatchHandlers<T> = Partial<ValueMatchHandlers<T>> & {
  default: (value: Value) => T
}

/**
 * Performs partial pattern matching on a Value with a default handler.
 * Allows handling only specific types and falling back to default for others.
 *
 * @param value - The Value to match
 * @param handlers - Partial handler functions with a required default
 * @returns The result from the matched or default handler
 *
 * @example
 * ```typescript
 * const result = matchValuePartial({ integerValue: '42' }, {
 *   string: (v) => `string: ${v}`,
 *   integer: (v) => `integer: ${v}`,
 *   default: (v) => `other: ${getValueType(v)}`,
 * })
 * // result: 'integer: 42'
 * ```
 */
export function matchValuePartial<T>(
  value: Value,
  handlers: PartialValueMatchHandlers<T>
): T {
  if ('nullValue' in value && handlers.null) return handlers.null(value.nullValue)
  if ('booleanValue' in value && handlers.boolean)
    return handlers.boolean(value.booleanValue)
  if ('integerValue' in value && handlers.integer)
    return handlers.integer(value.integerValue)
  if ('doubleValue' in value && handlers.double)
    return handlers.double(value.doubleValue)
  if ('stringValue' in value && handlers.string)
    return handlers.string(value.stringValue)
  if ('timestampValue' in value && handlers.timestamp)
    return handlers.timestamp(value.timestampValue)
  if ('bytesValue' in value && handlers.bytes) return handlers.bytes(value.bytesValue)
  if ('referenceValue' in value && handlers.reference)
    return handlers.reference(value.referenceValue)
  if ('geoPointValue' in value && handlers.geopoint)
    return handlers.geopoint(value.geoPointValue)
  if ('arrayValue' in value && handlers.array)
    return handlers.array(value.arrayValue)
  if ('mapValue' in value && handlers.map) return handlers.map(value.mapValue)

  return handlers.default(value)
}
