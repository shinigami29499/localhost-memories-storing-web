---
name: tomtom-location-search
description: TomTom Search API requests and response mapping.
---

searchLocations sends trimmed input of at least three characters to TomTom Fuzzy Search with typeahead and a five-result limit. All requests are limited to Vietnam and request Vietnamese labels. The service forwards cancellation, sets a ten-second deadline, and omits app credentials. The browser key identifies requests. Results expose provider ID, latitude, longitude, a label built from the POI name and address, and optional POI classification codes for result icons. Missing or unusable classification metadata does not block result selection. Invalid responses and failed requests surface through the existing retry UI.
