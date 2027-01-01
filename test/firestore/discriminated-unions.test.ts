import { describe, it, expect } from 'vitest'
import type { Value, GeoPoint, ArrayValue, MapValue } from '../../src/firestore/values'

/**
 * TEST: Discriminated Union Patterns with Firestore Values
 *
 * This test file verifies TypeScript's understanding of discriminated union patterns
 * when working with Firestore Value types. These tests ensure the compiler properly
 * narrows types based on property checks.
 *
 * TDD RED-phase: Tests demonstrate TypeScript discriminated union patterns.
 */

// =============================================================================
// Pattern Matching Using Switch on Value Type
// =============================================================================

describe('discriminated union - pattern matching with switch', () => {
  /**
   * Helper function that gets the type key present in a Value.
   * Used to enable switch-based pattern matching.
   */
  function getValueTypeKey(value: Value): string {
    if ('nullValue' in value) return 'nullValue'
    if ('booleanValue' in value) return 'booleanValue'
    if ('integerValue' in value) return 'integerValue'
    if ('doubleValue' in value) return 'doubleValue'
    if ('stringValue' in value) return 'stringValue'
    if ('timestampValue' in value) return 'timestampValue'
    if ('bytesValue' in value) return 'bytesValue'
    if ('referenceValue' in value) return 'referenceValue'
    if ('geoPointValue' in value) return 'geoPointValue'
    if ('arrayValue' in value) return 'arrayValue'
    if ('mapValue' in value) return 'mapValue'
    throw new Error('Unknown value type')
  }

  it('should pattern match stringValue using switch', () => {
    const value: Value = { stringValue: 'hello' }
    const typeKey = getValueTypeKey(value)

    let result: string | undefined
    switch (typeKey) {
      case 'stringValue':
        if ('stringValue' in value) {
          // TypeScript should know value.stringValue is string here
          result = value.stringValue.toUpperCase()
        }
        break
      default:
        result = 'unknown'
    }

    expect(result).toBe('HELLO')
  })

  it('should pattern match integerValue using switch', () => {
    const value: Value = { integerValue: '42' }
    const typeKey = getValueTypeKey(value)

    let result: number | undefined
    switch (typeKey) {
      case 'integerValue':
        if ('integerValue' in value) {
          // TypeScript should know value.integerValue is string here
          result = parseInt(value.integerValue, 10)
        }
        break
      default:
        result = -1
    }

    expect(result).toBe(42)
  })

  it('should pattern match booleanValue using switch', () => {
    const value: Value = { booleanValue: true }
    const typeKey = getValueTypeKey(value)

    let result: boolean | undefined
    switch (typeKey) {
      case 'booleanValue':
        if ('booleanValue' in value) {
          // TypeScript should know value.booleanValue is boolean here
          result = !value.booleanValue
        }
        break
      default:
        result = false
    }

    expect(result).toBe(false)
  })

  it('should pattern match doubleValue using switch', () => {
    const value: Value = { doubleValue: 3.14159 }
    const typeKey = getValueTypeKey(value)

    let result: number | undefined
    switch (typeKey) {
      case 'doubleValue':
        if ('doubleValue' in value) {
          // TypeScript should know value.doubleValue is number here
          result = Math.round(value.doubleValue * 100) / 100
        }
        break
      default:
        result = 0
    }

    expect(result).toBe(3.14)
  })

  it('should pattern match nullValue using switch', () => {
    const value: Value = { nullValue: null }
    const typeKey = getValueTypeKey(value)

    let result: string | undefined
    switch (typeKey) {
      case 'nullValue':
        if ('nullValue' in value) {
          // TypeScript should know value.nullValue is null here
          result = value.nullValue === null ? 'is_null' : 'not_null'
        }
        break
      default:
        result = 'unknown'
    }

    expect(result).toBe('is_null')
  })

  it('should pattern match arrayValue using switch', () => {
    const value: Value = {
      arrayValue: {
        values: [{ stringValue: 'a' }, { stringValue: 'b' }],
      },
    }
    const typeKey = getValueTypeKey(value)

    let result: number | undefined
    switch (typeKey) {
      case 'arrayValue':
        if ('arrayValue' in value) {
          // TypeScript should know value.arrayValue is ArrayValue here
          result = value.arrayValue.values?.length ?? 0
        }
        break
      default:
        result = -1
    }

    expect(result).toBe(2)
  })

  it('should pattern match mapValue using switch', () => {
    const value: Value = {
      mapValue: {
        fields: {
          name: { stringValue: 'test' },
          count: { integerValue: '5' },
        },
      },
    }
    const typeKey = getValueTypeKey(value)

    let result: string[] | undefined
    switch (typeKey) {
      case 'mapValue':
        if ('mapValue' in value) {
          // TypeScript should know value.mapValue is MapValue here
          result = Object.keys(value.mapValue.fields ?? {})
        }
        break
      default:
        result = []
    }

    expect(result).toEqual(['name', 'count'])
  })
})

