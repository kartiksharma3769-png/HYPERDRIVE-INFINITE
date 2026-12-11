# Hyperdrive Infinite — Performance QA runbook

## Automated baseline
The development-branch `Extended WebGL game soak` GitHub Action runs a real 135-second Zen session in portrait headless Chromium with SwiftShader, followed by six **synthetic** Dynamic Warp boundary jumps covering five sector environments, all three graphics presets, and four gameplay restarts. Only elapsed Zen flight is a natural continuous progression; artificial distance jumps check scenery/physics transitions and GPU resource cleanup.

The JSON artifact `webgl-soak-report` contains elapsed samples, graphics presets, rendered sector IDs, GPU geometry and texture counters, FPS ranges, and restart diagnostics. FPS on SwiftShader is **not** an actual mobile performance measurement.

Use the workflow_dispatch button on the GitHub Actions workflow to rerun the job. To run locally with a running Vite development server, install Playwright/Chromium and execute `SOAK_SECONDS=135 node scripts/game-soak.mjs`.

## Manual device acceptance (not yet verified)
- Low-end, mid-tier and high-end Android phones: 30 minutes continuous Zen mode and 20 minutes standard endless gameplay each.
- Android portrait, landscape rotation handling, touchscreen steering/nitro/jump with two and three simultaneous fingers.
- Test LOW/HIGH/ULTRA quality, Dynamic Warp transitions, app background/foreground, restart and WebGL loss recovery.
- Record median, 1% low FPS, p95 frame time, memory, surface temperature, and battery drain; note device OS, GPU and chipset.
- Repeat on iOS hardware with Safari/WebKit; measure thermal and power behavior.
- Confirm no user-profile corruption or reward duplication after crash/restart, and no progressively growing GPU resource counts.
- Production release gate: required real-device results and signed AAB/IPA; a green emulator/browser CI run is insufficient.

## Browser graphics-context recovery
The mobile browser smoke workflow runs `scripts/webgl-recovery.mjs`: synthetic loss via `WEBGL_lose_context`, verifying the paused-state banner, restoration, resume and forward progress. The test requires Chromium's extension and fails rather than silently skipping if unsupported. Its artifact `webgl-recovery-qa` contains the outcome. Real GPU resets still require hardware validation.

## On-device frame pacing overlay
Open the running game on an Android/iPhone browser with `?debugFps=1`. During flight, the HUD displays FPS and the p95 **frame interval** in milliseconds; p99 is shown on wider screens. Values are from a fixed 180-frame sliding window and refresh twice per second, not after every render. This is frame pacing including browser scheduling, NOT GPU-only rendering time. Compare stable workloads on the same device and quality preset; collect thermal/memory readings separately.


## JavaScript memory instrumentation
With Chromium's `--enable-precise-memory-info`, the soak report records `performance.memory.usedJSHeapSize` when supported. A 96 MiB maximum-minus-minimum growth guard catches gross accumulation during the sampled steady-state window. This is **not** total process RAM or GPU VRAM. Browser GC and warmup affect the range; physical Android/iPhone memory profiling is still required.

## Manual 30-minute synthetic endurance option
In GitHub Actions open **Extended WebGL game soak** → **Run workflow**, select the `development` branch and choose **1800 seconds**. The default push CI remains 135 seconds; manual dispatch does not imply the longer run has been executed. The 30-minute option measures Chromium SwiftShader in a CI VM, NOT device battery, heat, actual GPU FPS or iOS graphics drivers.

## Gyroscope review
Motion permission is user-gesture gated on supported iOS devices. With tilt mode selected, missing sensor data is ignored. Relative tilt gets a 2.5-degree dead zone and sensitivity cap; gyro recalibrates on resuming a paused game. A synthetic browser event test checks positive steering and neutral recalibration; device-specific rotation, permissions and sensor availability still require manual QA.

## Export measured on-device frame-pacing report
Open a phone browser's game URL with `?debugFps=1`. Play at least 30 minutes, then **Settings → Device Performance QA → Export QA Report**. The local JSON includes bounded 5-second FPS, p95/p99 frame interval, sector, quality and Three.js graphics resource counter samples. No network upload or account data. A 480-sample cap bounds memory (40 minutes at 5-second cadence); old samples are dropped afterward. Capture phone model, OS, thermals, battery and system RAM separately because browser APIs don't reliably expose them.
