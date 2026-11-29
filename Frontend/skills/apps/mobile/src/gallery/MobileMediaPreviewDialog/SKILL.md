---
name: mobile-media-preview-dialog
description: Mobile photo and video viewer for gallery and immersive album detail.
---

`gallery/MobileMediaPreviewDialog.tsx` receives the media list, starting ID, optional inline playback position and initial viewer audio settings, paging callbacks, and close callback. The shared viewer hook owns the selected slide and paging. Mobile album detail uses immersive mode with a full-width slide, media zoom, and a custom fullscreen video player. The active slide hosts the video surface. The dialog holds the dock in place across consecutive videos. It passes the inline playback position for the opening video and starts subsequent videos from zero. The album carousel opens the viewer with sound on. The dialog keeps mute and volume changes for the lifetime of the open viewer, including across slide changes.

`gallery/useMobileMediaZoom.ts` handles pinch, pan, and double-tap or double-click zoom on both media types. It applies the transform to slide media and clamps panning to the fitted media dimensions. The dialog resets zoom on slide changes and keeps the dock and close button fixed. Viewers can swipe between slides at fitted size. Single video taps toggle the dock after the double-tap window.