// =============================================================================
// Exhaustive Pattern Matching
// =============================================================================

describe('discriminated union - exhaustive pattern matching', () => {
  /**
   * Demonstrates exhaustive type checking using never type.
   * If a new value type is added to Value, this function will
   * produce a compile-time error.
   */
  function handleValueExhaustively(value: Value): string {
    if ('nullValue' in value) {
      return 'null'
    }
    if ('booleanValue' in value) {
      return `boolean:${value.booleanValue}`
    }
    if ('integerValue' in value) {
      return `integer:${value.integerValue}`
    }
    if ('doubleValue' in value) {
      return `double:${value.doubleValue}`
    }
    if ('stringValue' in value) {
      return `string:${value.stringValue}`
    }
    if ('timestampValue' in value) {
      return `timestamp:${value.timestampValue}`
    }
    if ('bytesValue' in value) {
      return `bytes:${value.bytesValue}`
    }
    if ('referenceValue' in value) {
      return `reference:${value.referenceValue}`
    }
    if ('geoPointValue' in value) {
      return `geopoint:${value.geoPointValue.latitude},${value.geoPointValue.longitude}`
    }
    if ('arrayValue' in value) {
      return `array:${value.arrayValue.values?.length ?? 0}`
    }
    if ('mapValue' in value) {
      return `map:${Object.keys(value.mapValue.fields ?? {}).length}`
    }

    // TypeScript should infer this as never if all cases are handled
    const _exhaustive: never = value
    throw new Error(`Unhandled value type: ${_exhaustive}`)
  }

  it('should handle all primitive value types exhaustively', () => {
    expect(handleValueExhaustively({ nullValue: null })).toBe('null')
    expect(handleValueExhaustively({ booleanValue: true })).toBe('boolean:true')
    expect(handleValueExhaustively({ booleanValue: false })).toBe('boolean:false')
    expect(handleValueExhaustively({ integerValue: '123' })).toBe('integer:123')
    expect(handleValueExhaustively({ doubleValue: 2.5 })).toBe('double:2.5')
    expect(handleValueExhaustively({ stringValue: 'hello' })).toBe('string:hello')
  })

  it('should handle temporal and binary value types exhaustively', () => {
    expect(handleValueExhaustively({ timestampValue: '2024-01-15T10:30:00Z' })).toBe(
      'timestamp:2024-01-15T10:30:00Z'
    )
    expect(handleValueExhaustively({ bytesValue: 'SGVsbG8=' })).toBe('bytes:SGVsbG8=')
    expect(
      handleValueExhaustively({
        referenceValue: 'projects/p/databases/d/documents/users/123',
      })
    ).toBe('reference:projects/p/databases/d/documents/users/123')
  })

  it('should handle complex value types exhaustively', () => {
    expect(
      handleValueExhaustively({
        geoPointValue: { latitude: 37.77, longitude: -122.42 },
      })
    ).toBe('geopoint:37.77,-122.42')
    expect(
      handleValueExhaustively({
        arrayValue: { values: [{ stringValue: 'a' }, { stringValue: 'b' }] },
      })
    ).toBe('array:2')
    expect(
      handleValueExhaustively({
        mapValue: { fields: { x: { integerValue: '1' } } },
      })
    ).toBe('map:1')
  })

  it('should handle empty array and map', () => {
    expect(handleValueExhaustively({ arrayValue: {} })).toBe('array:0')
    expect(handleValueExhaustively({ arrayValue: { values: [] } })).toBe('array:0')
    expect(handleValueExhaustively({ mapValue: {} })).toBe('map:0')
    expect(handleValueExhaustively({ mapValue: { fields: {} } })).toBe('map:0')
  })
})

