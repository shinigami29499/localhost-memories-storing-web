---
name: entrance-placeholder
description: Decorative placeholder behind staggered row entrances.
---

`src/components/ui/EntrancePlaceholder.tsx` renders one decorative users-style skeleton behind a row during its entrance delay and fade. Callers exclude the first visible item, using the global visible index across grouped lists. It disappears when the fade completes and is hidden from assistive technology. Disabled interface motion and reduced motion skip the placeholder and entrance animation. Data and image loading placeholders remain independent.
