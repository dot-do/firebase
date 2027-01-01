/**
 * @fileoverview Performance tracking utilities for the DI Container
 *
 * Provides instrumentation for measuring and debugging container resolution performance.
 * Enable tracking in development/debugging scenarios to identify slow resolutions.
 *
 * @example
 * ```typescript
 * import { Container } from './container'
 * import { enablePerfTracking, getResolutionStats, clearPerfStats } from './container-perf'
 *
 * const container = new Container()
 * enablePerfTracking(container)
 *
 * // Use container normally
 * container.register('service', { factory: () => new Service() })
 * container.resolve('service')
 *
 * // Check performance stats
 * const stats = getResolutionStats(container)
 * console.log(stats)
 * // [{ serviceName: 'service', resolveCount: 1, totalTimeMs: 0.5, avgTimeMs: 0.5 }]
 *
 * // Clean up
 * clearPerfStats(container)
 * ```
 */

import type { Container } from './container'

/**
 * Statistics for a single service's resolution performance
 */
export interface ResolutionStats {
  /** Name of the service */
  serviceName: string
  /** Number of times this service has been resolved */
  resolveCount: number
  /** Total time spent resolving this service (in milliseconds) */
  totalTimeMs: number
  /** Average time per resolution (in milliseconds) */
  avgTimeMs: number
}

/**
 * Internal storage for performance data, keyed by container instance
 */
const perfDataMap = new WeakMap<
  Container,
  Map<string, { resolveCount: number; totalTimeMs: number }>
>()

/**
 * Track whether a container has performance tracking enabled
 */
const enabledContainers = new WeakSet<Container>()

/**
 * Get or create the performance data map for a container
 */
function getPerfData(
  container: Container
): Map<string, { resolveCount: number; totalTimeMs: number }> {
  let data = perfDataMap.get(container)
  if (!data) {
    data = new Map()
    perfDataMap.set(container, data)
  }
  return data
}

/**
 * Enable performance tracking for a container
 *
 * When enabled, the container will record timing information for each resolve() call.
 * This adds minimal overhead (~0.01ms per resolution) but should still be disabled
 * in production for optimal performance.
 *
 * @param container - The container to enable tracking for
 *
 * @example
 * ```typescript
 * const container = new Container()
 * enablePerfTracking(container)
 *
 * // Now all resolutions will be tracked
 * container.resolve('myService')
 * ```
 */
export function enablePerfTracking(container: Container): void {
  if (enabledContainers.has(container)) {
    return // Already enabled
  }

  const perfData = getPerfData(container)

  // Install the tracking hook
  container._onResolve = (name: string, startTime: number, endTime: number) => {
    const elapsed = endTime - startTime
    const existing = perfData.get(name)

    if (existing) {
      existing.resolveCount++
      existing.totalTimeMs += elapsed
    } else {
      perfData.set(name, { resolveCount: 1, totalTimeMs: elapsed })
    }
  }

  enabledContainers.add(container)
}

/**
 * Disable performance tracking for a container
 *
 * Removes the tracking hook but preserves collected stats.
 * Call clearPerfStats() if you also want to clear the collected data.
 *
 * @param container - The container to disable tracking for
 *
 * @example
 * ```typescript
 * disablePerfTracking(container)
 * // Tracking is now disabled, but stats are preserved
 * const stats = getResolutionStats(container) // Still works
 * ```
 */
export function disablePerfTracking(container: Container): void {
  container._onResolve = undefined
  enabledContainers.delete(container)
}

/**
 * Check if performance tracking is enabled for a container
 *
 * @param container - The container to check
 * @returns true if tracking is enabled
 */
export function isPerfTrackingEnabled(container: Container): boolean {
  return enabledContainers.has(container)
}

/**
 * Get resolution statistics for all services in a container
 *
 * Returns an array of stats sorted by total resolution time (highest first).
 * This helps identify the slowest services that may need optimization.
 *
 * @param container - The container to get stats for
 * @returns Array of resolution stats, sorted by total time descending
 *
 * @example
 * ```typescript
 * const stats = getResolutionStats(container)
 *
 * // Find services that took more than 10ms total
 * const slow = stats.filter(s => s.totalTimeMs > 10)
 *
 * // Find services resolved more than 100 times
 * const hot = stats.filter(s => s.resolveCount > 100)
 * ```
 */
export function getResolutionStats(container: Container): ResolutionStats[] {
  const perfData = perfDataMap.get(container)
  if (!perfData) {
    return []
  }

  const stats: ResolutionStats[] = []

  for (const [serviceName, data] of perfData) {
    stats.push({
      serviceName,
      resolveCount: data.resolveCount,
      totalTimeMs: data.totalTimeMs,
      avgTimeMs: data.resolveCount > 0 ? data.totalTimeMs / data.resolveCount : 0,
    })
  }

  // Sort by total time, descending (slowest first)
  stats.sort((a, b) => b.totalTimeMs - a.totalTimeMs)

  return stats
}

