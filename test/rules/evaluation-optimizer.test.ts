import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import {
  EvaluationOptimizer,
  EvaluationLimitError,
  createEvaluationOptimizer,
  DEFAULT_EVALUATION_OPTIONS,
  type EvaluationOptions,
} from '../../src/rules/evaluation-optimizer'
import {
  createEvaluator,
  type EvaluatorContext,
  type RulesEvaluator,
} from '../../src/rules/evaluator'

/**
 * Tests for Evaluation Optimizer
 *
 * These tests verify that the evaluation optimizer correctly:
 * - Tracks recursion depth and throws at limits
 * - Tracks iteration count and throws at limits
 * - Enforces evaluation timeouts
 * - Integrates with the RulesEvaluator
 */

describe('EvaluationOptimizer', () => {
  let optimizer: EvaluationOptimizer

  beforeEach(() => {
    optimizer = createEvaluationOptimizer()
  })

  describe('Default Options', () => {
    it('should have sensible default options', () => {
      expect(DEFAULT_EVALUATION_OPTIONS.maxDepth).toBe(100)
      expect(DEFAULT_EVALUATION_OPTIONS.maxIterations).toBe(10000)
      expect(DEFAULT_EVALUATION_OPTIONS.timeout).toBe(5000)
    })

    it('should use default options when none provided', () => {
      const options = optimizer.getOptions()
      expect(options.maxDepth).toBe(100)
      expect(options.maxIterations).toBe(10000)
      expect(options.timeout).toBe(5000)
    })

    it('should allow custom options', () => {
      const customOptimizer = createEvaluationOptimizer({
        maxDepth: 50,
        maxIterations: 5000,
        timeout: 1000,
      })
      const options = customOptimizer.getOptions()
      expect(options.maxDepth).toBe(50)
      expect(options.maxIterations).toBe(5000)
      expect(options.timeout).toBe(1000)
    })

    it('should allow partial custom options', () => {
      const customOptimizer = createEvaluationOptimizer({ maxDepth: 50 })
      const options = customOptimizer.getOptions()
      expect(options.maxDepth).toBe(50)
      expect(options.maxIterations).toBe(10000) // default
      expect(options.timeout).toBe(5000) // default
    })
  })

  describe('Depth Tracking', () => {
    it('should track depth with enter/exit', () => {
      expect(optimizer.getDepth()).toBe(0)

      optimizer.enter()
      expect(optimizer.getDepth()).toBe(1)

      optimizer.enter()
      expect(optimizer.getDepth()).toBe(2)

      optimizer.exit()
      expect(optimizer.getDepth()).toBe(1)

      optimizer.exit()
      expect(optimizer.getDepth()).toBe(0)
    })

    it('should not go below zero depth', () => {
      optimizer.exit()
      optimizer.exit()
      expect(optimizer.getDepth()).toBe(0)
    })

    it('should throw EvaluationLimitError when max depth exceeded', () => {
      const shallowOptimizer = createEvaluationOptimizer({ maxDepth: 5 })

      for (let i = 0; i < 5; i++) {
        shallowOptimizer.enter()
      }
      expect(shallowOptimizer.getDepth()).toBe(5)

      // This should throw
      expect(() => shallowOptimizer.enter()).toThrow(EvaluationLimitError)
      expect(() => shallowOptimizer.enter()).toThrow('Maximum recursion depth exceeded')
    })

    it('should include limit details in error', () => {
      const shallowOptimizer = createEvaluationOptimizer({ maxDepth: 3 })

      try {
        for (let i = 0; i < 10; i++) {
          shallowOptimizer.enter()
        }
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(EvaluationLimitError)
        const limitError = error as EvaluationLimitError
        expect(limitError.limitType).toBe('depth')
        expect(limitError.currentValue).toBe(4)
        expect(limitError.limitValue).toBe(3)
      }
    })
  })

  describe('Iteration Tracking', () => {
    it('should track iterations', () => {
      expect(optimizer.getIterations()).toBe(0)

      optimizer.iteration()
      expect(optimizer.getIterations()).toBe(1)

      optimizer.iteration()
      optimizer.iteration()
      expect(optimizer.getIterations()).toBe(3)
    })

    it('should throw EvaluationLimitError when max iterations exceeded', () => {
      const limitedOptimizer = createEvaluationOptimizer({ maxIterations: 5 })

      for (let i = 0; i < 5; i++) {
        limitedOptimizer.iteration()
      }
      expect(limitedOptimizer.getIterations()).toBe(5)

      // This should throw
      expect(() => limitedOptimizer.iteration()).toThrow(EvaluationLimitError)
      expect(() => limitedOptimizer.iteration()).toThrow('Maximum iterations exceeded')
    })

    it('should include iteration details in error', () => {
      const limitedOptimizer = createEvaluationOptimizer({ maxIterations: 10 })

      try {
        for (let i = 0; i < 20; i++) {
          limitedOptimizer.iteration()
        }
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(EvaluationLimitError)
        const limitError = error as EvaluationLimitError
        expect(limitError.limitType).toBe('iterations')
        expect(limitError.currentValue).toBe(11)
        expect(limitError.limitValue).toBe(10)
      }
    })
  })

  describe('Timeout Tracking', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('should track elapsed time after reset', () => {
      optimizer.reset()
      expect(optimizer.getElapsedTime()).toBeGreaterThanOrEqual(0)
    })

    it('should throw EvaluationLimitError when timeout exceeded', () => {
      const quickOptimizer = createEvaluationOptimizer({ timeout: 100 })
      quickOptimizer.reset()

      // Advance time past the timeout
      vi.advanceTimersByTime(150)

      expect(() => quickOptimizer.checkLimits()).toThrow(EvaluationLimitError)
      expect(() => quickOptimizer.checkLimits()).toThrow('Evaluation timeout exceeded')
    })

    it('should include timeout details in error', () => {
      const quickOptimizer = createEvaluationOptimizer({ timeout: 50 })
      quickOptimizer.reset()

      vi.advanceTimersByTime(100)

      try {
        quickOptimizer.checkLimits()
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(EvaluationLimitError)
        const limitError = error as EvaluationLimitError
        expect(limitError.limitType).toBe('timeout')
        expect(limitError.currentValue).toBeGreaterThanOrEqual(100)
        expect(limitError.limitValue).toBe(50)
      }
    })

    it('should not throw timeout before reset is called', () => {
      const quickOptimizer = createEvaluationOptimizer({ timeout: 10 })
      vi.advanceTimersByTime(1000)

      // Should not throw because timer hasn't been started
      expect(() => quickOptimizer.checkLimits()).not.toThrow()
    })
  })

  describe('Reset', () => {
    it('should reset all counters', () => {
      optimizer.enter()
      optimizer.enter()
      optimizer.iteration()
      optimizer.iteration()
      optimizer.iteration()

      expect(optimizer.getDepth()).toBe(2)
      expect(optimizer.getIterations()).toBe(3)

      optimizer.reset()

      expect(optimizer.getDepth()).toBe(0)
      expect(optimizer.getIterations()).toBe(0)
    })
  })

  describe('setOptions', () => {
    it('should update options', () => {
      optimizer.setOptions({ maxDepth: 25 })
      expect(optimizer.getOptions().maxDepth).toBe(25)
      expect(optimizer.getOptions().maxIterations).toBe(10000) // unchanged
    })
  })

  describe('withDepthTracking', () => {
    it('should automatically enter and exit', () => {
      expect(optimizer.getDepth()).toBe(0)

      const result = optimizer.withDepthTracking(() => {
        expect(optimizer.getDepth()).toBe(1)
        return 'value'
      })

      expect(result).toBe('value')
      expect(optimizer.getDepth()).toBe(0)
    })

    it('should exit even when function throws', () => {
      expect(optimizer.getDepth()).toBe(0)

      expect(() =>
        optimizer.withDepthTracking(() => {
          expect(optimizer.getDepth()).toBe(1)
          throw new Error('test error')
        })
      ).toThrow('test error')

      expect(optimizer.getDepth()).toBe(0)
    })

    it('should allow nested calls', () => {
      const result = optimizer.withDepthTracking(() => {
        expect(optimizer.getDepth()).toBe(1)
        return optimizer.withDepthTracking(() => {
          expect(optimizer.getDepth()).toBe(2)
          return 'nested'
        })
      })

      expect(result).toBe('nested')
      expect(optimizer.getDepth()).toBe(0)
    })
  })

  describe('withDepthTrackingAsync', () => {
    it('should automatically enter and exit for async functions', async () => {
      expect(optimizer.getDepth()).toBe(0)

      const result = await optimizer.withDepthTrackingAsync(async () => {
        expect(optimizer.getDepth()).toBe(1)
        await Promise.resolve()
        return 'async value'
      })

      expect(result).toBe('async value')
      expect(optimizer.getDepth()).toBe(0)
    })

    it('should exit even when async function throws', async () => {
      expect(optimizer.getDepth()).toBe(0)

      await expect(
        optimizer.withDepthTrackingAsync(async () => {
          expect(optimizer.getDepth()).toBe(1)
          throw new Error('async error')
        })
      ).rejects.toThrow('async error')

      expect(optimizer.getDepth()).toBe(0)
    })
  })
})

