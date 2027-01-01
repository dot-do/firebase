/**
 * Tests for Firebase Storage Content-Type Validation
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  validateContentType,
  validateContentTypeWithSize,
  matchesMimePattern,
  matchesAnyMimePattern,
  COMMON_MIME_TYPES,
  imagesOnly,
  documentsOnly,
  mediaOnly,
  denyExecutables,
  combineRules,
  getMainType,
  getSubtype,
  normalizeContentType,
  type ContentTypeValidation,
} from '../../src/storage/content-type-validator.js'
import {
  validateStorageContentType,
  updateStorageConfig,
  resetStorageConfig,
} from '../../src/storage/config.js'

// ============================================================================
// Pattern Matching Tests
// ============================================================================

describe('matchesMimePattern', () => {
  describe('exact matches', () => {
    it('should match exact content types', () => {
      expect(matchesMimePattern('image/png', 'image/png')).toBe(true)
      expect(matchesMimePattern('application/pdf', 'application/pdf')).toBe(true)
      expect(matchesMimePattern('text/plain', 'text/plain')).toBe(true)
    })

    it('should not match different content types', () => {
      expect(matchesMimePattern('image/png', 'image/jpeg')).toBe(false)
      expect(matchesMimePattern('application/pdf', 'application/json')).toBe(false)
    })

    it('should be case-insensitive', () => {
      expect(matchesMimePattern('IMAGE/PNG', 'image/png')).toBe(true)
      expect(matchesMimePattern('image/png', 'IMAGE/PNG')).toBe(true)
      expect(matchesMimePattern('Image/Png', 'image/PNG')).toBe(true)
    })
  })

  describe('wildcard patterns', () => {
    it('should match subtype wildcards', () => {
      expect(matchesMimePattern('image/png', 'image/*')).toBe(true)
      expect(matchesMimePattern('image/jpeg', 'image/*')).toBe(true)
      expect(matchesMimePattern('image/gif', 'image/*')).toBe(true)
      expect(matchesMimePattern('video/mp4', 'video/*')).toBe(true)
      expect(matchesMimePattern('audio/mpeg', 'audio/*')).toBe(true)
    })

    it('should not match wrong main type with subtype wildcard', () => {
      expect(matchesMimePattern('video/mp4', 'image/*')).toBe(false)
      expect(matchesMimePattern('audio/mpeg', 'video/*')).toBe(false)
      expect(matchesMimePattern('application/pdf', 'image/*')).toBe(false)
    })

    it('should match universal wildcard', () => {
      expect(matchesMimePattern('image/png', '*')).toBe(true)
      expect(matchesMimePattern('video/mp4', '*')).toBe(true)
      expect(matchesMimePattern('application/octet-stream', '*')).toBe(true)
    })

    it('should match */* wildcard', () => {
      expect(matchesMimePattern('image/png', '*/*')).toBe(true)
      expect(matchesMimePattern('video/mp4', '*/*')).toBe(true)
    })

    it('should match main type wildcards', () => {
      expect(matchesMimePattern('text/xml', '*/xml')).toBe(true)
      expect(matchesMimePattern('application/xml', '*/xml')).toBe(true)
    })
  })

  describe('edge cases', () => {
    it('should handle whitespace in content types', () => {
      expect(matchesMimePattern('  image/png  ', 'image/png')).toBe(true)
      expect(matchesMimePattern('image/png', '  image/png  ')).toBe(true)
    })

    it('should handle content types with parameters', () => {
      expect(matchesMimePattern('text/plain; charset=utf-8', '*/plain')).toBe(true)
    })
  })
})

describe('matchesAnyMimePattern', () => {
  it('should match if any pattern matches', () => {
    expect(matchesAnyMimePattern('image/png', ['image/*', 'video/*'])).toBe(true)
    expect(matchesAnyMimePattern('video/mp4', ['image/*', 'video/*'])).toBe(true)
    expect(matchesAnyMimePattern('application/pdf', ['image/*', 'application/pdf'])).toBe(true)
  })

  it('should not match if no pattern matches', () => {
    expect(matchesAnyMimePattern('application/pdf', ['image/*', 'video/*'])).toBe(false)
    expect(matchesAnyMimePattern('text/plain', ['image/*', 'application/json'])).toBe(false)
  })

  it('should return false for empty pattern array', () => {
    expect(matchesAnyMimePattern('image/png', [])).toBe(false)
  })
})

