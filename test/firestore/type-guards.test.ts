import { describe, it, expect } from 'vitest'
import type { Value, GeoPoint, ArrayValue, MapValue } from '../../src/firestore/values'
import {
  isNullValue,
  isBooleanValue,
  isIntegerValue,
  isDoubleValue,
  isStringValue,
  isTimestampValue,
  isBytesValue,
  isReferenceValue,
  isGeoPointValue,
  isArrayValue,
  isMapValue,
  isNumericValue,
  isPrimitiveValue,
  isCompositeValue,
  getValueType,
  isValueType,
  assertValueType,
  assertStringValue,
  assertIntegerValue,
  assertDoubleValue,
  assertBooleanValue,
  assertArrayValue,
  assertMapValue,
  matchValue,
  matchValuePartial,
} from '../../src/firestore/type-guards'

/**
 * TEST: Firestore Value Type Guards
 *
 * This test suite verifies the functionality of all type guards for Firestore Value types.
 * It demonstrates proper type narrowing, assertion helpers, and pattern matching utilities.
 */

describe('Firestore Value Type Guards', () => {
  describe('Individual Type Guards', () => {
    it('should identify null values', () => {
      const value: Value = { nullValue: null }
      expect(isNullValue(value)).toBe(true)
      expect(isStringValue(value)).toBe(false)
    })

    it('should identify boolean values', () => {
      const value: Value = { booleanValue: true }
      expect(isBooleanValue(value)).toBe(true)
      expect(isIntegerValue(value)).toBe(false)
    })

    it('should identify integer values', () => {
      const value: Value = { integerValue: '42' }
      expect(isIntegerValue(value)).toBe(true)
      expect(isDoubleValue(value)).toBe(false)
    })

    it('should identify double values', () => {
      const value: Value = { doubleValue: 3.14 }
      expect(isDoubleValue(value)).toBe(true)
      expect(isIntegerValue(value)).toBe(false)
    })

    it('should identify string values', () => {
      const value: Value = { stringValue: 'hello' }
      expect(isStringValue(value)).toBe(true)
      expect(isBooleanValue(value)).toBe(false)
    })

    it('should identify timestamp values', () => {
      const value: Value = { timestampValue: '2024-01-01T00:00:00.000Z' }
      expect(isTimestampValue(value)).toBe(true)
      expect(isStringValue(value)).toBe(false)
    })

    it('should identify bytes values', () => {
      const value: Value = { bytesValue: 'SGVsbG8=' }
      expect(isBytesValue(value)).toBe(true)
      expect(isStringValue(value)).toBe(false)
    })

    it('should identify reference values', () => {
      const value: Value = {
        referenceValue: 'projects/p/databases/d/documents/users/123',
      }
      expect(isReferenceValue(value)).toBe(true)
      expect(isStringValue(value)).toBe(false)
    })

    it('should identify geopoint values', () => {
      const value: Value = {
        geoPointValue: { latitude: 37.7749, longitude: -122.4194 },
      }
      expect(isGeoPointValue(value)).toBe(true)
      expect(isMapValue(value)).toBe(false)
    })

    it('should identify array values', () => {
      const value: Value = {
        arrayValue: { values: [{ stringValue: 'a' }] },
      }
      expect(isArrayValue(value)).toBe(true)
      expect(isMapValue(value)).toBe(false)
    })

    it('should identify map values', () => {
      const value: Value = {
        mapValue: { fields: { name: { stringValue: 'John' } } },
      }
      expect(isMapValue(value)).toBe(true)
      expect(isArrayValue(value)).toBe(false)
    })
  })

  describe('Composite Type Guards', () => {
    it('should identify numeric values (integer or double)', () => {
      const intValue: Value = { integerValue: '42' }
      const doubleValue: Value = { doubleValue: 3.14 }
      const stringValue: Value = { stringValue: '42' }

      expect(isNumericValue(intValue)).toBe(true)
      expect(isNumericValue(doubleValue)).toBe(true)
      expect(isNumericValue(stringValue)).toBe(false)
    })

    it('should identify primitive values', () => {
      const nullValue: Value = { nullValue: null }
      const boolValue: Value = { booleanValue: true }
      const intValue: Value = { integerValue: '42' }
      const doubleValue: Value = { doubleValue: 3.14 }
      const stringValue: Value = { stringValue: 'hello' }
      const arrayValue: Value = { arrayValue: { values: [] } }

      expect(isPrimitiveValue(nullValue)).toBe(true)
      expect(isPrimitiveValue(boolValue)).toBe(true)
      expect(isPrimitiveValue(intValue)).toBe(true)
      expect(isPrimitiveValue(doubleValue)).toBe(true)
      expect(isPrimitiveValue(stringValue)).toBe(true)
      expect(isPrimitiveValue(arrayValue)).toBe(false)
    })

    it('should identify composite values', () => {
      const arrayValue: Value = { arrayValue: { values: [] } }
      const mapValue: Value = { mapValue: { fields: {} } }
      const stringValue: Value = { stringValue: 'hello' }

      expect(isCompositeValue(arrayValue)).toBe(true)
      expect(isCompositeValue(mapValue)).toBe(true)
      expect(isCompositeValue(stringValue)).toBe(false)
    })
  })

  describe('getValueType', () => {
    it('should return correct type names for all Value types', () => {
      expect(getValueType({ nullValue: null })).toBe('null')
      expect(getValueType({ booleanValue: true })).toBe('boolean')
      expect(getValueType({ integerValue: '42' })).toBe('integer')
      expect(getValueType({ doubleValue: 3.14 })).toBe('double')
      expect(getValueType({ stringValue: 'hello' })).toBe('string')
      expect(getValueType({ timestampValue: '2024-01-01T00:00:00.000Z' })).toBe(
        'timestamp'
      )
      expect(getValueType({ bytesValue: 'SGVsbG8=' })).toBe('bytes')
      expect(
        getValueType({ referenceValue: 'projects/p/databases/d/documents/users/123' })
      ).toBe('reference')
      expect(
        getValueType({ geoPointValue: { latitude: 0, longitude: 0 } })
      ).toBe('geopoint')
      expect(getValueType({ arrayValue: { values: [] } })).toBe('array')
      expect(getValueType({ mapValue: { fields: {} } })).toBe('map')
    })
  })

  describe('isValueType', () => {
    it('should check if Value matches specific type name', () => {
      const value: Value = { stringValue: 'hello' }

      expect(isValueType(value, 'string')).toBe(true)
      expect(isValueType(value, 'integer')).toBe(false)
      expect(isValueType(value, 'boolean')).toBe(false)
    })
  })

  describe('Type Assertions', () => {
    describe('assertValueType', () => {
      it('should pass for correct type', () => {
        const value: Value = { stringValue: 'hello' }
        expect(() => assertValueType(value, 'string')).not.toThrow()
      })

      it('should throw for incorrect type', () => {
        const value: Value = { integerValue: '42' }
        expect(() => assertValueType(value, 'string')).toThrow(
          "Expected Value type 'string', got 'integer'"
        )
      })

      it('should throw with custom message', () => {
        const value: Value = { integerValue: '42' }
        expect(() => assertValueType(value, 'string', 'Custom error')).toThrow(
          'Custom error'
        )
      })
    })

    describe('assertStringValue', () => {
      it('should pass for string value', () => {
        const value: Value = { stringValue: 'hello' }
        expect(() => assertStringValue(value)).not.toThrow()
      })

      it('should throw for non-string value', () => {
        const value: Value = { integerValue: '42' }
        expect(() => assertStringValue(value)).toThrow()
      })
    })

    describe('assertIntegerValue', () => {
      it('should pass for integer value', () => {
        const value: Value = { integerValue: '42' }
        expect(() => assertIntegerValue(value)).not.toThrow()
      })

      it('should throw for non-integer value', () => {
        const value: Value = { doubleValue: 3.14 }
        expect(() => assertIntegerValue(value)).toThrow()
      })
    })

    describe('assertDoubleValue', () => {
      it('should pass for double value', () => {
        const value: Value = { doubleValue: 3.14 }
        expect(() => assertDoubleValue(value)).not.toThrow()
      })

      it('should throw for non-double value', () => {
        const value: Value = { integerValue: '42' }
        expect(() => assertDoubleValue(value)).toThrow()
      })
    })

    describe('assertBooleanValue', () => {
      it('should pass for boolean value', () => {
        const value: Value = { booleanValue: true }
        expect(() => assertBooleanValue(value)).not.toThrow()
      })

      it('should throw for non-boolean value', () => {
        const value: Value = { stringValue: 'true' }
        expect(() => assertBooleanValue(value)).toThrow()
      })
    })

    describe('assertArrayValue', () => {
      it('should pass for array value', () => {
        const value: Value = { arrayValue: { values: [] } }
        expect(() => assertArrayValue(value)).not.toThrow()
      })

      it('should throw for non-array value', () => {
        const value: Value = { mapValue: { fields: {} } }
        expect(() => assertArrayValue(value)).toThrow()
      })
    })

    describe('assertMapValue', () => {
      it('should pass for map value', () => {
        const value: Value = { mapValue: { fields: {} } }
        expect(() => assertMapValue(value)).not.toThrow()
      })

      it('should throw for non-map value', () => {
        const value: Value = { arrayValue: { values: [] } }
        expect(() => assertMapValue(value)).toThrow()
      })
    })
  })

  describe('Pattern Matching', () => {
    describe('matchValue', () => {
      it('should match all value types exhaustively', () => {
        const testCases: Array<[Value, string]> = [
          [{ nullValue: null }, 'null'],
          [{ booleanValue: true }, 'boolean: true'],
          [{ integerValue: '42' }, 'integer: 42'],
          [{ doubleValue: 3.14 }, 'double: 3.14'],
          [{ stringValue: 'hello' }, 'string: HELLO'],
          [
            { timestampValue: '2024-01-01T00:00:00.000Z' },
            'timestamp: 2024-01-01T00:00:00.000Z',
          ],
          [{ bytesValue: 'SGVsbG8=' }, 'bytes: SGVsbG8='],
          [
            { referenceValue: 'projects/p/databases/d/documents/users/123' },
            'reference: projects/p/databases/d/documents/users/123',
          ],
          [
            { geoPointValue: { latitude: 37.77, longitude: -122.42 } },
            'geopoint: 37.77,-122.42',
          ],
          [{ arrayValue: { values: [{ stringValue: 'a' }] } }, 'array: 1'],
          [
            {
              mapValue: {
                fields: {
                  name: { stringValue: 'John' },
                  age: { integerValue: '30' },
                },
              },
            },
            'map: 2',
          ],
        ]

        for (const [value, expected] of testCases) {
          const result = matchValue(value, {
            null: () => 'null',
            boolean: (v) => `boolean: ${v}`,
            integer: (v) => `integer: ${v}`,
            double: (v) => `double: ${v}`,
            string: (v) => `string: ${v.toUpperCase()}`,
            timestamp: (v) => `timestamp: ${v}`,
            bytes: (v) => `bytes: ${v}`,
            reference: (v) => `reference: ${v}`,
            geopoint: (v) => `geopoint: ${v.latitude},${v.longitude}`,
            array: (v) => `array: ${v.values?.length || 0}`,
            map: (v) => `map: ${Object.keys(v.fields || {}).length}`,
          })

          expect(result).toBe(expected)
        }
      })

      it('should provide type-safe access to values in handlers', () => {
        const value: Value = { stringValue: 'hello' }

        const result = matchValue(value, {
          null: () => 0,
          boolean: (v) => (v ? 1 : 0),
          integer: (v) => parseInt(v, 10),
          double: (v) => Math.floor(v),
          string: (v) => v.length, // TypeScript knows v is string
          timestamp: (v) => new Date(v).getTime(),
          bytes: (v) => v.length,
          reference: (v) => v.length,
          geopoint: (v) => v.latitude + v.longitude,
          array: (v) => v.values?.length || 0,
          map: (v) => Object.keys(v.fields || {}).length,
        })

        expect(result).toBe(5) // 'hello'.length
      })
    })

    describe('matchValuePartial', () => {
      it('should match specific types with default fallback', () => {
        const stringValue: Value = { stringValue: 'hello' }
        const intValue: Value = { integerValue: '42' }
        const boolValue: Value = { booleanValue: true }

        const result1 = matchValuePartial(stringValue, {
          string: (v) => `matched: ${v}`,
          default: (v) => `other: ${getValueType(v)}`,
        })

        const result2 = matchValuePartial(intValue, {
          string: (v) => `matched: ${v}`,
          default: (v) => `other: ${getValueType(v)}`,
        })

        expect(result1).toBe('matched: hello')
        expect(result2).toBe('other: integer')
      })

      it('should handle multiple specific types', () => {
        const testCases: Array<[Value, string]> = [
          [{ stringValue: 'hello' }, 'string: hello'],
          [{ integerValue: '42' }, 'number: 42'],
          [{ doubleValue: 3.14 }, 'number: 3.14'],
          [{ booleanValue: true }, 'other: boolean'],
          [{ arrayValue: { values: [] } }, 'other: array'],
        ]

        for (const [value, expected] of testCases) {
          const result = matchValuePartial(value, {
            string: (v) => `string: ${v}`,
            integer: (v) => `number: ${v}`,
            double: (v) => `number: ${v}`,
            default: (v) => `other: ${getValueType(v)}`,
          })

          expect(result).toBe(expected)
        }
      })
    })
  })

  describe('Type Narrowing with Type Guards', () => {
    it('should properly narrow types in if statements', () => {
      const value: Value = { stringValue: 'hello' }

      if (isStringValue(value)) {
        // TypeScript knows value.stringValue is string
        const str: string = value.stringValue
        expect(str.toUpperCase()).toBe('HELLO')
      } else {
        throw new Error('Expected string value')
      }
    })

    it('should work with multiple type checks', () => {
      function processValue(value: Value): string {
        if (isStringValue(value)) {
          return `string: ${value.stringValue}`
        } else if (isIntegerValue(value)) {
          return `integer: ${value.integerValue}`
        } else if (isDoubleValue(value)) {
          return `double: ${value.doubleValue}`
        } else if (isBooleanValue(value)) {
          return `boolean: ${value.booleanValue}`
        } else {
          return 'other'
        }
      }

      expect(processValue({ stringValue: 'test' })).toBe('string: test')
      expect(processValue({ integerValue: '123' })).toBe('integer: 123')
      expect(processValue({ doubleValue: 3.14 })).toBe('double: 3.14')
      expect(processValue({ booleanValue: false })).toBe('boolean: false')
    })

    it('should enable reusable type-safe helper functions', () => {
      function extractStringValues(values: Value[]): string[] {
        return values.filter(isStringValue).map((v) => v.stringValue)
      }

      const values: Value[] = [
        { stringValue: 'hello' },
        { integerValue: '42' },
        { stringValue: 'world' },
        { booleanValue: true },
      ]

      expect(extractStringValues(values)).toEqual(['hello', 'world'])
    })
  })
})
