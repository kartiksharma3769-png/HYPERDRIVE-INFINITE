/** Optional local-only device frame pacing report.
 * No network, persistent storage or personally identifying data.
 * Samples while the game is active, every 5 seconds when ?debugFps=1 is set.
 */
export const MAX_DEVICE_QA_SAMPLES = 480;

export interface DeviceQaDiagnostics {
  mode: string;
  runSeed: number;
  distance: number;
  fps: number;
  quality: string;
  activeSector: string;
  frameTimeP95Ms: number;
  frameTimeP99Ms: number;
  frameOver50MsPercent: number;
  gpuGeometries: number;
  gpuTextures: number;
}

export interface DeviceQaSample {
  elapsedSeconds: number;
  runSeed: number;
  distance: number;
  fps: number;
  quality: string;
  activeSector: string;
  p95FrameMs: number;
  p99FrameMs: number;
  over50MsPercent: number;
  gpuGeometries: number;
  gpuTextures: number;
}

export class DeviceQaRecorder {
  private startSeconds: number | null = null;
  private samples: DeviceQaSample[] = [];

  get count(): number { return this.samples.length; }

  record(input: DeviceQaDiagnostics, elapsedSeconds: number): boolean {
    if (input.mode !== 'PLAYING' || !Number.isFinite(elapsedSeconds) ||
        !Number.isFinite(input.runSeed) || !Number.isFinite(input.distance) ||
        !Number.isFinite(input.fps) || !Number.isFinite(input.frameTimeP95Ms) ||
        !Number.isFinite(input.frameTimeP99Ms) ||
        !Number.isFinite(input.frameOver50MsPercent) ||
        !Number.isFinite(input.gpuGeometries) || !Number.isFinite(input.gpuTextures)) {
      return false;
    }
    if (this.startSeconds === null) this.startSeconds = elapsedSeconds;
    const sample: DeviceQaSample = {
      elapsedSeconds: Math.max(0, Math.round((elapsedSeconds - this.startSeconds) * 10) / 10),
      runSeed: input.runSeed,
      distance: input.distance,
      fps: input.fps,
      quality: input.quality,
      activeSector: input.activeSector,
      p95FrameMs: input.frameTimeP95Ms,
      p99FrameMs: input.frameTimeP99Ms,
      over50MsPercent: input.frameOver50MsPercent,
      gpuGeometries: input.gpuGeometries,
      gpuTextures: input.gpuTextures,
    };
    this.samples.push(sample);
    if (this.samples.length > MAX_DEVICE_QA_SAMPLES) this.samples.shift();
    return true;
  }

  report() {
    const data = this.samples.map(s => ({ ...s }));
    const ordered = data.map(s => s.fps).sort((a, b) => a - b);
    const mean = (values: number[]) => values.length
      ? Math.round(values.reduce((a, b) => a + b, 0) / values.length * 100) / 100
      : null;
    return {
      format: 'HYPERDRIVE-LOCAL-DEVICE-QA', schemaVersion: 1,
      intervalSeconds: 5, sampleCount: data.length,
      note: 'Browser frame intervals and renderer counters; not battery, thermals or OS RAM.',
      summary: {
        meanFps: mean(data.map(s => s.fps)),
        minFps: ordered[0] ?? null,
        maxFps: ordered.at(-1) ?? null,
        meanP95FrameMs: mean(data.map(s => s.p95FrameMs)),
        maxGpuGeometries: data.length ? Math.max(...data.map(s => s.gpuGeometries)) : null,
        maxGpuTextures: data.length ? Math.max(...data.map(s => s.gpuTextures)) : null,
      },
      samples: data,
    };
  }
}