// ============================================================================
// Validation Tests
// ============================================================================

describe('validateContentType', () => {
  describe('with allowed list', () => {
    it('should accept allowed content types', () => {
      const rules: ContentTypeValidation = {
        allowed: ['image/*', 'application/pdf'],
      }

      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
      expect(validateContentType('image/jpeg', rules)).toEqual({ valid: true })
      expect(validateContentType('application/pdf', rules)).toEqual({ valid: true })
    })

    it('should reject non-allowed content types', () => {
      const rules: ContentTypeValidation = {
        allowed: ['image/*'],
      }

      const result = validateContentType('application/pdf', rules)
      expect(result.valid).toBe(false)
      expect(result.reason).toContain('not allowed')
      expect(result.reason).toContain('image/*')
    })
  })

  describe('with denied list', () => {
    it('should reject denied content types', () => {
      const rules: ContentTypeValidation = {
        denied: ['application/x-executable', 'application/x-sh'],
      }

      const result = validateContentType('application/x-executable', rules)
      expect(result.valid).toBe(false)
      expect(result.reason).toContain('denied')
    })

    it('should accept non-denied content types', () => {
      const rules: ContentTypeValidation = {
        denied: ['application/x-executable'],
      }

      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
      expect(validateContentType('application/pdf', rules)).toEqual({ valid: true })
    })

    it('should deny using wildcard patterns', () => {
      const rules: ContentTypeValidation = {
        denied: ['application/*'],
      }

      expect(validateContentType('application/x-executable', rules).valid).toBe(false)
      expect(validateContentType('application/x-sh', rules).valid).toBe(false)
      expect(validateContentType('application/pdf', rules).valid).toBe(false)
      // Non-application types should be allowed
      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
    })
  })

  describe('with combined allowed and denied', () => {
    it('should deny even if allowed pattern matches', () => {
      const rules: ContentTypeValidation = {
        allowed: ['image/*'],
        denied: ['image/svg+xml'],
      }

      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
      expect(validateContentType('image/svg+xml', rules).valid).toBe(false)
    })
  })

  describe('edge cases', () => {
    it('should reject empty content type', () => {
      const result = validateContentType('', { allowed: ['image/*'] })
      expect(result.valid).toBe(false)
      expect(result.reason).toContain('required')
    })

    it('should accept any content type when no rules specified', () => {
      expect(validateContentType('image/png', {})).toEqual({ valid: true })
      expect(validateContentType('application/x-executable', {})).toEqual({ valid: true })
    })
  })
})

describe('validateContentTypeWithSize', () => {
  it('should validate both content type and size', () => {
    const rules: ContentTypeValidation = {
      allowed: ['image/*'],
      maxSize: 5 * 1024 * 1024, // 5MB
    }

    // Valid type and size
    expect(validateContentTypeWithSize('image/png', 1024, rules)).toEqual({ valid: true })

    // Valid type but too large
    const result = validateContentTypeWithSize('image/png', 10 * 1024 * 1024, rules)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('exceeds maximum')
  })

  it('should reject invalid content type regardless of size', () => {
    const rules: ContentTypeValidation = {
      allowed: ['image/*'],
      maxSize: 100 * 1024 * 1024,
    }

    const result = validateContentTypeWithSize('application/pdf', 1024, rules)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('not allowed')
  })
})

// ============================================================================
// Preset Builders Tests
// ============================================================================

