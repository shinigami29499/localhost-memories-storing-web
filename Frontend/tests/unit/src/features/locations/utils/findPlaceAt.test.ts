import { describe, expect, it, vi } from "vitest";
import type { MapMouseEvent } from "maplibre-gl";
import { findPlaceAt } from "../../../../../../src/features/locations/utils/findPlaceAt";

function clickEvent(features: unknown[], options: { hasPoiLayer?: boolean } = {}) {
  const queryRenderedFeatures = vi.fn(() => features);
  const event = {
    point: { x: 100, y: 50 },
    target: { queryRenderedFeatures, getLayer: vi.fn(() => (options.hasPoiLayer ?? true) ? {} : undefined) },
  } as unknown as MapMouseEvent;
  return { event, queryRenderedFeatures };
}

const hospital = {
  geometry: { type: "Point", coordinates: [105.8489, 21.0187] },
  properties: { name: " Vietnam – Cuba Friendship Hospital " },
};

describe("findPlaceAt", () => {
  it("snaps to an Orbis POI", () => {
    const { event, queryRenderedFeatures } = clickEvent([hospital]);
    expect(findPlaceAt(event)).toEqual({
      latitude: 21.0187,
      longitude: 105.8489,
      placeName: "Vietnam – Cuba Friendship Hospital",
    });
    expect(queryRenderedFeatures).toHaveBeenCalledWith(
      [[96, 46], [104, 54]],
      { layers: ["POI - Micro", "POI"] },
    );
  });

  it("queries the Orbis POI layers and skips non-point features", () => {
    const { event, queryRenderedFeatures } = clickEvent([
      { geometry: { type: "Polygon", coordinates: [] }, properties: { name: "Area" } },
      { geometry: { type: "Point", coordinates: [1, 2] }, properties: {} },
    ]);
    expect(findPlaceAt(event)).toEqual({ latitude: 2, longitude: 1, placeName: undefined });
    expect(queryRenderedFeatures).toHaveBeenCalledWith(expect.anything(), { layers: ["POI - Micro", "POI"] });
  });

  it("returns null when no place is under the click or the style cannot be queried", () => {
    expect(findPlaceAt(clickEvent([]).event)).toBeNull();
    expect(findPlaceAt(clickEvent([hospital], { hasPoiLayer: false }).event)).toBeNull();
  });
});
