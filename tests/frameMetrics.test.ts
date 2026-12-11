import assert from 'node:assert/strict';
import test from 'node:test';
import { FRAME_METRICS_CAPACITY, FrameTimeWindow } from '../src/engine/frameMetrics';

test('fresh profiler reports empty bounded metrics', () => {
  const profiler = new FrameTimeWindow();
  assert.deepEqual(profiler.snapshot(), {
    samples: 0, medianMs: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, over50MsPercent: 0,
  });
});

test('percentiles reflect long frames without confusing FPS and frame time', () => {
  const profiler = new FrameTimeWindow();
  for (let i = 0; i < 95; i++) profiler.record(16);
  for (let i = 0; i < 5; i++) profiler.record(120);
  const s = profiler.snapshot();
  assert.equal(s.samples, 100);
  assert.equal(s.medianMs, 16);
  assert.equal(s.p95Ms, 16);
  assert.equal(s.p99Ms, 120);
  assert.equal(s.maxMs, 120);
  assert.equal(s.over50MsPercent, 5);
});

test('fixed ring stops history growth in multi-hour flights', () => {
  const profiler = new FrameTimeWindow();
  for (let i = 0; i < 10000; i++) profiler.record(i < 9820 ? 250 : 17);
  const s = profiler.snapshot();
  assert.equal(s.samples, FRAME_METRICS_CAPACITY);
  assert.equal(s.medianMs, 17);
  assert.equal(s.p99Ms, 17);
  assert.equal(s.over50MsPercent, 0);
});

test('background stalls and invalid samples never corrupt statistics', () => {
  const profiler = new FrameTimeWindow();
  for (const n of [NaN, Infinity, -Infinity, 0, -1, 2500]) profiler.record(n);
  profiler.record(17);
  assert.equal(profiler.snapshot().samples, 1);
  profiler.reset();
  assert.equal(profiler.snapshot().samples, 0);
});