// =============================================================================
// Type Narrowing with If/Else Chains
// =============================================================================

describe('discriminated union - type narrowing with if/else chains', () => {
  it('should narrow stringValue type in if/else chain', () => {
    function handleValue(value: Value): string {
      if (value.stringValue !== undefined) {
        // TypeScript should know value.stringValue is string here
        return value.stringValue.toUpperCase()
      }
      return 'not a string'
    }

    expect(handleValue({ stringValue: 'hello' })).toBe('HELLO')
    expect(handleValue({ integerValue: '42' })).toBe('not a string')
  })

  it('should narrow integerValue type in if/else chain', () => {
    function handleValue(value: Value): number {
      if (value.integerValue !== undefined) {
        // TypeScript should know value.integerValue is string here
        return parseInt(value.integerValue, 10) * 2
      }
      return -1
    }

    expect(handleValue({ integerValue: '21' })).toBe(42)
    expect(handleValue({ stringValue: 'test' })).toBe(-1)
  })

  it('should narrow booleanValue type in if/else chain', () => {
    function handleValue(value: Value): string {
      if (value.booleanValue !== undefined) {
        // TypeScript should know value.booleanValue is boolean here
        return value.booleanValue ? 'yes' : 'no'
      }
      return 'unknown'
    }

    expect(handleValue({ booleanValue: true })).toBe('yes')
    expect(handleValue({ booleanValue: false })).toBe('no')
    expect(handleValue({ nullValue: null })).toBe('unknown')
  })

  it('should narrow doubleValue type in if/else chain', () => {
    function handleValue(value: Value): string {
      if (value.doubleValue !== undefined) {
        // TypeScript should know value.doubleValue is number here
        return value.doubleValue.toFixed(2)
      }
      return 'not a double'
    }

    expect(handleValue({ doubleValue: 3.14159 })).toBe('3.14')
    expect(handleValue({ integerValue: '3' })).toBe('not a double')
  })

  it('should narrow through multiple value types in chain', () => {
    function getTypeDescription(value: Value): string {
      if (value.stringValue !== undefined) {
        return `string of length ${value.stringValue.length}`
      } else if (value.integerValue !== undefined) {
        return `integer: ${value.integerValue}`
      } else if (value.doubleValue !== undefined) {
        return `double: ${value.doubleValue}`
      } else if (value.booleanValue !== undefined) {
        return `boolean: ${value.booleanValue}`
      } else if (value.nullValue !== undefined) {
        return 'null value'
      } else if (value.arrayValue !== undefined) {
        return `array with ${value.arrayValue.values?.length ?? 0} items`
      } else if (value.mapValue !== undefined) {
        return `map with ${Object.keys(value.mapValue.fields ?? {}).length} fields`
      }
      return 'other type'
    }

    expect(getTypeDescription({ stringValue: 'hello' })).toBe('string of length 5')
    expect(getTypeDescription({ integerValue: '100' })).toBe('integer: 100')
    expect(getTypeDescription({ doubleValue: 1.5 })).toBe('double: 1.5')
    expect(getTypeDescription({ booleanValue: true })).toBe('boolean: true')
    expect(getTypeDescription({ nullValue: null })).toBe('null value')
    expect(getTypeDescription({ arrayValue: { values: [{ nullValue: null }] } })).toBe(
      'array with 1 items'
    )
    expect(getTypeDescription({ mapValue: { fields: { a: { nullValue: null } } } })).toBe(
      'map with 1 fields'
    )
  })

  it('should narrow with nested if/else for complex operations', () => {
    function processNumericValue(value: Value): number {
      if (value.integerValue !== undefined) {
        const num = parseInt(value.integerValue, 10)
        if (num > 100) {
          return num - 100
        } else {
          return num * 2
        }
      } else if (value.doubleValue !== undefined) {
        if (Number.isNaN(value.doubleValue)) {
          return 0
        } else if (!Number.isFinite(value.doubleValue)) {
          return value.doubleValue > 0 ? Number.MAX_VALUE : Number.MIN_VALUE
        } else {
          return Math.round(value.doubleValue)
        }
      }
      return -1
    }

    expect(processNumericValue({ integerValue: '50' })).toBe(100)
    expect(processNumericValue({ integerValue: '150' })).toBe(50)
    expect(processNumericValue({ doubleValue: 3.7 })).toBe(4)
    expect(processNumericValue({ doubleValue: NaN })).toBe(0)
    expect(processNumericValue({ doubleValue: Infinity })).toBe(Number.MAX_VALUE)
    expect(processNumericValue({ stringValue: 'test' })).toBe(-1)
  })
})

