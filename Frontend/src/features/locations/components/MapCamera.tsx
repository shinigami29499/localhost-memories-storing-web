import { useLayoutEffect, useRef } from "react";
import { useMap, type MapRef } from "./TomTomMap";
import type { HomeLocation } from "../types";

const lastFocusedSelection = new WeakMap<MapRef, string>();

export function MapCamera({ selected, selectionId, focusRequest, homeLocation, homeRequest, ready }: {
  selected?: HomeLocation | null;
  selectionId?: string;
  focusRequest: number;
  homeLocation: HomeLocation | null;
  homeRequest: number;
  ready: boolean;
}) {
  const { current: map } = useMap();
  const previous = useRef({ homeRequest: 0, selectionId: map ? lastFocusedSelection.get(map) : undefined, focusRequest: 0 });
  const latitude = selected?.latitude;
  const longitude = selected?.longitude;

  useLayoutEffect(() => {
    if (!map || !ready) return;
    const before = previous.current;
    previous.current = { homeRequest, selectionId, focusRequest };
    if (homeRequest !== before.homeRequest && homeLocation) {
      map.jumpTo({ center: [homeLocation.longitude, homeLocation.latitude], zoom: Math.max(14, map.getZoom()) });
    } else if ((selectionId !== before.selectionId || focusRequest !== before.focusRequest)
      && longitude !== undefined && latitude !== undefined) {
      map.jumpTo({ center: [longitude, latitude], zoom: Math.max(16, map.getZoom()) });
      if (selectionId) lastFocusedSelection.set(map, selectionId);
    }
  }, [map, ready, homeRequest, homeLocation, selectionId, focusRequest, longitude, latitude]);
  return null;
}
