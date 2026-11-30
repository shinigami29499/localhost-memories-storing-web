import type { Page } from "@playwright/test";
import type { StyleSpecification } from "maplibre-gl";

const origin = "https://api.tomtom.com";
export const tomTomTileRoute = `${origin}/maps/orbis/map-display/tile/**`;

export async function mockTomTomStreetStyle(page: Page, withSprite = false) {
  const themes: (string | null)[] = [];
  await page.route(`${origin}/maps/orbis/assets/styles/**`, (route) => {
    const theme = new URL(route.request().url()).searchParams.get("map");
    themes.push(theme);
    const style: StyleSpecification = {
      version: 8,
      sources: {
        vectorTiles: {
          type: "vector",
          tiles: [`${origin}/maps/orbis/map-display/tile/{z}/{x}/{y}.pbf`],
          attribution: '<a href="https://www.tomtom.com/">© TomTom</a>',
        },
      },
      layers: [
        { id: "background", type: "background", paint: {
          "background-color": theme === "basic_street-dark" ? "#1b1e20" : "#f4f4f4",
        } },
        { id: "Buildings - Fill", type: "fill", source: "vectorTiles", "source-layer": "buildings" },
        { id: "3D - Building", type: "fill-extrusion", source: "vectorTiles", "source-layer": "buildings",
          layout: { visibility: "none" }, filter: ["all", false, ["!=", ["get", "underground"], true]] },
      ],
      ...(withSprite ? { sprite: `${origin}/maps/orbis/assets/sprites/0.8.1-0/sprite?map=${theme}` } : {}),
    };
    return route.fulfill({ json: style });
  });
  return themes;
}
