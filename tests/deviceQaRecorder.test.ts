import assert from 'node:assert/strict';
import test from 'node:test';
import { DeviceQaRecorder, MAX_DEVICE_QA_SAMPLES } from '../src/utils/deviceQaRecorder';

const base = {
  mode: 'PLAYING', runSeed: 42, distance: 0, fps: 60, quality: 'HIGH',
  activeSector: 'CYBER_GRID', frameTimeP95Ms: 17, frameTimeP99Ms: 19,
  frameOver50MsPercent: 0, gpuGeometries: 100, gpuTextures: 3,
};
test('player session records only active valid flight samples', () => {
  const recorder = new DeviceQaRecorder();
  assert.equal(recorder.record({ ...base, mode: 'PAUSED' }, 5), false);
  assert.equal(recorder.record({ ...base, fps: NaN }, 5), false);
  assert.equal(recorder.record(base, 10), true);
  assert.equal(recorder.record({ ...base, fps: 40 }, 15), true);
  const report = recorder.report();
  assert.equal(report.sampleCount, 2);
  assert.deepEqual(report.samples.map(x => x.elapsedSeconds), [0, 5]);
  assert.equal(report.summary.meanFps, 50);
});
test('30-minute collection and beyond cannot grow report without bounds', () => {
  const recorder = new DeviceQaRecorder();
  for (let i = 0; i < 1000; i++) recorder.record(base, i * 5);
  assert.equal(recorder.count, MAX_DEVICE_QA_SAMPLES);
  assert.equal(recorder.report().samples.length, MAX_DEVICE_QA_SAMPLES);
  assert.ok(recorder.report().samples[0].elapsedSeconds > 0);
});
test('empty QA report has explicit null summary instead of fabricated FPS', () => {
  const report = new DeviceQaRecorder().report();
  assert.equal(report.sampleCount, 0);
  assert.equal(report.summary.minFps, null);
  assert.equal(report.summary.meanP95FrameMs, null);
});
