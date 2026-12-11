/** Frame start-to-start intervals, NOT GPU execution time.
 * Fixed-capacity ring prevents performance telemetry from growing with flight duration.
 */
export const FRAME_METRICS_CAPACITY = 180;

export interface FrameTimeSummary {
  samples: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  over50MsPercent: number;
}

export class FrameTimeWindow {
  private readonly values = new Float64Array(FRAME_METRICS_CAPACITY);
  private length = 0;
  private next = 0;

  reset(): void {
    this.length = 0;
    this.next = 0;
  }

  record(intervalMs: number): void {
    // Ignore invalid samples and tab/background suspension. Never mutate
    // game physics based on these metrics.
    if (!Number.isFinite(intervalMs) || intervalMs < 1 || intervalMs > 1000) return;
    this.values[this.next] = intervalMs;
    this.next = (this.next + 1) % FRAME_METRICS_CAPACITY;
    this.length = Math.min(FRAME_METRICS_CAPACITY, this.length + 1);
  }

  snapshot(): FrameTimeSummary {
    if (this.length === 0) {
      return { samples: 0, medianMs: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, over50MsPercent: 0 };
    }
    const sorted = Array.from(this.values.subarray(0, this.length)).sort((a, b) => a - b);
    const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
    const slow = sorted.filter((v) => v > 50).length;
    return {
      samples: sorted.length,
      medianMs: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      maxMs: sorted[sorted.length - 1],
      over50MsPercent: (100 * slow) / sorted.length,
    };
  }
}
