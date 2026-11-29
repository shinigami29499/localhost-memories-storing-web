import { expect, test } from "@playwright/test";

test.use({ deviceScaleFactor: 2 });

test("shares the TomTom canvas and last GPS fix across map views", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21, longitude: 105 });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: {
        user: { id: "test-user", username: "viewer", role: "admin", status: "active" },
        accessToken: "test", refreshToken: "test",
      },
      version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "false");
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path === "/api/place/home-location" ? null
      : path.endsWith("/page") || path === "/api/place/travel/map" ? { items: [], total: 0, hasMore: false }
      : [];
    return route.fulfill({ json });
  });
  await page.route("**/hubs/**", (route) => route.abort());
  let styleRequests = 0;
  await page.route("https://api.tomtom.com/maps/orbis/assets/styles/**", (route) => {
    styleRequests++;
    return route.fulfill({ json: {
      version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#f0eae0" } }],
    } });
  });
  await page.goto("/location");
  const canvas = page.locator(".maplibregl-canvas");
  await expect(canvas).toBeVisible();
  const attributionToggle = page.locator(".maplibregl-ctrl-attrib-button");
  await expect(attributionToggle).toHaveAttribute("aria-label", /\S/);
  await expect(attributionToggle).not.toHaveAttribute("title");
  expect(await canvas.evaluate((element: HTMLCanvasElement) => ({
    antialias: element.getContext("webgl2")?.getContextAttributes()?.antialias,
    pixelRatio: element.width / element.clientWidth,
  }))).toEqual({ antialias: true, pixelRatio: 2 });
  await canvas.evaluate((element) => { element.setAttribute("data-first-canvas", "true"); });

  await page.getByRole("button", { name: "Add place", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New place" });
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  const views = page.locator(".place__view-switch");
  for (let index = 0; index < 3; index++) {
    await views.getByRole("button", { name: "Saved" }).click();
    await expect(canvas).toHaveCount(0);
    await views.getByRole("button", { name: "Map", exact: true }).click();
    await expect(canvas).toHaveAttribute("data-first-canvas", "true");
  }

  await page.evaluate(() => {
    history.pushState(history.state, "", "/location/travel");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  await expect(page.getByRole("region", { name: "Photo locations" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Find my location" })).not.toHaveAttribute("title");
  await expect(canvas).toHaveAttribute("data-first-canvas", "true");
  await expect(page.locator(".maplibregl-user-location-dot")).toHaveCount(1);
  expect(styleRequests).toBe(1);
  await expect(page.getByRole("button", { name: "Navigate", exact: true })).toHaveCount(0);
});
