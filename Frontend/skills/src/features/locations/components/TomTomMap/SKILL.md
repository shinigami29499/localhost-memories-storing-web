---
name: tomtom-map
description: Shared TomTom renderer lifecycle, theme, markers, and GPS state.
---

Places and Travel use one MapLibre renderer per signed-in app session. Loading the map module preconnects to TomTom. The first map entry opens the TomTom Orbis street style. The initial camera can center on Home or fit the first marker set once. Camera movement or leaving the screen ends automatic positioning. Later entries move the same container to the active map panel, preserve camera and tiles, and resize it to its host. The map follows the app theme. A failed first load clears the renderer for retry.

Route-specific pins, bounds callbacks, controls, and observers are attached only for the visible screen. Projected marker clusters recalculate when camera movement ends or the viewport changes. Explicit geolocation uses one browser position request and stores the last fix in memory. The renderer and GPS fix are discarded on account change or page exit. TomTom requests use the browser key from VITE_TOMTOM_API_KEY. No app auth headers go to TomTom.

The map keeps MapLibre's attribution and accessible toggle name. It removes the toggle's native hover tooltip when the renderer is created.

The default camera opens over Hanoi at zoom 6. MapLibre constrains every camera move to the configured Vietnam bounds and applies a minimum zoom of 5. The canvas requests WebGL anti-aliasing at the device pixel ratio. Orbis tile requests use the Vietnam geopolitical view, and the street style uses native place labels.
