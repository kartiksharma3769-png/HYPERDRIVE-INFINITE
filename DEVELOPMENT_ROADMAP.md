# Hyperdrive Infinite — Development roadmap

**Working branch:** `development` (do not merge to `main` until reviewed and device-tested).

This document tracks implementation honestly. Passing a TypeScript check or a Vite production build does not prove mobile gameplay quality or security.

## Delivered code changes

- **Server-owned wallet grant groundwork:** PostgreSQL ledger has unique account/operation keys; starter and daily rewards grant fixed amounts once, including concurrent claim tests. Not wired to client local economy and not deployed.

- **Cloud client groundwork:** Typed HTTPS/bearer preference sync adapter with idempotency, conflict handling and wallet/score redaction. No configured OIDC provider or automatic game login/sync.

- **Modal navigation safety:** Opening Settings from Pause now hides the underlying pause dialog and restores it when Settings closes; browser regression ensures one active dialog at a time.

- **Release safety automation:** Production build checks manifest/icon integrity and PWA offline reload in headless Chromium after service-worker cache warmup. Native signing, store approval and physical-device release verification remain external.

- **Run payout idempotency:** On early lobby exit, run credits are consumed before applying the wallet update; duplicate taps cannot re-grant the same credits. Game-over settlement now rejects repeated collision-completion callbacks.

- **Installable mobile web foundation:** Portrait web manifest, placeholder original vector icon and production-scoped offline app-shell service worker (API/data never cached). Store-ready raster artwork and actual device installation checks remain pending.

- **Sector-aware original audio:** Five synthesized sector-specific pitch signatures, warp arrival SFX and in-game transition feedback on resolved biome change. No unlicensed music assets.

- **Accessible portrait UI:** Pause/Settings/GameOver dialogs now have semantic names, initial keyboard focus and screen-reader state for selectable controls; reduced-motion styles and a browser keyboard smoke test added.

- **Backend database integration:** PostgreSQL 16 CI service now verifies real revision-aware preference writes and retry replay responses, not just an in-memory test mock.

- **Visual environment depth (instanced):** Five biome-specific volumetric-feeling 3D backdrops now use two batched InstancedMesh layers each, bounded quality-specific instance counts, and explicit GPU disposal between sectors. Physics lanes remain clear; visual approval on phones outstanding.

- **Contract persistence bug fix:** Partial mission progress now saves to localStorage on every advancement; pure immutable transaction tests prevent invalid or repeated completion rewards.

