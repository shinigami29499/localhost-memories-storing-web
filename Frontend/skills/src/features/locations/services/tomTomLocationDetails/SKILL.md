---
name: tomtom-location-details
description: TomTom reverse geocoding.
---

`tomTomLocationDetails.ts` uses the browser `VITE_TOMTOM_API_KEY` for reverse geocoding. Requests omit app credentials, support cancellation, and time out after ten seconds. Reverse geocoding requests Vietnamese labels and returns a deduplicated address with an optional house number, or null. The response also provides a city-or-region and country label from structured fields, preferring municipality over district. This label never uses freeform street text. Invalid coordinates, malformed responses, HTTP failures, and network errors reject.

The key is public in browser requests. Restrict its allowed origins and enabled TomTom APIs in the provider console. The service does not store locations persistently.