describe('RulesEvaluator with EvaluationOptimizer', () => {
  let evaluator: RulesEvaluator

  const createContext = (): EvaluatorContext => ({
    request: {
      auth: {
        uid: 'user123',
        token: {},
      },
      resource: { data: {} },
      method: 'get',
      path: '/databases/default/documents/posts/123',
      time: new Date(),
    },
    resource: {
      data: { a: true },
      id: '123',
      __name__: 'posts/123',
    },
    database: 'default',
  })

  describe('Depth Limits Integration', () => {
    it('should throw when recursion depth exceeded', () => {
      // Use a low depth limit to make testing faster
      evaluator = createEvaluator({ maxDepth: 20 })
      const context = createContext()

      // Create a deeply nested expression
      // Each && adds recursive depth in evaluation
      let deepExpression = 'true'
      for (let i = 0; i < 50; i++) {
        deepExpression = `(${deepExpression} && true)`
      }

      expect(() => evaluator.evaluate(deepExpression, context)).toThrow(EvaluationLimitError)
    })

    it('should allow expressions within depth limit', () => {
      evaluator = createEvaluator({ maxDepth: 100 })
      const context = createContext()

      // Create a nested expression within the limit
      let nestedExpression = 'true'
      for (let i = 0; i < 20; i++) {
        nestedExpression = `(${nestedExpression} && true)`
      }

      expect(() => evaluator.evaluate(nestedExpression, context)).not.toThrow()
      expect(evaluator.evaluate(nestedExpression, context)).toBe(true)
    })

    it('should throw descriptive error for depth exceeded', () => {
      evaluator = createEvaluator({ maxDepth: 10 })
      const context = createContext()

      let deepExpression = 'true'
      for (let i = 0; i < 30; i++) {
        deepExpression = `(${deepExpression} && true)`
      }

      try {
        evaluator.evaluate(deepExpression, context)
        expect.fail('Should have thrown')
      } catch (error) {
        expect(error).toBeInstanceOf(EvaluationLimitError)
        expect((error as EvaluationLimitError).limitType).toBe('depth')
      }
    })
  })

  describe('Iteration Limits Integration', () => {
    it('should throw when iteration limit exceeded with large arrays', () => {
      evaluator = createEvaluator({ maxIterations: 10 })
      const context = createContext()

      // Create a large array literal that will exceed iteration limit
      const largeArray = Array(20).fill("'x'").join(', ')
      const expression = `[${largeArray}].size() == 20`

      expect(() => evaluator.evaluate(expression, context)).toThrow(EvaluationLimitError)
    })

    it('should allow expressions within iteration limit', () => {
      evaluator = createEvaluator({ maxIterations: 100 })
      const context = createContext()

      // Small array within limit
      const expression = "['a', 'b', 'c'].size() == 3"

      expect(() => evaluator.evaluate(expression, context)).not.toThrow()
      expect(evaluator.evaluate(expression, context)).toBe(true)
    })

    it('should track iterations in hasAny method', () => {
      evaluator = createEvaluator({ maxIterations: 5 })

      const context: EvaluatorContext = {
        request: {
          auth: {
            uid: 'user123',
            token: { roles: ['a', 'b', 'c'] },
          },
          resource: { data: {} },
          method: 'get',
          path: '/databases/default/documents/posts/123',
          time: new Date(),
        },
        resource: null,
        database: 'default',
      }

      // hasAny with a large search array should exceed iteration limit
      const largeSearchArray = Array(10).fill("'x'").join(', ')
      const expression = `request.auth.token.roles.hasAny([${largeSearchArray}])`

      expect(() => evaluator.evaluate(expression, context)).toThrow(EvaluationLimitError)
    })

    it('should track iterations in hasAll method', () => {
      evaluator = createEvaluator({ maxIterations: 5 })

      const context: EvaluatorContext = {
        request: {
          auth: {
            uid: 'user123',
            token: { roles: ['a', 'b', 'c'] },
          },
          resource: { data: {} },
          method: 'get',
          path: '/databases/default/documents/posts/123',
          time: new Date(),
        },
        resource: null,
        database: 'default',
      }

      // hasAll with a large search array should exceed iteration limit
      const largeSearchArray = Array(10).fill("'x'").join(', ')
      const expression = `request.auth.token.roles.hasAll([${largeSearchArray}])`

      expect(() => evaluator.evaluate(expression, context)).toThrow(EvaluationLimitError)
    })
  })

  describe('Timeout Limits Integration', () => {
    // Note: Testing actual timeouts is tricky without blocking
    // These tests verify the timeout infrastructure is in place

    it('should expose optimizer for timeout configuration', () => {
      evaluator = createEvaluator({ timeout: 1000 })
      const optimizer = evaluator.getOptimizer()

      expect(optimizer).toBeDefined()
      expect(optimizer.getOptions().timeout).toBe(1000)
    })

    it('should allow updating options via setOptions', () => {
      evaluator = createEvaluator()
      evaluator.setOptions({ timeout: 2000, maxDepth: 50 })

      const optimizer = evaluator.getOptimizer()
      expect(optimizer.getOptions().timeout).toBe(2000)
      expect(optimizer.getOptions().maxDepth).toBe(50)
    })
  })

  describe('Reset Behavior', () => {
    it('should reset optimizer state between evaluations', () => {
      evaluator = createEvaluator({ maxIterations: 100 })
      const context = createContext()

      // First evaluation uses some iterations
      evaluator.evaluate("['a', 'b', 'c'].size() == 3", context)

      // Second evaluation should start fresh, not accumulate
      // If iterations accumulated, this would eventually fail
      for (let i = 0; i < 5; i++) {
        expect(() =>
          evaluator.evaluate("['a', 'b', 'c', 'd', 'e'].size() == 5", context)
        ).not.toThrow()
      }
    })
  })
})