- **Offline backups:** Versioned profile JSON export/import from settings, size validation, allowlisted IDs, bounded numeric values and confirmation before overwrite. Not cloud sync.
- **Save corruption guard:** Existing localStorage saves use the same numeric/ID/contract validation as imported backups; legacy grant marker handled safely.
- **Economy:** One-time ₡2,500 starter grant with saved claim state; daily grant idempotency; mystery pods with disclosed 100% combined odds and non-guaranteed payout.
- **Memory cleanup:** GPU scene-disposal pass now covers static hangar/rail/grid/star/line assets on engine unmount, with one-time shared-resource disposal and idempotent engine cleanup.
- **Frame-rate-independent collision (regression-covered):** Swept x/z proximity and ship jump-height overlap are resolved as an intersecting time interval; includes 30/60/120 FPS, moving hazards, ascending/descending jumps and narrow depth-crossing tests. Physical-device QA remains outstanding.
- **Game engine:** Batched mission-distance updates, reduced obstacle tunneling risk, reused particle materials, per-ship nitro capacity with correct HUD scaling.
- **Reproducible QA:** Gameplay hazards/pickups now use a per-run seeded PRNG, independent from cosmetic effects; development-only `?debugSeed=12345` recreates spawn sequences. Does not make runs server-authoritative.
- **Difficulty pacing:** Speed-adjusted obstacle spacing preserves a minimum 0.5-second gap at fast/nitro velocities, while still using biome multipliers and recovery rows. Needs device playtests for actual readability.
- **Hazard signaling:** Double-lane formations now announce the surviving escape lane and play an original two-tone warning sound before impact.
- **Gameplay:** Eight progressive difficulty tiers, mine and drone hazards, threat-level telemetry and HUD. Planned corridor-safe single/twin/mixed obstacle formations with a recovery row after double blockades; moving crushers constrained to preserve the advertised clear lane.
- **Sector mechanics (first pass):** Foundry changes hazard density; Glacier changes handling/nitro recovery; Corona modifies speed and nitro heat; Void increases speed/density. Dynamic Warp inherits the resolved active biome. Requires device balancing.
- **Sector motion (procedural):** Four specialized ambient motion styles (forge pulsation, glacier drift, solar spin and void rotation) with time-stable bounded poses and zero per-frame 3D asset allocations. Actual device/artist acceptance remains open.
- **Visual QA:** Chromium smoke exports five actual WebGL ship screenshots and compares WebGL resource counts across ship switches; artist and device acceptance still pending.
- **Ship visual identity (procedural detail pass):** All five ships now receive distinct low-polygon extruded armor/wing panels, livery-lit navigation strips and dorsal identity markers, with geometry budgets and replacement tests. Reviewed production GLB models and artist QA still open.
- **Environment (first art pass):** Distinct 3D scenery for cyber, foundry, glacier, corona, and void zones, with disposal on sector changes. Still procedural geometry rather than professional assets.
- **Audio mixing:** Persistent separate music and SFX/engine volumes, adjustable in Settings, with smooth mute ramps.
- **Audio (first audio pass):** Original synthesized lobby/flight soundtrack and mode-aware playback with cleanup. Final cinematic music mix not yet provided.
- **Training:** Interactive onboarding for steering, jumping, boosting and tactical ability, with saved completion and skip.
- **Low-end optimization:** Quality-specific visible prop/star budgets; on hardware WebGL, persistent sub-28 FPS triggers stepwise HIGH/ULTRA downgrades with warmup/cooldown and explicit user quality override respected. This is not a real-device FPS claim.
- **Performance diagnostics:** Optional measured frame-rate overlay (`?debugFps=1`); bounded 180-frame ring with median/p95/p99 frame interval and >50ms spike rate in development soak reports. These are frame scheduling intervals, not GPU timings.
- **Inactive-input safety:** Keyboard, gyro and touch callbacks are rejected outside active flight, with finite/clamped analog steering; regression tests added.
- **Immediate touch response:** Joystick and slide start steering on pointer down; joystick swipe-up jump uses an edge-triggered latch rather than continuous repetition.
- **Browser pointer QA:** Portrait Chromium now exercises joystick steering, nitro hold/release, window blur pause and resume input resets; physical multi-finger testing still required.
- **Gyro stabilization:** Missing sensors ignored; 2.5° dead-zone, bounded sensitivity and automatic gyro recenter after pause/resume. Synthetic browser orientation regressions added; hardware permission and sensor testing remains open.
- **Real browser QA export:** `?debugFps=1` now captures bounded local 5-second FPS/p95/p99/GPU samples; Settings exports JSON. Physical device performance data still requires someone to play on hardware.
- **30-minute soak option:** Manual workflow_dispatch accepts 1,800 seconds for natural browser flight, with existing GPU, JS heap, frame-pacing, warp and restart reports. Not equivalent to a physical device.
- **Mobile input correctness:** Pointer ownership for steering controls and captured nitro pointer; input reset on pause/restart/background tab/renderer context loss. Requires real touchscreen verification.
- **Mobile layout:** Compact joystick and action-button sizing for narrow portrait viewports.
- **QA baseline:** GitHub Actions for TypeScript checking, regression tests and Vite production build; Chromium smoke now includes synthetic WebGL context-loss/restore, paused-state UI and resumed gameplay validation.
- **Extended QA:** Headless Chromium 135-second natural Zen-flight soak, repeated restarts, read-only WebGL/FPS telemetry, and six synthetic 1,000m Dynamic Warp boundaries exercised across LOW/HIGH/ULTRA presets. Report distinguishes real elapsed gameplay from synthetic distance jumps. Automated tests cannot substitute real-device thermal/GPU profiling.
- **Native packaging (in progress):** Capacitor config, successful Android debug APK workflow, and successful unsigned iOS simulator app build on macOS CI. Neither is a signed production store release or proof of physical-device compatibility.

