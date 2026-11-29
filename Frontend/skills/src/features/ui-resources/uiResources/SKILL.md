---
name: ui-resources
description: Cache public UI files and report component loading before page data requests.
---

`uiAssetsPlugin.ts` writes `/ui-assets.json` for the web and mobile builds. It lists public Vite assets and static dependencies for lazy route modules. `UiBootstrap.tsx` prepares the build in Cache Storage and warms registered route and dialog modules before starting the router. Development warms the modules within the current document. Capacitor uses packaged files. The first preparation screen lists package states and offers Open app when all items are ready. Opening starts the Home route for a signed-in session and delivers its welcome toast. Signed-out visitors open Sign in. The prepared initial route skips the second overlay.

Active superadmins can skip first-load preloading in ordinary browser tabs. The preference applies after reload. Standalone PWA launches and native builds ignore it. The cache accepts public build files only. API responses, hubs, protected media, and authenticated requests stay outside it.

`uiRoute.tsx` prepares route files using the React Router navigation request signal. The current page stays visible and interactive until the next route is ready, including during history navigation. The destination mounts and starts its queries as soon as the loader resolves. Same-path filter and dialog changes keep the resolved route. Switching routes aborts outstanding asset fetches and prevents the abandoned page from mounting. An import already started by the browser can finish and be reused.

Startup fallbacks report combined pending work to a persistent boundary. The startup overlay counts completed assets and the resolved route module. It is dismissed when in-app navigation begins. Inline data placeholders use a 200 ms delay and disappear as soon as their content is ready. Unmounting cancels pending feedback timers.