describe('preset builders', () => {
  describe('imagesOnly', () => {
    it('should create rules that allow only images', () => {
      const rules = imagesOnly()
      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
      expect(validateContentType('image/jpeg', rules)).toEqual({ valid: true })
      expect(validateContentType('video/mp4', rules).valid).toBe(false)
    })

    it('should support max size', () => {
      const rules = imagesOnly(1024)
      const result = validateContentTypeWithSize('image/png', 2048, rules)
      expect(result.valid).toBe(false)
    })
  })

  describe('documentsOnly', () => {
    it('should create rules that allow only documents', () => {
      const rules = documentsOnly()
      expect(validateContentType('application/pdf', rules)).toEqual({ valid: true })
      expect(validateContentType('text/plain', rules)).toEqual({ valid: true })
      expect(validateContentType('image/png', rules).valid).toBe(false)
    })
  })

  describe('mediaOnly', () => {
    it('should create rules that allow audio and video', () => {
      const rules = mediaOnly()
      expect(validateContentType('audio/mpeg', rules)).toEqual({ valid: true })
      expect(validateContentType('video/mp4', rules)).toEqual({ valid: true })
      expect(validateContentType('image/png', rules).valid).toBe(false)
    })
  })

  describe('denyExecutables', () => {
    it('should deny executable content types', () => {
      const rules = denyExecutables()
      expect(validateContentType('application/x-executable', rules).valid).toBe(false)
      expect(validateContentType('application/x-sh', rules).valid).toBe(false)
      expect(validateContentType('image/png', rules)).toEqual({ valid: true })
    })
  })
})

describe('combineRules', () => {
  it('should merge allowed lists', () => {
    const rule1: ContentTypeValidation = { allowed: ['image/*'] }
    const rule2: ContentTypeValidation = { allowed: ['video/*'] }
    const combined = combineRules(rule1, rule2)

    expect(combined.allowed).toContain('image/*')
    expect(combined.allowed).toContain('video/*')
  })

  it('should merge denied lists', () => {
    const rule1: ContentTypeValidation = { denied: ['application/x-executable'] }
    const rule2: ContentTypeValidation = { denied: ['application/x-sh'] }
    const combined = combineRules(rule1, rule2)

    expect(combined.denied).toContain('application/x-executable')
    expect(combined.denied).toContain('application/x-sh')
  })

  it('should use smallest maxSize', () => {
    const rule1: ContentTypeValidation = { maxSize: 10 * 1024 * 1024 }
    const rule2: ContentTypeValidation = { maxSize: 5 * 1024 * 1024 }
    const combined = combineRules(rule1, rule2)

    expect(combined.maxSize).toBe(5 * 1024 * 1024)
  })

  it('should deduplicate arrays', () => {
    const rule1: ContentTypeValidation = { allowed: ['image/*'] }
    const rule2: ContentTypeValidation = { allowed: ['image/*', 'video/*'] }
    const combined = combineRules(rule1, rule2)

    expect(combined.allowed?.filter(t => t === 'image/*').length).toBe(1)
  })
})

// ============================================================================
// Utility Function Tests
// ============================================================================

describe('utility functions', () => {
  describe('getMainType', () => {
    it('should extract main type', () => {
      expect(getMainType('image/png')).toBe('image')
      expect(getMainType('application/pdf')).toBe('application')
      expect(getMainType('text/plain')).toBe('text')
    })

    it('should handle uppercase', () => {
      expect(getMainType('IMAGE/PNG')).toBe('image')
    })
  })

  describe('getSubtype', () => {
    it('should extract subtype', () => {
      expect(getSubtype('image/png')).toBe('png')
      expect(getSubtype('application/pdf')).toBe('pdf')
    })

    it('should strip parameters', () => {
      expect(getSubtype('text/plain; charset=utf-8')).toBe('plain')
    })
  })

  describe('normalizeContentType', () => {
    it('should normalize content types', () => {
      expect(normalizeContentType('IMAGE/PNG')).toBe('image/png')
      expect(normalizeContentType('  image/png  ')).toBe('image/png')
      expect(normalizeContentType('text/plain; charset=utf-8')).toBe('text/plain')
    })
  })
})

// ============================================================================
// COMMON_MIME_TYPES Tests
// ============================================================================

