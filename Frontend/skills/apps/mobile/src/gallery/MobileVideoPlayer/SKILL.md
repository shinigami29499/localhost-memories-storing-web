---
name: mobile-video-player
description: Themed video playback and fullscreen controls in the mobile media viewer.
---

`gallery/MobileVideoPlayer.tsx` receives the authorized media URL, poster, accessible filename, and error callback from `MobileMediaPreviewDialog`. It uses the shared playback hook for playback and metadata. A themed dock uses project icon buttons and a labeled progress slider for seeking. In the immersive album viewer and browser fullscreen, the dock overlays the centered video with safe-area spacing. Showing and hiding it preserves the video bounds.

The fullscreen dock opens visible. Fullscreen video control backgrounds are translucent, with opaque icons and text. A single tap on the video surface toggles the dock and restarts the idle timer. The immersive viewer distinguishes a single tap from double-tap zoom. During playback the dock fades after three seconds of inactivity. Paused playback has no dock idle timer. Active drags and keyboard focus keep the dock available. The viewer's close button stays available.

The immersive player starts the opening video at its inline preview position and plays it automatically. The video surface mounts in the active carousel slide. The same dock stays anchored to the dialog across adjacent videos. A new source starts from zero and plays automatically. The seek indicator and thumb transition to zero, and the visible time digits animate. These transitions respect motion preferences.

The vertical volume slider starts hidden when the immersive viewer opens or the player enters browser fullscreen. The sound button opens the slider above itself, mutes while the slider is open, and restores sound and opens the slider when muted. The slider fades and slides up when shown and reverses on hide, respecting motion settings. An outside tap or three seconds without slider activity hides the slider, including while playback is paused. Dragging or keyboard focus on the slider pauses the idle timer. In album full view, the dialog owns mute and volume and receives changes from the player. The gallery player uses local sound settings when no dialog audio is supplied. At fitted size, immersive swipes can start on the video surface. The seek, volume, and playback controls stay separate from zoom and carousel gestures.
