import type { MapMouseEvent } from "maplibre-gl";
import type { PickedLocation } from "../../media/types";

const PLACE_HIT_PX = 4;

export function findPlaceAt(event: MapMouseEvent): PickedLocation | null {
  const { target: map, point: { x, y } } = event;
  const layers = ["POI - Micro", "POI"].filter((layer) => map.getLayer(layer));
  if (!layers.length) return null;
  const features = map.queryRenderedFeatures(
    [[x - PLACE_HIT_PX, y - PLACE_HIT_PX], [x + PLACE_HIT_PX, y + PLACE_HIT_PX]],
    { layers },
  );
  for (const { geometry, properties } of features) {
    if (geometry.type !== "Point") continue;
    const [longitude, latitude] = geometry.coordinates;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const name: unknown = properties.name;
    return { latitude, longitude, placeName: typeof name === "string" ? name.trim() || undefined : undefined };
  }
  return null;
}
