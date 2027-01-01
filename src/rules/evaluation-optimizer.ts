/**
 * Evaluation Optimizer for Firebase Security Rules
 *
 * Provides safeguards against stack overflow and infinite loops during
 * recursive rule evaluation by tracking:
 * - Recursion depth (prevents stack overflow)
 * - Iteration count (prevents infinite loops)
 * - Execution time (prevents runaway evaluations)
 */

// ============================================================================
// Types
// ============================================================================

export interface EvaluationOptions {
  /** Maximum recursion depth before throwing */
  maxDepth: number
  /** Maximum loop iterations before throwing */
  maxIterations: number
  /** Evaluation timeout in milliseconds */
  timeout: number
}

export const DEFAULT_EVALUATION_OPTIONS: EvaluationOptions = {
  maxDepth: 100,
  maxIterations: 10000,
  timeout: 5000, // 5 seconds
}

// ============================================================================
// Errors
// ============================================================================

export class EvaluationLimitError extends Error {
  constructor(
    message: string,
    public readonly limitType: 'depth' | 'iterations' | 'timeout',
    public readonly currentValue: number,
    public readonly limitValue: number
  ) {
    super(message)
    this.name = 'EvaluationLimitError'
  }
}

// ============================================================================
// Evaluation Optimizer
// ============================================================================

export class EvaluationOptimizer {
  private depth = 0
  private iterations = 0
  private startTime = 0
  private options: EvaluationOptions

  constructor(options: Partial<EvaluationOptions> = {}) {
    this.options = { ...DEFAULT_EVALUATION_OPTIONS, ...options }
  }

  /**
   * Track entering a recursive call.
   * Call this before recursing into nested evaluations.
   * @throws {EvaluationLimitError} if max depth is exceeded
   */
  enter(): void {
    this.depth++
    this.checkLimits()
  }

  /**
   * Track exiting a recursive call.
   * Call this after returning from nested evaluations.
   */
  exit(): void {
    this.depth = Math.max(0, this.depth - 1)
  }

  /**
   * Track a loop iteration.
   * Call this inside loops that process data (e.g., array iteration).
   * @throws {EvaluationLimitError} if max iterations exceeded
   */
  iteration(): void {
    this.iterations++
    this.checkLimits()
  }

  /**
   * Check all limits and throw if any are exceeded.
   * @throws {EvaluationLimitError} if any limit is exceeded
   */
  checkLimits(): void {
    // Check depth limit
    if (this.depth > this.options.maxDepth) {
      throw new EvaluationLimitError(
        `Maximum recursion depth exceeded (${this.depth} > ${this.options.maxDepth})`,
        'depth',
        this.depth,
        this.options.maxDepth
      )
    }

    // Check iteration limit
    if (this.iterations > this.options.maxIterations) {
      throw new EvaluationLimitError(
        `Maximum iterations exceeded (${this.iterations} > ${this.options.maxIterations})`,
        'iterations',
        this.iterations,
        this.options.maxIterations
      )
    }

    // Check timeout (only if evaluation has started)
    if (this.startTime > 0) {
      const elapsed = Date.now() - this.startTime
      if (elapsed > this.options.timeout) {
        throw new EvaluationLimitError(
          `Evaluation timeout exceeded (${elapsed}ms > ${this.options.timeout}ms)`,
          'timeout',
          elapsed,
          this.options.timeout
        )
      }
    }
  }

  /**
   * Reset all counters for a new evaluation.
   * Call this before starting a new top-level evaluation.
   */
  reset(): void {
    this.depth = 0
    this.iterations = 0
    this.startTime = Date.now()
  }

  /**
   * Get the current recursion depth.
   */
  getDepth(): number {
    return this.depth
  }

  /**
   * Get the current iteration count.
   */
  getIterations(): number {
    return this.iterations
  }

  /**
   * Get elapsed time since reset in milliseconds.
   */
  getElapsedTime(): number {
    if (this.startTime === 0) return 0
    return Date.now() - this.startTime
  }

  /**
   * Get the current options.
   */
  getOptions(): EvaluationOptions {
    return { ...this.options }
  }

  /**
   * Update options (merges with existing).
   */
  setOptions(options: Partial<EvaluationOptions>): void {
    this.options = { ...this.options, ...options }
  }

  /**
   * Execute a function with automatic enter/exit tracking.
   * Ensures exit() is called even if the function throws.
   */
  withDepthTracking<T>(fn: () => T): T {
    this.enter()
    try {
      return fn()
    } finally {
      this.exit()
    }
  }

  /**
   * Execute an async function with automatic enter/exit tracking.
   * Ensures exit() is called even if the function throws.
   */
  async withDepthTrackingAsync<T>(fn: () => Promise<T>): Promise<T> {
    this.enter()
    try {
      return await fn()
    } finally {
      this.exit()
    }
  }
}

/**
 * Creates a new evaluation optimizer instance.
 */
export function createEvaluationOptimizer(options?: Partial<EvaluationOptions>): EvaluationOptimizer {
  return new EvaluationOptimizer(options)
}