// =============================================================================
// Using 'in' Expressions with Discriminant Property
// =============================================================================

describe('discriminated union - using in expressions with discriminant property', () => {
  it('should narrow type using in operator for stringValue', () => {
    const value: Value = { stringValue: 'test' }

    if ('stringValue' in value) {
      // TypeScript should narrow to a type where stringValue exists
      const str: string = value.stringValue!
      expect(str.toUpperCase()).toBe('TEST')
    }
  })

  it('should narrow type using in operator for integerValue', () => {
    const value: Value = { integerValue: '42' }

    if ('integerValue' in value) {
      // TypeScript should narrow to a type where integerValue exists
      const intStr: string = value.integerValue!
      expect(parseInt(intStr, 10)).toBe(42)
    }
  })

  it('should narrow type using in operator for arrayValue', () => {
    const value: Value = {
      arrayValue: { values: [{ stringValue: 'a' }, { stringValue: 'b' }] },
    }

    if ('arrayValue' in value) {
      // TypeScript should narrow to a type where arrayValue exists
      const arr: ArrayValue = value.arrayValue!
      expect(arr.values?.length).toBe(2)
    }
  })

  it('should narrow type using in operator for mapValue', () => {
    const value: Value = {
      mapValue: { fields: { key: { stringValue: 'value' } } },
    }

    if ('mapValue' in value) {
      // TypeScript should narrow to a type where mapValue exists
      const map: MapValue = value.mapValue!
      expect(Object.keys(map.fields ?? {}).length).toBe(1)
    }
  })

  it('should narrow type using in operator for geoPointValue', () => {
    const value: Value = {
      geoPointValue: { latitude: 40.7128, longitude: -74.006 },
    }

    if ('geoPointValue' in value) {
      // TypeScript should narrow to a type where geoPointValue exists
      const geo: GeoPoint = value.geoPointValue!
      expect(geo.latitude).toBeCloseTo(40.7128)
      expect(geo.longitude).toBeCloseTo(-74.006)
    }
  })

  it('should use in operator for type discrimination in function', () => {
    function isStringOrInteger(value: Value): 'string' | 'integer' | 'other' {
      if ('stringValue' in value) {
        return 'string'
      }
      if ('integerValue' in value) {
        return 'integer'
      }
      return 'other'
    }

    expect(isStringOrInteger({ stringValue: 'hello' })).toBe('string')
    expect(isStringOrInteger({ integerValue: '123' })).toBe('integer')
    expect(isStringOrInteger({ booleanValue: true })).toBe('other')
    expect(isStringOrInteger({ doubleValue: 1.5 })).toBe('other')
  })

  it('should combine multiple in checks for complex logic', () => {
    function describeValue(value: Value): string {
      const parts: string[] = []

      if ('stringValue' in value && value.stringValue !== undefined) {
        parts.push(`string(${value.stringValue.length} chars)`)
      }
      if ('integerValue' in value && value.integerValue !== undefined) {
        parts.push(`integer(${value.integerValue})`)
      }
      if ('doubleValue' in value && value.doubleValue !== undefined) {
        parts.push(`double(${value.doubleValue})`)
      }
      if ('booleanValue' in value && value.booleanValue !== undefined) {
        parts.push(`boolean(${value.booleanValue})`)
      }
      if ('arrayValue' in value && value.arrayValue !== undefined) {
        parts.push(`array(${value.arrayValue.values?.length ?? 0} items)`)
      }

      return parts.length > 0 ? parts.join(', ') : 'unknown'
    }

    expect(describeValue({ stringValue: 'hello' })).toBe('string(5 chars)')
    expect(describeValue({ integerValue: '42' })).toBe('integer(42)')
    expect(describeValue({ doubleValue: 3.14 })).toBe('double(3.14)')
    expect(describeValue({ booleanValue: false })).toBe('boolean(false)')
    expect(describeValue({ arrayValue: { values: [{ nullValue: null }] } })).toBe('array(1 items)')
  })
})

