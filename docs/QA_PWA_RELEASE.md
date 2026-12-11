# Web install and offline shell — release gate

A standalone portrait manifest, original vector placeholder app icon, and production-only service worker were added. The worker precaches the shell and caches same-origin Vite JS/CSS assets as fetched. It **does not cache authenticated API data or gameplay saves**, and native Capacitor builds skip SW registration. First launch requires a working network; offline mode requires a completed prior load. Browser caching is not equivalent to cloud saves.

Before a public release: replace the placeholder SVG with reviewed raster 192/512px and maskable icons, verify Android Chrome installation, Safari Add to Home Screen, offline restart after cache warmup, update/rollback behavior, and native app bundle icons/splash screens. Update `CACHE` when changing app-shell caching behavior. Do not ship the current icon as final artist-approved store artwork.

CI now checks the production manifest/icon/JS/CSS references, and the dedicated **Production PWA offline smoke** workflow loads the built app in Chromium, warms the service worker cache, cuts networking and checks that the game and Play Now control still render. Offline automated Chromium success does not certify physical Android/iOS install behavior.