/**
 * Get resolution statistics for a specific service
 *
 * @param container - The container to get stats for
 * @param serviceName - The name of the service
 * @returns Resolution stats for the service, or undefined if no data exists
 *
 * @example
 * ```typescript
 * const dbStats = getServiceStats(container, 'database')
 * if (dbStats && dbStats.avgTimeMs > 5) {
 *   console.warn('Database resolution is slow:', dbStats.avgTimeMs, 'ms')
 * }
 * ```
 */
export function getServiceStats(
  container: Container,
  serviceName: string
): ResolutionStats | undefined {
  const perfData = perfDataMap.get(container)
  if (!perfData) {
    return undefined
  }

  const data = perfData.get(serviceName)
  if (!data) {
    return undefined
  }

  return {
    serviceName,
    resolveCount: data.resolveCount,
    totalTimeMs: data.totalTimeMs,
    avgTimeMs: data.resolveCount > 0 ? data.totalTimeMs / data.resolveCount : 0,
  }
}

/**
 * Clear all performance statistics for a container
 *
 * Does not disable tracking - new resolutions will still be recorded.
 * Use disablePerfTracking() to stop collecting data.
 *
 * @param container - The container to clear stats for
 *
 * @example
 * ```typescript
 * // Clear stats between test runs
 * beforeEach(() => {
 *   clearPerfStats(container)
 * })
 * ```
 */
export function clearPerfStats(container: Container): void {
  const perfData = perfDataMap.get(container)
  if (perfData) {
    perfData.clear()
  }
}

/**
 * Log resolution statistics to the console
 *
 * Formats stats as a table for easy debugging.
 *
 * @param container - The container to log stats for
 * @param options - Optional configuration
 * @param options.minResolveCount - Only show services resolved at least this many times
 * @param options.minTotalTimeMs - Only show services with total time above this threshold
 *
 * @example
 * ```typescript
 * // Log all stats
 * logResolutionStats(container)
 *
 * // Log only frequently resolved services
 * logResolutionStats(container, { minResolveCount: 10 })
 *
 * // Log only slow services
 * logResolutionStats(container, { minTotalTimeMs: 5 })
 * ```
 */
export function logResolutionStats(
  container: Container,
  options: { minResolveCount?: number; minTotalTimeMs?: number } = {}
): void {
  const { minResolveCount = 0, minTotalTimeMs = 0 } = options

  let stats = getResolutionStats(container)

  // Apply filters
  if (minResolveCount > 0) {
    stats = stats.filter((s) => s.resolveCount >= minResolveCount)
  }
  if (minTotalTimeMs > 0) {
    stats = stats.filter((s) => s.totalTimeMs >= minTotalTimeMs)
  }

  if (stats.length === 0) {
    console.log('No resolution stats to display')
    return
  }

  console.log('\n--- Container Resolution Stats ---')
  console.log(
    '%-30s %10s %12s %12s'.replace(
      /%(-?\d+)s/g,
      (_, n) => '%' + n + 's'
    ),
    'Service',
    'Count',
    'Total (ms)',
    'Avg (ms)'
  )
  console.log('-'.repeat(66))

  for (const stat of stats) {
    console.log(
      '%-30s %10d %12.3f %12.3f',
      stat.serviceName.slice(0, 30),
      stat.resolveCount,
      stat.totalTimeMs,
      stat.avgTimeMs
    )
  }

  console.log('-'.repeat(66))

  const totalResolves = stats.reduce((sum, s) => sum + s.resolveCount, 0)
  const totalTime = stats.reduce((sum, s) => sum + s.totalTimeMs, 0)
  console.log('Total: %d resolutions in %.3f ms\n', totalResolves, totalTime)
}

/**
 * Create a performance report as a string
 *
 * Useful for logging to files or sending to monitoring systems.
 *
 * @param container - The container to create a report for
 * @returns Formatted performance report string
 *
 * @example
 * ```typescript
 * const report = createPerfReport(container)
 * fs.writeFileSync('perf-report.txt', report)
 * ```
 */
export function createPerfReport(container: Container): string {
  const stats = getResolutionStats(container)

  if (stats.length === 0) {
    return 'No resolution stats available'
  }

  const lines: string[] = [
    'Container Resolution Performance Report',
    '=' .repeat(40),
    '',
    `Generated: ${new Date().toISOString()}`,
    `Services tracked: ${stats.length}`,
    '',
    'Service Details:',
    '-'.repeat(40),
  ]

  for (const stat of stats) {
    lines.push(`  ${stat.serviceName}:`)
    lines.push(`    Resolve count: ${stat.resolveCount}`)
    lines.push(`    Total time: ${stat.totalTimeMs.toFixed(3)} ms`)
    lines.push(`    Average time: ${stat.avgTimeMs.toFixed(3)} ms`)
    lines.push('')
  }

  const totalResolves = stats.reduce((sum, s) => sum + s.resolveCount, 0)
  const totalTime = stats.reduce((sum, s) => sum + s.totalTimeMs, 0)

  lines.push('-'.repeat(40))
  lines.push('Summary:')
  lines.push(`  Total resolutions: ${totalResolves}`)
  lines.push(`  Total time: ${totalTime.toFixed(3)} ms`)
  lines.push(`  Avg time per resolution: ${(totalTime / totalResolves).toFixed(3)} ms`)

  return lines.join('\n')
}
