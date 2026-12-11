# Ship and sector visual acceptance — Phase 2 (in progress)

The GitHub Actions **Mobile browser gameplay smoke** workflow now captures original WebGL ship screenshots:
`ship-valkyrie.png`, `ship-phantom.png`, `ship-titan.png`, `ship-seraphim.png` and `ship-omega.png`.

These are screenshots of real in-game Three.js renderings in 390×844 synthetic Chromium. They are **not** image-generation concepts or final art approvals. Open the GitHub Actions run's `browser-smoke-screenshot` artifact to compare silhouette readability, wing detailing, livery lighting and relative visual complexity. `ship-gallery-report.json` contains renderer resource counts.

## Manual visual quality gate
1. Inspect all five silhouettes on a portrait low/mid-tier Android browser, at LOW and HIGH graphics presets.
2. Verify wing navline visibility, nose orientation, cockpit framing, glow, livery, ship turntable animation and hangar transitions.
3. Inspect all five sector environments in both daylight-bright and dark-display environments, and confirm no motion sickness from idle bob or spin.
4. Profile shader/rendering cost of new geometry on actual mobile GPUs before adding textures, post-processing or particle storms.
5. Obtain artist-reviewed optimized meshes and proper animation rigs for the final 3D model replacement; procedural detail alone is not a premium production asset.