// =============================================================================
// Type Assertion After Narrowing
// =============================================================================

describe('discriminated union - type assertion after narrowing', () => {
  it('should allow type assertions after narrowing stringValue', () => {
    const value: Value = { stringValue: 'hello world' }

    if ('stringValue' in value) {
      // After narrowing, we can assert the type
      const str = value.stringValue as string
      expect(str.split(' ')).toEqual(['hello', 'world'])
    }
  })

  it('should allow type assertions after narrowing integerValue', () => {
    const value: Value = { integerValue: '9007199254740991' }

    if ('integerValue' in value) {
      // After narrowing, we can assert and use the value
      const intStr = value.integerValue as string
      expect(BigInt(intStr)).toBe(BigInt(Number.MAX_SAFE_INTEGER))
    }
  })

  it('should allow type assertions after narrowing arrayValue', () => {
    const value: Value = {
      arrayValue: {
        values: [
          { stringValue: 'first' },
          { stringValue: 'second' },
          { stringValue: 'third' },
        ],
      },
    }

    if ('arrayValue' in value) {
      const arr = value.arrayValue as ArrayValue
      const values = arr.values!

      // Further narrow array elements
      const strings = values
        .filter((v) => 'stringValue' in v)
        .map((v) => (v as { stringValue: string }).stringValue)

      expect(strings).toEqual(['first', 'second', 'third'])
    }
  })

  it('should allow type assertions after narrowing mapValue', () => {
    const value: Value = {
      mapValue: {
        fields: {
          name: { stringValue: 'John' },
          age: { integerValue: '30' },
          active: { booleanValue: true },
        },
      },
    }

    if ('mapValue' in value) {
      const map = value.mapValue as MapValue
      const fields = map.fields!

      // Extract and assert specific field types
      const name = fields['name']
      if ('stringValue' in name) {
        expect((name as { stringValue: string }).stringValue).toBe('John')
      }

      const age = fields['age']
      if ('integerValue' in age) {
        expect(parseInt((age as { integerValue: string }).integerValue, 10)).toBe(30)
      }
    }
  })

  it('should allow type assertions after narrowing geoPointValue', () => {
    const value: Value = {
      geoPointValue: { latitude: 51.5074, longitude: -0.1278 },
    }

    if ('geoPointValue' in value) {
      const geo = value.geoPointValue as GeoPoint
      // Use GeoPoint properties with full type safety
      const distance = Math.sqrt(geo.latitude ** 2 + geo.longitude ** 2)
      expect(distance).toBeCloseTo(51.5076, 3)
    }
  })

  it('should allow safe type assertions with runtime checks', () => {
    function safeGetString(value: Value): string | null {
      if ('stringValue' in value && typeof value.stringValue === 'string') {
        return value.stringValue as string
      }
      return null
    }

    function safeGetInteger(value: Value): number | null {
      if ('integerValue' in value && typeof value.integerValue === 'string') {
        const num = parseInt(value.integerValue as string, 10)
        return Number.isNaN(num) ? null : num
      }
      return null
    }

    expect(safeGetString({ stringValue: 'test' })).toBe('test')
    expect(safeGetString({ integerValue: '42' })).toBeNull()
    expect(safeGetInteger({ integerValue: '42' })).toBe(42)
    expect(safeGetInteger({ stringValue: 'test' })).toBeNull()
  })
})

// =============================================================================
// Combining Multiple Value Types
// =============================================================================