## Open work — retain as project scope

### P0 — Gameplay correctness and production safety
- Validate the regression-tested swept collision solver on physical Android/iPhone devices and profile edge cases with real joystick/jump inputs.
- Validate all keyboard, joystick, slide and gyro actions on actual devices.
- Run 30-minute real-device sessions across low/mid/high-end Android/iOS hardware, measure thermal throttling, battery drain, GPU memory and FPS degradation; browser-soak scenarios are not device benchmarks.
- Harden all local economy transactions against conflicting updates and test save migrations.
- Expand browser-based smoke and WebGL recovery tests to real Android WebView, mobile Safari, browser background/foreground and repeated GPU-reset sequences.

### P1 — Game feel and variety
- Tune difficulty pacing using actual playtest results, not only static formulas.
- Extend scripted obstacle sequences, branching rewards, and audiovisual feedback beyond the current corridor-safe single/twin/mixed formation planner; playtest the reaction-time window at maximum ship speed.
- Balance and extend first-pass sector mechanics (weather, hazards, power-up behavior) through actual device playtests.
- Improve camera stability, impact feedback, motion, ship handling and tutorial clarity.

### P1 — Visual identity
- Replace placeholder/procedural ship geometry with reviewed, performance-optimized 3D assets.
- Complete 5-ship model animation and livery quality pass.
- Design sector-specific scenery, backgrounds, lighting, transitions and environmental effects.
- Refine lobby, garage, supply, missions and pause/game-over UI for portrait devices.
- Optimize visual quality against GPU benchmarks before enabling expensive effects.

### P1 — Audio
- Review synthesized soundtrack by listening on mobile and headphones.
- Produce original licensed/owned cinematic soundtrack assets and implement per-scene mixing.
- Balance engine, obstacle, boost, pickups and menu sounds against the music.

### P1 — Native apps
- Make the Android debug workflow consistently produce a downloadable APK.
- Add and device-test an Android native project, app icon, launch screen and orientation policy.
- Build the iOS target on macOS, test permissions, and handle App Store requirements.
- Signing credentials, production AAB/IPA and store enrollment are external dependencies.

### P0 — Online and cloud infrastructure (not implemented)
- **New backend foundation:** `server/` implements testable OIDC-protected, Postgres-backed versioned **preferences** API with If-Match revisions, idempotency, export/delete operations and strict rejection of client-supplied wallet/score. CI tests added. No deployed tenant/service, no full game progress sync or verified leaderboard yet.
- [Online leaderboard/cloud-save architecture contract](docs/ONLINE_BACKEND_ARCHITECTURE.md) defines trust, sync and deployment acceptance gates; not a deployed service.
- Choose and configure a hosted backend, database, domain and authentication provider.
- Implement secure identity, account deletion/export, server-authoritative score submission.
- Add anti-cheat telemetry/proofs, rate limiting, moderation and leaderboard privacy controls.
- Add versioned cloud-save endpoints with conflict resolution and offline merge strategy.
- These cannot be considered production ready until deployed and tested with credentials/hosting.

### P0 — Release QA
- Automated end-to-end tests, accessibility checks and real browser/device testing.
- FPS and memory profiling across low/mid/high tier Android and iOS hardware.
- Crash/analytics monitoring, rollback procedures and network-loss testing.
- Store policy, privacy, age-rating, licensing, security and release checklist.

## Acceptance gates
1. Each change lands as a reviewable commit on `development`.
2. GitHub Actions TypeScript, tests and production build must pass.
3. Changes affecting controls/gameplay require manual device or automated browser verification.
4. Native builds need actual APK/IPA artifacts; a config file alone is not completion.
5. Cloud saves and online leaderboard need a deployed, authenticated backend; localStorage alone does not count.
6. `main` remains unchanged until approval.
