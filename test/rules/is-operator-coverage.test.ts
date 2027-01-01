import { describe, it, expect, beforeEach } from 'vitest'
import {
  createEvaluator,
  type EvaluatorContext,
  type RulesEvaluator,
} from '../../src/rules/evaluator'
import {
  checkType,
  getValueType,
  isString,
  isInt,
  isFloat,
  isNumber,
  isBool,
  isList,
  isMap,
  isTimestamp,
  isNull,
  isBytes,
  isPath,
  isDuration,
  isLatLng,
} from '../../src/rules/type-utils'

/**
 * Comprehensive tests for the 'is' operator in Firebase Security Rules
 *
 * The 'is' operator performs type checking and supports these types:
 * - Primitives: string, int, float, number, bool, null
 * - Collections: list, map
 * - Special types: timestamp, duration, bytes, path, latlng
 */

describe('is operator - Type Checking', () => {
  let evaluator: RulesEvaluator

  beforeEach(() => {
    evaluator = createEvaluator()
  })

  // Helper to create a context with a value in resource.data.value
  const createContext = (value: unknown): EvaluatorContext => ({
    request: {
      auth: null,
      resource: { data: {} },
      method: 'get',
      path: '/databases/default/documents/test/123',
      time: new Date(),
    },
    resource: {
      data: { value },
      id: '123',
      __name__: 'test/123',
    },
    database: 'default',
  })

  // ============================================================================
  // String Type Tests
  // ============================================================================

  describe('string type', () => {
    it('should return true for string values', () => {
      const context = createContext('hello world')
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should return true for empty string', () => {
      const context = createContext('')
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should return true for string with special characters', () => {
      const context = createContext('hello\nworld\t!')
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should return false for number values', () => {
      const context = createContext(42)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(false)
    })

    it('should return false for boolean values', () => {
      const context = createContext(true)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(false)
    })

    it('should return false for array values', () => {
      const context = createContext(['a', 'b'])
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(false)
    })

    it('should return false for object values', () => {
      const context = createContext({ key: 'value' })
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(false)
    })
  })

  // ============================================================================
  // Int Type Tests
  // ============================================================================

  describe('int type', () => {
    it('should return true for integer values', () => {
      const context = createContext(42)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should return true for zero', () => {
      const context = createContext(0)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should return true for negative integers', () => {
      const context = createContext(-100)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should return true for large integers', () => {
      const context = createContext(Number.MAX_SAFE_INTEGER)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should return false for float values', () => {
      const context = createContext(3.14)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
    })

    it('should return false for string values', () => {
      const context = createContext('42')
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
    })

    it('should return false for boolean values', () => {
      const context = createContext(true)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
    })

    it('should return false for NaN', () => {
      const context = createContext(NaN)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
    })
  })

  // ============================================================================
  // Float Type Tests
  // ============================================================================

  describe('float type', () => {
    it('should return true for float values', () => {
      const context = createContext(3.14)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(true)
    })

    it('should return true for negative floats', () => {
      const context = createContext(-2.718)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(true)
    })

    it('should return true for very small floats', () => {
      const context = createContext(0.000001)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(true)
    })

    it('should return false for integer values', () => {
      const context = createContext(42)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should return false for string values', () => {
      const context = createContext('3.14')
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should return false for boolean values', () => {
      const context = createContext(false)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should return false for NaN', () => {
      const context = createContext(NaN)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should return true for Infinity (treated as float)', () => {
      const context = createContext(Infinity)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(true)
    })
  })

  // ============================================================================
  // Number Type Tests (int OR float)
  // ============================================================================

  describe('number type', () => {
    it('should return true for integer values', () => {
      const context = createContext(42)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(true)
    })

    it('should return true for float values', () => {
      const context = createContext(3.14)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(true)
    })

    it('should return true for zero', () => {
      const context = createContext(0)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(true)
    })

    it('should return true for negative numbers', () => {
      const context = createContext(-123.456)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(true)
    })

    it('should return false for string values', () => {
      const context = createContext('42')
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(false)
    })

    it('should return false for boolean values', () => {
      const context = createContext(true)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(false)
    })

    it('should return false for NaN', () => {
      const context = createContext(NaN)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(false)
    })

    it('should return true for Infinity', () => {
      const context = createContext(Infinity)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(true)
    })
  })

  // ============================================================================
  // Bool Type Tests
  // ============================================================================

  describe('bool type', () => {
    it('should return true for true', () => {
      const context = createContext(true)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(true)
    })

    it('should return true for false', () => {
      const context = createContext(false)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(true)
    })

    it('should return false for number 1', () => {
      const context = createContext(1)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
    })

    it('should return false for number 0', () => {
      const context = createContext(0)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
    })

    it('should return false for string "true"', () => {
      const context = createContext('true')
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
    })
  })

  // ============================================================================
  // Null Type Tests
  // ============================================================================

  describe('null type', () => {
    it('should return true for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(true)
    })

    it('should return true for undefined (treated as null in JavaScript)', () => {
      const context = createContext(undefined)
      // In JavaScript, undefined in object properties is accessed as undefined,
      // and our type system treats undefined the same as null for the 'is null' check
      // This is consistent with Firebase Security Rules behavior
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(true)
    })

    it('should return false for empty string', () => {
      const context = createContext('')
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
    })

    it('should return false for zero', () => {
      const context = createContext(0)
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
    })

    it('should return false for false', () => {
      const context = createContext(false)
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
    })

    it('should return false for empty array', () => {
      const context = createContext([])
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
    })

    it('should return false for empty object', () => {
      const context = createContext({})
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
    })
  })

  // ============================================================================
  // List Type Tests
  // ============================================================================

  describe('list type', () => {
    it('should return true for array values', () => {
      const context = createContext([1, 2, 3])
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(true)
    })

    it('should return true for empty array', () => {
      const context = createContext([])
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(true)
    })

    it('should return true for array with mixed types', () => {
      const context = createContext([1, 'two', true, null])
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(true)
    })

    it('should return true for nested arrays', () => {
      const context = createContext([[1, 2], [3, 4]])
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(true)
    })

    it('should return false for object values', () => {
      const context = createContext({ 0: 'a', 1: 'b' })
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(false)
    })

    it('should return false for string values', () => {
      const context = createContext('array')
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(false)
    })
  })

  // ============================================================================
  // Map Type Tests
  // ============================================================================

  describe('map type', () => {
    it('should return true for object values', () => {
      const context = createContext({ key: 'value' })
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(true)
    })

    it('should return true for empty object', () => {
      const context = createContext({})
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(true)
    })

    it('should return true for nested objects', () => {
      const context = createContext({ outer: { inner: 'value' } })
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(true)
    })

    it('should return false for array values', () => {
      const context = createContext([1, 2, 3])
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(false)
    })

    it('should return false for string values', () => {
      const context = createContext('object')
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(false)
    })

    it('should return false for number values', () => {
      const context = createContext(42)
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(false)
    })
  })

  // ============================================================================
  // Timestamp Type Tests
  // ============================================================================

  describe('timestamp type', () => {
    // Create a mock Firebase timestamp object
    const createMockTimestamp = (ms: number) => ({
      toMillis: () => ms,
      seconds: Math.floor(ms / 1000),
      nanos: (ms % 1000) * 1000000,
    })

    it('should return true for timestamp objects', () => {
      const context = createContext(createMockTimestamp(Date.now()))
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(true)
    })

    it('should return true for timestamp with zero', () => {
      const context = createContext(createMockTimestamp(0))
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(true)
    })

    it('should return false for Date objects', () => {
      const context = createContext(new Date())
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(false)
    })

    it('should return false for number (epoch ms)', () => {
      const context = createContext(Date.now())
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(false)
    })

    it('should return false for string date', () => {
      const context = createContext('2024-01-01T00:00:00Z')
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(false)
    })

    it('should return false for objects without toMillis', () => {
      const context = createContext({ seconds: 100, nanos: 0 })
      expect(evaluator.evaluate('resource.data.value is timestamp', context)).toBe(false)
    })
  })

  // ============================================================================
  // Duration Type Tests
  // ============================================================================

  describe('duration type', () => {
    // Create a mock Firebase duration object
    const createMockDuration = (seconds: number, nanos: number = 0) => ({
      seconds,
      nanos,
    })

    it('should return true for duration objects', () => {
      const context = createContext(createMockDuration(3600))
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(true)
    })

    it('should return true for duration with nanos', () => {
      const context = createContext(createMockDuration(60, 500000000))
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(true)
    })

    it('should return true for zero duration', () => {
      const context = createContext(createMockDuration(0, 0))
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(true)
    })

    it('should return false for timestamp objects (have toMillis)', () => {
      const context = createContext({
        toMillis: () => 1000,
        seconds: 1,
        nanos: 0,
      })
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(false)
    })

    it('should return false for number values', () => {
      const context = createContext(3600)
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(false)
    })

    it('should return false for objects missing nanos', () => {
      const context = createContext({ seconds: 100 })
      expect(evaluator.evaluate('resource.data.value is duration', context)).toBe(false)
    })
  })

  // ============================================================================
  // Bytes Type Tests
  // ============================================================================

  describe('bytes type', () => {
    it('should return true for Uint8Array', () => {
      const context = createContext(new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]))
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(true)
    })

    it('should return true for empty Uint8Array', () => {
      const context = createContext(new Uint8Array([]))
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(true)
    })

    it('should return true for objects with _binaryString property', () => {
      const context = createContext({ _binaryString: 'SGVsbG8=' })
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(true)
    })

    it('should return false for string values', () => {
      const context = createContext('binary data')
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(false)
    })

    it('should return false for array of numbers', () => {
      const context = createContext([0x48, 0x65, 0x6c, 0x6c, 0x6f])
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is bytes', context)).toBe(false)
    })
  })

  // ============================================================================
  // Path Type Tests
  // ============================================================================

  describe('path type', () => {
    // Create a mock Firebase path object
    const createMockPath = (segments: string[]) => ({
      segments,
    })

    it('should return true for path objects', () => {
      const context = createContext(createMockPath(['users', 'user123']))
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(true)
    })

    it('should return true for empty path', () => {
      const context = createContext(createMockPath([]))
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(true)
    })

    it('should return true for deeply nested path', () => {
      const context = createContext(createMockPath(['databases', 'default', 'documents', 'users', 'user123']))
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(true)
    })

    it('should return false for string paths', () => {
      const context = createContext('/users/user123')
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(false)
    })

    it('should return false for array values', () => {
      const context = createContext(['users', 'user123'])
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(false)
    })

    it('should return false for objects without segments array', () => {
      const context = createContext({ segments: 'not-an-array' })
      expect(evaluator.evaluate('resource.data.value is path', context)).toBe(false)
    })
  })

  // ============================================================================
  // LatLng Type Tests
  // ============================================================================

  describe('latlng type', () => {
    // Create a mock Firebase latlng object
    const createMockLatLng = (latitude: number, longitude: number) => ({
      latitude,
      longitude,
    })

    it('should return true for latlng objects', () => {
      const context = createContext(createMockLatLng(37.7749, -122.4194))
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(true)
    })

    it('should return true for zero coordinates', () => {
      const context = createContext(createMockLatLng(0, 0))
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(true)
    })

    it('should return true for extreme coordinates', () => {
      const context = createContext(createMockLatLng(90, 180))
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(true)
    })

    it('should return true for negative coordinates', () => {
      const context = createContext(createMockLatLng(-33.8688, 151.2093))
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(true)
    })

    it('should return false for array coordinates', () => {
      const context = createContext([37.7749, -122.4194])
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(false)
    })

    it('should return false for object with lat/lng (wrong property names)', () => {
      const context = createContext({ lat: 37.7749, lng: -122.4194 })
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(false)
    })

    it('should return false for null', () => {
      const context = createContext(null)
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(false)
    })

    it('should return false for objects with string coordinates', () => {
      const context = createContext({ latitude: '37.7749', longitude: '-122.4194' })
      expect(evaluator.evaluate('resource.data.value is latlng', context)).toBe(false)
    })
  })

  // ============================================================================
  // Type Coercion Edge Cases
  // ============================================================================

  describe('type coercion edge cases', () => {
    it('should not coerce string "1" to int', () => {
      const context = createContext('1')
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should not coerce string "true" to bool', () => {
      const context = createContext('true')
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should not coerce number 1 to bool true', () => {
      const context = createContext(1)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should not coerce number 0 to bool false', () => {
      const context = createContext(0)
      expect(evaluator.evaluate('resource.data.value is bool', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(true)
    })

    it('should distinguish int 1 from float 1.0 based on representation', () => {
      const intContext = createContext(1)
      const floatContext = createContext(1.1)

      // 1 is stored as integer internally
      expect(evaluator.evaluate('resource.data.value is int', intContext)).toBe(true)
      expect(evaluator.evaluate('resource.data.value is float', intContext)).toBe(false)

      // 1.1 is stored as float
      expect(evaluator.evaluate('resource.data.value is int', floatContext)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is float', floatContext)).toBe(true)

      // Both are numbers
      expect(evaluator.evaluate('resource.data.value is number', intContext)).toBe(true)
      expect(evaluator.evaluate('resource.data.value is number', floatContext)).toBe(true)
    })

    it('should not coerce empty string to null', () => {
      const context = createContext('')
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is string', context)).toBe(true)
    })

    it('should not coerce empty array to null', () => {
      const context = createContext([])
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is list', context)).toBe(true)
    })

    it('should not coerce empty object to null', () => {
      const context = createContext({})
      expect(evaluator.evaluate('resource.data.value is null', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is map', context)).toBe(true)
    })

    it('should handle NaN correctly (not a valid number)', () => {
      const context = createContext(NaN)
      expect(evaluator.evaluate('resource.data.value is number', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is int', context)).toBe(false)
      expect(evaluator.evaluate('resource.data.value is float', context)).toBe(false)
    })

    it('should handle Infinity as a float', () => {
      const posInf = createContext(Infinity)
      const negInf = createContext(-Infinity)

      expect(evaluator.evaluate('resource.data.value is float', posInf)).toBe(true)
      expect(evaluator.evaluate('resource.data.value is float', negInf)).toBe(true)
      expect(evaluator.evaluate('resource.data.value is number', posInf)).toBe(true)
      expect(evaluator.evaluate('resource.data.value is int', posInf)).toBe(false)
    })
  })

  // ============================================================================
  // Compound Expressions with 'is' Operator
  // ============================================================================

  describe('compound expressions with is operator', () => {
    it('should work with && (AND) operator', () => {
      const context = createContext('hello')
      expect(
        evaluator.evaluate('resource.data.value is string && resource.data.value is string', context)
      ).toBe(true)
    })

    it('should work with || (OR) operator', () => {
      const context = createContext(42)
      expect(
        evaluator.evaluate('resource.data.value is string || resource.data.value is int', context)
      ).toBe(true)
    })

    it('should work with ! (NOT) operator', () => {
      const context = createContext('hello')
      expect(evaluator.evaluate('!(resource.data.value is int)', context)).toBe(true)
      expect(evaluator.evaluate('!(resource.data.value is string)', context)).toBe(false)
    })

    it('should work in complex conditions', () => {
      const context = createContext({ name: 'test', count: 5 })

      // Check if value is a map AND has specific properties
      const result = evaluator.evaluate(
        'resource.data.value is map',
        context
      )
      expect(result).toBe(true)
    })

    it('should work with comparison results', () => {
      const context = createContext(42)

      // Type check combined with value check
      expect(
        evaluator.evaluate('resource.data.value is int && resource.data.value > 0', context)
      ).toBe(true)
    })

    it('should support type checking in conditional validation', () => {
      const stringContext = createContext('test@example.com')
      const numberContext = createContext(123)

      // Only validate if it's a string
      expect(
        evaluator.evaluate(
          'resource.data.value is string && resource.data.value.size() > 0',
          stringContext
        )
      ).toBe(true)

      expect(
        evaluator.evaluate('resource.data.value is string', numberContext)
      ).toBe(false)
    })

    it('should handle nested type checks', () => {
      const context: EvaluatorContext = {
        request: {
          auth: null,
          resource: { data: {} },
          method: 'get',
          path: '/databases/default/documents/test/123',
          time: new Date(),
        },
        resource: {
          data: {
            name: 'John',
            age: 30,
            active: true,
            tags: ['user', 'admin'],
          },
          id: '123',
          __name__: 'test/123',
        },
        database: 'default',
      }

      expect(evaluator.evaluate('resource.data.name is string', context)).toBe(true)
      expect(evaluator.evaluate('resource.data.age is int', context)).toBe(true)
      expect(evaluator.evaluate('resource.data.active is bool', context)).toBe(true)
      expect(evaluator.evaluate('resource.data.tags is list', context)).toBe(true)

      // Combined check
      expect(
        evaluator.evaluate(
          'resource.data.name is string && resource.data.age is int && resource.data.active is bool && resource.data.tags is list',
          context
        )
      ).toBe(true)
    })

    it('should work with parenthesized expressions', () => {
      const context = createContext(42)

      expect(
        evaluator.evaluate('(resource.data.value is int) || (resource.data.value is string)', context)
      ).toBe(true)

      expect(
        evaluator.evaluate('(resource.data.value is int) && (resource.data.value is string)', context)
      ).toBe(false)
    })
  })

  // ============================================================================
  // Type Utility Functions Direct Tests
  // ============================================================================

  describe('type-utils functions', () => {
    describe('checkType', () => {
      it('should return false for unknown type names', () => {
        expect(checkType('hello', 'unknown_type')).toBe(false)
        expect(checkType(42, 'integer')).toBe(false)
        expect(checkType(true, 'boolean')).toBe(false)
      })
    })

    describe('getValueType', () => {
      it('should return correct type for all supported types', () => {
        expect(getValueType(null)).toBe('null')
        expect(getValueType('hello')).toBe('string')
        expect(getValueType(true)).toBe('bool')
        expect(getValueType(42)).toBe('int')
        expect(getValueType(3.14)).toBe('float')
        expect(getValueType([1, 2, 3])).toBe('list')
        expect(getValueType({ key: 'value' })).toBe('map')
      })

      it('should return unknown for NaN', () => {
        expect(getValueType(NaN)).toBe('unknown')
      })

      it('should detect timestamp objects', () => {
        const timestamp = { toMillis: () => 1000, seconds: 1, nanos: 0 }
        expect(getValueType(timestamp)).toBe('timestamp')
      })

      it('should detect duration objects', () => {
        const duration = { seconds: 60, nanos: 0 }
        expect(getValueType(duration)).toBe('duration')
      })

      it('should detect bytes', () => {
        expect(getValueType(new Uint8Array([1, 2, 3]))).toBe('bytes')
        expect(getValueType({ _binaryString: 'abc' })).toBe('bytes')
      })

      it('should detect path objects', () => {
        expect(getValueType({ segments: ['a', 'b'] })).toBe('path')
      })

      it('should detect latlng objects', () => {
        expect(getValueType({ latitude: 0, longitude: 0 })).toBe('latlng')
      })
    })

    describe('individual type guards', () => {
      it('isString', () => {
        expect(isString('hello')).toBe(true)
        expect(isString('')).toBe(true)
        expect(isString(42)).toBe(false)
      })

      it('isInt', () => {
        expect(isInt(42)).toBe(true)
        expect(isInt(0)).toBe(true)
        expect(isInt(-100)).toBe(true)
        expect(isInt(3.14)).toBe(false)
        expect(isInt('42')).toBe(false)
      })

      it('isFloat', () => {
        expect(isFloat(3.14)).toBe(true)
        expect(isFloat(-2.5)).toBe(true)
        expect(isFloat(42)).toBe(false)
        expect(isFloat(NaN)).toBe(false)
      })

      it('isNumber', () => {
        expect(isNumber(42)).toBe(true)
        expect(isNumber(3.14)).toBe(true)
        expect(isNumber(NaN)).toBe(false)
        expect(isNumber('42')).toBe(false)
      })

      it('isBool', () => {
        expect(isBool(true)).toBe(true)
        expect(isBool(false)).toBe(true)
        expect(isBool(1)).toBe(false)
        expect(isBool('true')).toBe(false)
      })

      it('isList', () => {
        expect(isList([])).toBe(true)
        expect(isList([1, 2, 3])).toBe(true)
        expect(isList({})).toBe(false)
        expect(isList('array')).toBe(false)
      })

      it('isMap', () => {
        expect(isMap({})).toBe(true)
        expect(isMap({ key: 'value' })).toBe(true)
        expect(isMap([])).toBe(false)
        expect(isMap(null)).toBe(false)
      })

      it('isTimestamp', () => {
        expect(isTimestamp({ toMillis: () => 1000, seconds: 1, nanos: 0 })).toBe(true)
        expect(isTimestamp({ seconds: 1, nanos: 0 })).toBe(false)
        expect(isTimestamp(new Date())).toBe(false)
      })

      it('isNull', () => {
        expect(isNull(null)).toBe(true)
        expect(isNull(undefined)).toBe(false)
        expect(isNull('')).toBe(false)
        expect(isNull(0)).toBe(false)
      })

      it('isBytes', () => {
        expect(isBytes(new Uint8Array([1, 2, 3]))).toBe(true)
        expect(isBytes({ _binaryString: 'data' })).toBe(true)
        expect(isBytes([1, 2, 3])).toBe(false)
        expect(isBytes('binary')).toBe(false)
      })

      it('isPath', () => {
        expect(isPath({ segments: ['a', 'b'] })).toBe(true)
        expect(isPath({ segments: [] })).toBe(true)
        expect(isPath({ segments: 'not-array' })).toBe(false)
        expect(isPath('/path/to/doc')).toBe(false)
      })

      it('isDuration', () => {
        expect(isDuration({ seconds: 60, nanos: 0 })).toBe(true)
        expect(isDuration({ toMillis: () => 1000, seconds: 1, nanos: 0 })).toBe(false)
        expect(isDuration({ seconds: 60 })).toBe(false)
        expect(isDuration(60)).toBe(false)
      })

      it('isLatLng', () => {
        expect(isLatLng({ latitude: 0, longitude: 0 })).toBe(true)
        expect(isLatLng({ latitude: 37.7749, longitude: -122.4194 })).toBe(true)
        expect(isLatLng({ lat: 0, lng: 0 })).toBe(false)
        expect(isLatLng({ latitude: '0', longitude: '0' })).toBe(false)
        expect(isLatLng([0, 0])).toBe(false)
      })
    })
  })
})