describe('COMMON_MIME_TYPES', () => {
  it('should have image types', () => {
    expect(COMMON_MIME_TYPES.images).toContain('image/jpeg')
    expect(COMMON_MIME_TYPES.images).toContain('image/png')
    expect(COMMON_MIME_TYPES.images).toContain('image/gif')
  })

  it('should have document types', () => {
    expect(COMMON_MIME_TYPES.documents).toContain('application/pdf')
    expect(COMMON_MIME_TYPES.documents).toContain('text/plain')
  })

  it('should have audio types', () => {
    expect(COMMON_MIME_TYPES.audio).toContain('audio/mpeg')
    expect(COMMON_MIME_TYPES.audio).toContain('audio/wav')
  })

  it('should have video types', () => {
    expect(COMMON_MIME_TYPES.video).toContain('video/mp4')
    expect(COMMON_MIME_TYPES.video).toContain('video/webm')
  })

  it('should have executable types for deny lists', () => {
    expect(COMMON_MIME_TYPES.executables).toContain('application/x-executable')
    expect(COMMON_MIME_TYPES.executables).toContain('application/x-sh')
  })
})

// ============================================================================
// Storage Config Integration Tests
// ============================================================================

describe('validateStorageContentType', () => {
  beforeEach(() => {
    resetStorageConfig()
  })

  afterEach(() => {
    resetStorageConfig()
  })

  it('should allow all types when no validation configured', () => {
    const result = validateStorageContentType('uploads/test.exe', 'application/x-executable')
    expect(result.valid).toBe(true)
  })

  it('should apply global content type validation', () => {
    updateStorageConfig({
      contentTypeValidation: {
        allowed: ['image/*', 'application/pdf'],
      },
    })

    expect(validateStorageContentType('uploads/photo.png', 'image/png')).toEqual({ valid: true })
    expect(validateStorageContentType('uploads/doc.pdf', 'application/pdf')).toEqual({ valid: true })

    const result = validateStorageContentType('uploads/script.sh', 'application/x-sh')
    expect(result.valid).toBe(false)
  })

  it('should apply path-specific validation', () => {
    updateStorageConfig({
      pathContentTypeValidation: {
        'images/': { allowed: ['image/*'] },
        'documents/': { allowed: ['application/pdf', 'text/*'] },
      },
    })

    // Images path only allows images
    expect(validateStorageContentType('images/photo.png', 'image/png')).toEqual({ valid: true })
    expect(validateStorageContentType('images/doc.pdf', 'application/pdf').valid).toBe(false)

    // Documents path allows PDFs and text
    expect(validateStorageContentType('documents/doc.pdf', 'application/pdf')).toEqual({ valid: true })
    expect(validateStorageContentType('documents/readme.txt', 'text/plain')).toEqual({ valid: true })
    expect(validateStorageContentType('documents/photo.png', 'image/png').valid).toBe(false)
  })

  it('should match longest path prefix', () => {
    updateStorageConfig({
      pathContentTypeValidation: {
        'users/': { allowed: ['image/*', 'application/pdf'] },
        'users/avatars/': { allowed: ['image/*'], maxSize: 1024 * 1024 },
      },
    })

    // General users path allows images and PDFs
    expect(validateStorageContentType('users/doc.pdf', 'application/pdf')).toEqual({ valid: true })

    // Avatars path only allows images
    expect(validateStorageContentType('users/avatars/photo.png', 'image/png')).toEqual({ valid: true })
    expect(validateStorageContentType('users/avatars/doc.pdf', 'application/pdf').valid).toBe(false)
  })

  it('should combine global and path rules', () => {
    updateStorageConfig({
      contentTypeValidation: {
        denied: ['application/x-executable'],
      },
      pathContentTypeValidation: {
        'uploads/': { allowed: ['image/*', 'application/pdf'] },
      },
    })

    // Should allow images in uploads
    expect(validateStorageContentType('uploads/photo.png', 'image/png')).toEqual({ valid: true })

    // Global deny should still apply
    expect(validateStorageContentType('other/script.exe', 'application/x-executable').valid).toBe(false)
  })

  it('should validate size with path rules', () => {
    updateStorageConfig({
      pathContentTypeValidation: {
        'avatars/': {
          allowed: ['image/*'],
          maxSize: 1024 * 1024, // 1MB
        },
      },
    })

    // Small image should be valid
    expect(validateStorageContentType('avatars/photo.png', 'image/png', 500 * 1024)).toEqual({ valid: true })

    // Large image should be rejected
    const result = validateStorageContentType('avatars/photo.png', 'image/png', 2 * 1024 * 1024)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('exceeds maximum')
  })
})
