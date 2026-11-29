---
name: loading-image
description: Per-image loading feedback for page images.
---

`src/components/ui/LoadingImage.tsx` preserves native image props and load/error callbacks. Each source starts with a placeholder, changes to the image on load, and clears the placeholder on failure so callers retain their own error handling. Changing the source resets the state.

The image keeps its caller's sizing and layout. The placeholder pulses and the loaded image fades in only when Interface motion is enabled and system reduced motion is off. Gallery tiles also show a placeholder while their lazy request is deferred.
