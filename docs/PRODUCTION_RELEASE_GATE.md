# HYPERDRIVE INFINITE — Release gate (development branch)

**Status: NOT PRODUCTION READY.** Code in a source repository and green CI are not evidence of native-device or public multiplayer readiness.

## Phase sign-off
| Phase | Delivered | Pending / external gate |
|---|---|---|
| 1. Gameplay correctness | Swept collisions, touch/gyro input regression tests, contract persistence, duplicate-run payout guard, long WebGL soak options | 30-minute low/mid/high-end Android/iOS playtests; frame pacing, thermal/battery and repeated WebGL recovery |
| 2. 3D art and gameplay | Five procedural spaceship silhouettes, sector-specific InstancedMesh scenery, animated biome motions, visual screenshot workflow | Artist-reviewed GLB assets, real device silhouette review, effects balancing, accessibility feedback |
| 3. Interface and audio | Mobile menus, keyboard-accessible dialogs, reduced-motion CSS, original synthesized music, volume controls, sector arrival sound | UI usability sessions, mobile audio loudness listening, licensed/owned final cinematic soundtrack, recorded QA |
| 4. Online infrastructure | Separately testable OIDC + PostgreSQL preference-save API, conflict/replay integration tests, strict no-wallet write policy, typed frontend adapter | Configure OIDC provider and staging DB, login flow, user account deletion/export, server-authoritative wallet and replay-verified leaderboard, load tests and deployment |
| 5. Native/mobile web | Android debug APK CI, iOS unsigned simulator CI, portrait PWA manifest and offline cache test | Physical Android/iOS QA, device app icons and splash, signed AAB/IPA, store enrollment, store privacy/age-rating/licensing review |

## Manual sign-off prerequisites
1. Attach screenshots/recordings for every ship in garage and all five sectors at LOW/HIGH/ULTRA, from physical phones, with device model/OS/GPU.
2. Run 30 minutes of continuous gameplay with `?debugFps=1`, export the local QA JSON and compare FPS p95/p99 over time; separately record battery drain and thermal behavior.
3. Verify offline/restart/suspension, gyro permission denial, joystick two-finger input, low-memory handling and corrupted save import. Validate local earned-credit economy cannot duplicate grants on double taps.
4. Configure production OIDC provider + PostgreSQL, verify multi-account isolation, secrets management, backup restore, 401/403/412 errors, HTTPS and rate limiting. **Do not expose public rankings or server wallet until deterministic replay verification and authoritative transactions are complete.**
5. Sign Android app with owner-controlled upload key, generate reproducible release AAB; sign iOS device app with valid team ID/certificates. Store certificates in GitHub encrypted secrets or a managed signing system, never in repo.
6. Publish accurate privacy policy, support/contact page, data deletion instructions, third-party asset licenses and age rating. Perform app-store legal compliance review.
7. Review all required GitHub Actions runs on `development` and merge to `main` **only with explicit approval**.

## Security limitations
- Local-only currency, unlocks and leaderboard scores can be edited by end users. They cannot be reused as trusted public data.
- Backend cloud API stores only non-economic preferences and is not wired into interactive account login. No production endpoint is configured.
- Generated procedural meshes and original synthesizer music are source-owned code; final artistic review and any imported third-party asset licensing are still required.
- Debug APK and unsigned simulator ZIP are **not** store-signable release artifacts.
- An icon SVG and web manifest are **placeholder product assets**, not final store graphics.
