---
name: tomtom-map
description: Shared TomTom renderer lifecycle, theme, markers, and GPS state.
---

Places, Travel, and album maps use one MapLibre renderer per signed-in app session. Loading the map module preconnects to TomTom. MapLibre renders the full hosted TomTom Orbis `basic_street` style matching the app theme, including the provider's vector sources, sprites, glyphs, and labels. It does not use TomTom's rendering SDK. The initial camera can center on Home or fit the first marker set once. Camera movement or leaving the screen ends automatic positioning. Later entries move the same container to the active map panel, preserve camera and tiles, and resize it to its host. A failed first load clears the renderer for retry.

Route-specific pins, bounds callbacks, controls, and observers are attached only for the visible screen. Projected marker clusters recalculate when camera movement ends or the viewport changes. Explicit geolocation uses one browser position request and stores the last fix in memory. The renderer and GPS fix are discarded on account change or page exit. TomTom requests use the browser key from VITE_TOMTOM_API_KEY. No app auth headers go to TomTom.

3D hosts enable the official building extrusion layer and its filter gate without changing the provider's building rules, colors, or layer order. A flat host hides the extrusion layer, fixes pitch and bearing at zero, and leaves pan and zoom available where interactive. Style reloads preserve the host mode.

The map keeps MapLibre's attribution and accessible toggle name. It removes the toggle's native hover tooltip when the renderer is created.

The current host sets the shared renderer's camera gesture handlers. Interactive hosts enable them by default; the album preview opts out without hiding attribution or blocking programmatic camera updates.
The embedded album preview requests street labels only. The shared renderer hides the other Orbis symbol layers after each style load and restores their prior visibility for full-label hosts without reloading tiles.
MapLibre displays Orbis source attribution.

The default camera opens over Hanoi at zoom 6. MapLibre constrains every camera move to the configured Vietnam bounds and applies a minimum zoom of 5. The canvas requests WebGL anti-aliasing at the device pixel ratio. Orbis tile requests use the Vietnam geopolitical view.