describe('discriminated union - combining multiple value types', () => {
  it('should handle array containing multiple value types', () => {
    const mixedArray: Value = {
      arrayValue: {
        values: [
          { stringValue: 'text' },
          { integerValue: '42' },
          { booleanValue: true },
          { doubleValue: 3.14 },
          { nullValue: null },
        ],
      },
    }

    if ('arrayValue' in mixedArray && mixedArray.arrayValue?.values) {
      const values = mixedArray.arrayValue.values

      // Process each value based on its type
      const processed = values.map((v) => {
        if ('stringValue' in v) return `S:${v.stringValue}`
        if ('integerValue' in v) return `I:${v.integerValue}`
        if ('booleanValue' in v) return `B:${v.booleanValue}`
        if ('doubleValue' in v) return `D:${v.doubleValue}`
        if ('nullValue' in v) return 'NULL'
        return 'UNKNOWN'
      })

      expect(processed).toEqual(['S:text', 'I:42', 'B:true', 'D:3.14', 'NULL'])
    }
  })

  it('should handle nested map with various value types', () => {
    const nestedMap: Value = {
      mapValue: {
        fields: {
          user: {
            mapValue: {
              fields: {
                name: { stringValue: 'Alice' },
                age: { integerValue: '28' },
                verified: { booleanValue: true },
              },
            },
          },
          scores: {
            arrayValue: {
              values: [{ doubleValue: 95.5 }, { doubleValue: 87.3 }, { doubleValue: 91.0 }],
            },
          },
          metadata: { nullValue: null },
        },
      },
    }

    if ('mapValue' in nestedMap && nestedMap.mapValue?.fields) {
      const fields = nestedMap.mapValue.fields

      // Access user map
      const userField = fields['user']
      if ('mapValue' in userField && userField.mapValue?.fields) {
        const userFields = userField.mapValue.fields
        expect('stringValue' in userFields['name']).toBe(true)
        if ('stringValue' in userFields['name']) {
          expect(userFields['name'].stringValue).toBe('Alice')
        }
      }

      // Access scores array
      const scoresField = fields['scores']
      if ('arrayValue' in scoresField && scoresField.arrayValue?.values) {
        const scores = scoresField.arrayValue.values
          .filter((v) => 'doubleValue' in v)
          .map((v) => (v as { doubleValue: number }).doubleValue)
        expect(scores).toEqual([95.5, 87.3, 91.0])
      }

      // Access null metadata
      const metadataField = fields['metadata']
      expect('nullValue' in metadataField).toBe(true)
    }
  })

  it('should transform mixed value types', () => {
    type TransformedValue = {
      type: string
      value: unknown
    }

    function transformValue(value: Value): TransformedValue {
      if ('nullValue' in value) {
        return { type: 'null', value: null }
      }
      if ('booleanValue' in value) {
        return { type: 'boolean', value: value.booleanValue }
      }
      if ('integerValue' in value) {
        return { type: 'integer', value: parseInt(value.integerValue!, 10) }
      }
      if ('doubleValue' in value) {
        return { type: 'double', value: value.doubleValue }
      }
      if ('stringValue' in value) {
        return { type: 'string', value: value.stringValue }
      }
      if ('timestampValue' in value) {
        return { type: 'timestamp', value: new Date(value.timestampValue!) }
      }
      if ('bytesValue' in value) {
        return { type: 'bytes', value: value.bytesValue }
      }
      if ('referenceValue' in value) {
        return { type: 'reference', value: value.referenceValue }
      }
      if ('geoPointValue' in value) {
        return { type: 'geopoint', value: value.geoPointValue }
      }
      if ('arrayValue' in value) {
        return {
          type: 'array',
          value: value.arrayValue?.values?.map(transformValue) ?? [],
        }
      }
      if ('mapValue' in value) {
        const transformed: Record<string, TransformedValue> = {}
        for (const [key, val] of Object.entries(value.mapValue?.fields ?? {})) {
          transformed[key] = transformValue(val)
        }
        return { type: 'map', value: transformed }
      }
      return { type: 'unknown', value: null }
    }

    expect(transformValue({ stringValue: 'hello' })).toEqual({
      type: 'string',
      value: 'hello',
    })
    expect(transformValue({ integerValue: '42' })).toEqual({
      type: 'integer',
      value: 42,
    })
    expect(transformValue({ booleanValue: true })).toEqual({
      type: 'boolean',
      value: true,
    })
    expect(
      transformValue({
        arrayValue: { values: [{ integerValue: '1' }, { integerValue: '2' }] },
      })
    ).toEqual({
      type: 'array',
      value: [
        { type: 'integer', value: 1 },
        { type: 'integer', value: 2 },
      ],
    })
  })

  it('should filter values by type from mixed collection', () => {
    const values: Value[] = [
      { stringValue: 'a' },
      { integerValue: '1' },
      { stringValue: 'b' },
      { booleanValue: true },
      { stringValue: 'c' },
      { integerValue: '2' },
      { nullValue: null },
    ]

    // Filter only string values
    const strings = values
      .filter((v): v is Value & { stringValue: string } => 'stringValue' in v)
      .map((v) => v.stringValue)

    expect(strings).toEqual(['a', 'b', 'c'])

    // Filter only integer values
    const integers = values
      .filter((v): v is Value & { integerValue: string } => 'integerValue' in v)
      .map((v) => parseInt(v.integerValue, 10))

    expect(integers).toEqual([1, 2])

    // Filter only boolean values
    const booleans = values
      .filter((v): v is Value & { booleanValue: boolean } => 'booleanValue' in v)
      .map((v) => v.booleanValue)

    expect(booleans).toEqual([true])
  })

  it('should aggregate values of different types', () => {
    const values: Value[] = [
      { integerValue: '10' },
      { doubleValue: 5.5 },
      { integerValue: '20' },
      { doubleValue: 3.7 },
      { stringValue: 'skip' },
      { integerValue: '30' },
    ]

    // Sum all numeric values
    const sum = values.reduce((acc, v) => {
      if ('integerValue' in v) {
        return acc + parseInt(v.integerValue!, 10)
      }
      if ('doubleValue' in v) {
        return acc + v.doubleValue!
      }
      return acc
    }, 0)

    expect(sum).toBeCloseTo(69.2)

    // Count by type
    const counts = values.reduce(
      (acc, v) => {
        if ('integerValue' in v) acc.integers++
        else if ('doubleValue' in v) acc.doubles++
        else if ('stringValue' in v) acc.strings++
        return acc
      },
      { integers: 0, doubles: 0, strings: 0 }
    )

    expect(counts).toEqual({ integers: 3, doubles: 2, strings: 1 })
  })

  it('should deeply traverse and collect all string values', () => {
    const deepStructure: Value = {
      mapValue: {
        fields: {
          name: { stringValue: 'root' },
          children: {
            arrayValue: {
              values: [
                {
                  mapValue: {
                    fields: {
                      name: { stringValue: 'child1' },
                      tags: {
                        arrayValue: {
                          values: [{ stringValue: 'tag1' }, { stringValue: 'tag2' }],
                        },
                      },
                    },
                  },
                },
                {
                  mapValue: {
                    fields: {
                      name: { stringValue: 'child2' },
                      description: { stringValue: 'desc' },
                    },
                  },
                },
              ],
            },
          },
        },
      },
    }

    function collectStrings(value: Value): string[] {
      const result: string[] = []

      if ('stringValue' in value && value.stringValue !== undefined) {
        result.push(value.stringValue)
      }
      if ('arrayValue' in value && value.arrayValue?.values) {
        for (const item of value.arrayValue.values) {
          result.push(...collectStrings(item))
        }
      }
      if ('mapValue' in value && value.mapValue?.fields) {
        for (const fieldValue of Object.values(value.mapValue.fields)) {
          result.push(...collectStrings(fieldValue))
        }
      }

      return result
    }

    const allStrings = collectStrings(deepStructure)
    expect(allStrings.sort()).toEqual(['child1', 'child2', 'desc', 'root', 'tag1', 'tag2'])
  })
})

