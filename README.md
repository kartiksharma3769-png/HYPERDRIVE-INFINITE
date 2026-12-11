# Hyperdrive Infinite

A portrait-first 3D sci-fi flight and obstacle game built with React, TypeScript, Vite, Three.js and Capacitor build tooling.

**Branch policy:** develop on `development`; do not merge to `main` without device QA and owner approval.

## Local game
```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run dev
```
Visit http://localhost:3000. `bun run build` compiles the production web game. `?debugFps=1` enables an on-device performance HUD and local JSON QA report export. `?debugSoak=1` adds development-only browser QA controls; `?debugSeed=12345` is a development-only deterministic obstacle-spawn seed.

## Web / native builds
- GitHub Actions creates a downloadable **Android debug APK**, an **unsigned iOS simulator app**, headless browser screenshots and a 135-second WebGL soak report.
- `Production PWA offline smoke` validates offline page loading after the first online cache-warming visit.
- Native builds are generated from Capacitor during CI; they are **not signed store releases**. The PWA icon is placeholder art.
- Run `Extended WebGL game soak` manually with 1800 seconds for a synthetic 30-minute browser session; this does **not** test physical-device thermals or FPS.

## Server foundation
`server/` provides a separately deployed, OIDC/JWKS-authenticated PostgreSQL **cloud preference-save API only**. Unit and real PostgreSQL integration tests are in `.github/workflows/backend-quality.yml`. The app does not have a configured OIDC provider or automatically sync preferences, wallet balances or scores. Public leaderboard/anti-cheat requires a server-authoritative gameplay replay system.

## Key documentation
- [Development roadmap](DEVELOPMENT_ROADMAP.md)
- [Production release gate](docs/PRODUCTION_RELEASE_GATE.md)
- [Performance and physical-device QA](docs/QA_PERFORMANCE_RUNBOOK.md)
- [Visual review](docs/QA_VISUAL_REVIEW.md)
- [Online architecture](docs/ONLINE_BACKEND_ARCHITECTURE.md)
- [Asset provenance](docs/ASSET_LICENSES.md)

**Do not describe the game as fully production-ready until all external and real-device release gates have passed.**
