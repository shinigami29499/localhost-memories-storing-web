---
name: mobile-search-bar
description: Shared search field for mobile Album, Place, Users, and location autocomplete.
---

`apps/mobile/src/layout/MobileSearchBar.tsx` renders the shared search field with a localized accessible name and a search icon. It accepts controlled text, an optional input ref and action content, and an optional inline clear button that returns focus to the input. Submitting dismisses the keyboard. Album, Place, and Users disable placeholder motion to render the same plain text. When placeholder motion is allowed, it respects interface and reduced-motion settings and uses normal font variation for glyph measurement. Callers own filtering and actions.

Location autocomplete also reuses this field. Optional disabled, focus, and description-ID props let its owner manage availability, suggestions, and accessible status messages without changing other search bars.

An optional dismiss action uses the inline end button while the field is empty. When inline clearing is enabled and text is present, clearing takes precedence. `MobileHeaderSearch` uses dismissal to return to the compact search button.

The field and search icon use `--action-size` and `--ui-icon-size`. The placeholder is localized `Search...`, and each caller provides a search-specific accessible name.