// =============================================================================
// Type Guard Functions
// =============================================================================

describe('discriminated union - custom type guard functions', () => {
  // Type guard for string values
  function isStringValue(v: Value): v is { stringValue: string } {
    return 'stringValue' in v && v.stringValue !== undefined
  }

  // Type guard for integer values
  function isIntegerValue(v: Value): v is { integerValue: string } {
    return 'integerValue' in v && v.integerValue !== undefined
  }

  // Type guard for double values
  function isDoubleValue(v: Value): v is { doubleValue: number } {
    return 'doubleValue' in v && v.doubleValue !== undefined
  }

  // Type guard for boolean values
  function isBooleanValue(v: Value): v is { booleanValue: boolean } {
    return 'booleanValue' in v && v.booleanValue !== undefined
  }

  // Type guard for null values
  function isNullValue(v: Value): v is { nullValue: null } {
    return 'nullValue' in v
  }

  // Type guard for array values
  function isArrayValue(v: Value): v is { arrayValue: ArrayValue } {
    return 'arrayValue' in v && v.arrayValue !== undefined
  }

  // Type guard for map values
  function isMapValue(v: Value): v is { mapValue: MapValue } {
    return 'mapValue' in v && v.mapValue !== undefined
  }

  // Type guard for numeric values (integer or double)
  function isNumericValue(v: Value): v is { integerValue: string } | { doubleValue: number } {
    return isIntegerValue(v) || isDoubleValue(v)
  }

  it('should use type guards for clean narrowing', () => {
    const value: Value = { stringValue: 'hello' }

    if (isStringValue(value)) {
      // TypeScript knows value has stringValue: string
      expect(value.stringValue.length).toBe(5)
    }
  })

  it('should chain type guards with else-if', () => {
    function describeValue(value: Value): string {
      if (isStringValue(value)) {
        return `string: "${value.stringValue}"`
      } else if (isIntegerValue(value)) {
        return `integer: ${value.integerValue}`
      } else if (isDoubleValue(value)) {
        return `double: ${value.doubleValue}`
      } else if (isBooleanValue(value)) {
        return `boolean: ${value.booleanValue}`
      } else if (isNullValue(value)) {
        return 'null'
      } else if (isArrayValue(value)) {
        return `array[${value.arrayValue.values?.length ?? 0}]`
      } else if (isMapValue(value)) {
        return `map{${Object.keys(value.mapValue.fields ?? {}).join(', ')}}`
      }
      return 'unknown'
    }

    expect(describeValue({ stringValue: 'test' })).toBe('string: "test"')
    expect(describeValue({ integerValue: '42' })).toBe('integer: 42')
    expect(describeValue({ doubleValue: 3.14 })).toBe('double: 3.14')
    expect(describeValue({ booleanValue: false })).toBe('boolean: false')
    expect(describeValue({ nullValue: null })).toBe('null')
    expect(describeValue({ arrayValue: { values: [{ nullValue: null }] } })).toBe('array[1]')
    expect(describeValue({ mapValue: { fields: { a: { nullValue: null } } } })).toBe('map{a}')
  })

  it('should use compound type guard for numeric values', () => {
    function getNumericValue(value: Value): number | null {
      if (isNumericValue(value)) {
        if ('integerValue' in value) {
          return parseInt(value.integerValue, 10)
        } else {
          return value.doubleValue
        }
      }
      return null
    }

    expect(getNumericValue({ integerValue: '42' })).toBe(42)
    expect(getNumericValue({ doubleValue: 3.14 })).toBe(3.14)
    expect(getNumericValue({ stringValue: '42' })).toBeNull()
  })

  it('should filter arrays using type guards', () => {
    const values: Value[] = [
      { stringValue: 'a' },
      { integerValue: '1' },
      { stringValue: 'b' },
      { doubleValue: 2.5 },
    ]

    const strings = values.filter(isStringValue)
    const numerics = values.filter(isNumericValue)

    expect(strings.map((v) => v.stringValue)).toEqual(['a', 'b'])
    expect(numerics.length).toBe(2)
  })

  it('should use type guards in array methods', () => {
    const values: Value[] = [
      { stringValue: 'hello' },
      { stringValue: 'world' },
      { integerValue: '42' },
    ]

    // find with type guard
    const firstString = values.find(isStringValue)
    expect(firstString?.stringValue).toBe('hello')

    // every with type guard
    const allStrings = values.every(isStringValue)
    expect(allStrings).toBe(false)

    // some with type guard
    const hasString = values.some(isStringValue)
    expect(hasString).toBe(true)

    const stringValues: Value[] = [{ stringValue: 'a' }, { stringValue: 'b' }]
    expect(stringValues.every(isStringValue)).toBe(true)
  })
})
