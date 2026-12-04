# Web and mobile hosting

Build the applications with `npm run build:web` and `npm run build:mobile` from `Frontend/`. Deploy each app's `dist` directory at the root of its own HTTPS origin. The builds use root-relative asset, manifest, and service-worker URLs; hosting both under paths on one origin is not supported. Set `VITE_API_URL` to the empty string when building for a same-origin reverse proxy, then route `/api` and `/hubs` to the backend. Otherwise set `VITE_API_URL` to the backend origin before building and configure backend CORS and WebSocket access for both app origins. If unset, the production client defaults to `http://localhost:8000`. Configure SPA navigation fallback to each app's `index.html`.

`npm run android:sync` builds the mobile app and syncs `apps/mobile/dist` into the Android project. Set `VITE_API_URL` to a backend origin reachable from the Android device before building; the production default points to the device itself.

Each origin has its own service-worker scope and cache. Serve the generated `/ui-assets.json` as JSON alongside the build. The browser uses it to cache the current UI build on first load. The service worker stores the shell and static assets, including lazy page chunks, for offline PWA startup. The Android app takes the same static files from its packaged assets. Authentication, API data, uploads, and protected media require a network connection. Do not configure a proxy or CDN to cache authenticated responses or protected media.

The worker fetches the shell and static assets without credentials. Do not mark these public files `Cache-Control: private` or `no-store` if offline startup is required. Active superadmins can skip the first-load browser preload in Settings for development. The preference applies after reload. Vite development builds use ordinary on-demand modules and route progress.

## Mobile bundle sizes

The mobile build keeps React, React DOM (including `react-dom/client`), and React Router in one vendor chunk so application changes do not invalidate the renderer's cache. Route modules remain dynamically imported, and the UI asset manifest still includes their dependencies for offline startup.

Measured with `npm run build:mobile`, adding the client renderer to the existing vendor split reduced the minified entry chunk from 543.55 kB to 332.09 kB; the React vendor chunk is 290.63 kB. This redistributes code for caching, not a 39% reduction in total startup downloads.

The lazily imported map chunk remains approximately 1,065.43 kB because MapLibre ships its renderer and inline worker as one prebuilt module. Rollup cannot split that module with `manualChunks`. Keep the default 500 kB warning limit rather than hiding this warning. The separate-worker CSP distribution was inspected but not adopted: its renderer alone is 972.87 kB and its worker adds 457.88 kB. The existing first-load PWA preparation still downloads and prepares map resources before entry.
