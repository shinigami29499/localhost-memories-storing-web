---
name: loading-image
description: Per-image loading feedback for page images.
---

`src/components/ui/LoadingImage.tsx` preserves native image props and load/error callbacks. Each source starts with a placeholder, changes to the image on load, and clears the placeholder on failure so callers retain their own error handling. Changing the source resets the state.

The image keeps its caller's sizing and layout. The shared `src/styles/loading-holder.css` fill runs while the image is pending, then the existing loaded-image fade runs where enabled. Both respect Interface motion and system reduced motion. Mobile album contributor and summary avatars use the fill while pending and show the loaded image without an independent fade.
