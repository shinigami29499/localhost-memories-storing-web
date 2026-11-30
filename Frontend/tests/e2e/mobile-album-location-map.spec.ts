import { expect, test } from "@playwright/test";
import { mockTomTomStreetStyle, tomTomTileRoute } from "./fixtures/tomTomStreetStyle";

for (const fromDate of [false, true]) {
  test(`keeps the album action circle and opens Edit location ${fromDate ? "from a date list" : "from a direct link"}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: fromDate ? "dark" : "light", reducedMotion: fromDate ? "no-preference" : "reduce" });
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 21.03, longitude: 105.85 });
    const owner = { id: "owner", username: "Jo", role: "user", status: "active" };
    const album = { id: "owned", name: "Trip", owner, isPublic: true, mediaCount: 0,
      createdAt: "2026-11-29T04:00:00Z", albumDate: "2026-11-29", location: { latitude: 21.03, longitude: 105.85 } };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
        user, accessToken: "test", refreshToken: "test",
      }, version: 0 }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    await page.route("**/hubs/**", (route) => route.abort());
    await mockTomTomStreetStyle(page);
    const tileZooms = new Set<number>();
    await page.route(tomTomTileRoute, (route) => {
      tileZooms.add(Number(new URL(route.request().url()).pathname.split("/").at(-3)));
      return route.fulfill({ contentType: "application/vnd.mapbox-vector-tile", body: Buffer.alloc(0) });
    });
    await page.route("https://api.tomtom.com/search/**", (route) => route.fulfill({ json: { addresses: [] } }));
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const { pathname } = new URL(route.request().url());
      return route.fulfill({ json: pathname === "/api/library/album/owned" ? album
        : pathname === "/api/library/album/page" ? { items: [album], hasMore: false } : [] });
    });
    await page.goto(fromDate ? "/album?date=2026-11-29" : "/album/owned");
    if (fromDate) await page.getByRole("link", { name: "Open album Trip" }).click();
    const filter = page.getByRole("button", { name: /Media filter:/ });
    await filter.evaluate((button) => { button.dataset.testIdentity = "circle"; });
    const circle = await filter.boundingBox();
    const motionFrames = fromDate ? filter.evaluate((button) => new Promise<{
      displaced: boolean; swapping: boolean;
    }>((resolve) => {
      const start = button.getBoundingClientRect();
      const deadline = performance.now() + 700;
      const edit = button.querySelector(".mobile-menu-bar__edit-location")!;
      let displaced = false;
      let swapping = false;
      const sample = () => {
        const bounds = button.getBoundingClientRect();
        displaced ||= Math.abs(bounds.x - start.x) > .5 || Math.abs(bounds.y - start.y) > .5
          || bounds.width !== start.width || bounds.height !== start.height;
        const opacity = Number(getComputedStyle(edit).opacity);
        swapping ||= opacity > 0 && opacity < 1;
        if (performance.now() < deadline) requestAnimationFrame(sample);
        else resolve({ displaced, swapping });
      };
      requestAnimationFrame(sample);
    })) : null;
    const locationTab = page.getByRole("tab", { name: "Location" });
    await locationTab.click();
    await expect(locationTab).toHaveAttribute("aria-selected", "true");
    const edit = page.getByRole("button", { name: "Edit location" });
    await expect(edit).toHaveAttribute("data-test-identity", "circle");
    expect(await edit.boundingBox()).toEqual(circle);
    await expect(edit.locator(".mobile-menu-bar__edit-location")).toHaveCSS("opacity", "1");
    await expect(edit.locator(".mobile-menu-bar__filter")).toHaveCSS("opacity", "0");
    if (motionFrames) expect(await motionFrames).toEqual({ displaced: false, swapping: true });

    const preview = page.getByRole("region", { name: "Location" });
    const attribution = preview.getByRole("link", { name: /TomTom/ });
    await expect(attribution).toBeVisible();
    const attributionBackground = fromDate ? "rgb(28, 28, 28)" : "rgb(255, 255, 255)";
    const attributionText = fromDate ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)";
    await expect(preview.locator(".maplibregl-ctrl-attrib")).toHaveCSS("background-color", attributionBackground);
    await expect(attribution).toHaveCSS("color", attributionText);
    await expect.poll(() => tileZooms.has(18)).toBe(true);
    const previewBounds = (await preview.boundingBox())!;
    const tabsBounds = (await locationTab.locator("..").boundingBox())!;
    const navigateBounds = (await page.getByRole("button", { name: "Navigate", exact: true }).boundingBox())!;
    expect(previewBounds.y - tabsBounds.y - tabsBounds.height).toBeCloseTo(8, 0);
    expect(navigateBounds.y - previewBounds.y - previewBounds.height).toBeCloseTo(8, 0);
    const creditBounds = (await attribution.boundingBox())!;
    expect(previewBounds.y + previewBounds.height - creditBounds.y - creditBounds.height).toBeGreaterThanOrEqual(8);
    expect(previewBounds.x + previewBounds.width - creditBounds.x - creditBounds.width).toBeGreaterThanOrEqual(8);
    const drag = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 75, y, { steps: 6 });
      await page.mouse.up();
    };
    const previewPin = preview.getByRole("img", { name: "Location" });
    await expect(previewPin).toHaveCSS("width", "108px");
    await expect(previewPin).toHaveCSS("height", "120px");
    await expect(previewPin.locator(".mobile-album-location__marker-avatar")).toHaveCSS("width", "84px");
    const original = await previewPin.boundingBox();
    await drag(previewBounds.x + 30, previewBounds.y + 120);
    expect(await previewPin.boundingBox()).toEqual(original);

    tileZooms.clear();
    await edit.click();
    const editor = page.getByRole("dialog", { name: "Location" });
    await expect(editor.locator(".maplibregl-ctrl-attrib")).toHaveCSS("background-color", attributionBackground);
    await expect(editor.getByRole("link", { name: /TomTom/ })).toHaveCSS("color", attributionText);
    if (fromDate) {
      const handoff = await editor.evaluate((dialog) => {
        const pill = dialog.querySelector(".mobile-album-location__confirm")!;
        const locate = dialog.querySelector(".mobile-album-location__actions > .icon-button:last-child")!;
        const footer = document.querySelector(".mobile-album-detail__add")!;
        const surface = document.querySelector(".mobile-album-date-heading")!;
        const circle = document.querySelector(".mobile-menu-bar__add[data-location-edit]")!;
        const footerLabel = pill.querySelector(".mobile-album-location__confirm-next")!;
        const currentLabel = pill.querySelector(".mobile-album-location__confirm-current")!;
        const pencilIcon = locate.querySelector(".mobile-album-location__edit-icon")!;
        const locateIcon = locate.querySelector(".mobile-album-location__locate-icon")!;
        const map = dialog.querySelector(":scope > .tomtom-map")!;
        const animations = [...pill.getAnimations({ subtree: true }), ...locate.getAnimations({ subtree: true }), ...map.getAnimations()];
        animations.forEach((animation) => { animation.pause(); animation.currentTime = 0; });
        const start = pill.getBoundingClientRect().toJSON();
        const locateStart = locate.getBoundingClientRect().toJSON();
        const sideIconOffsets = () => [pencilIcon, locateIcon].map((icon) => {
          const bounds = icon.getBoundingClientRect();
          return bounds.y + bounds.height / 2 - (locateStart.y + locateStart.height / 2);
        });
        const sideIconsAtStart = sideIconOffsets();
        const [pencilHeight, locateHeight] = [pencilIcon, locateIcon].map((icon) => icon.getBoundingClientRect().height);
        const mapAtStart = Number(getComputedStyle(map).opacity);
        const sampleLabels = () => ({
          opacities: [footerLabel, currentLabel].map((label) => Number(getComputedStyle(label).opacity)),
          offsets: [footerLabel, currentLabel].map((label) => label.getBoundingClientRect().top - pill.getBoundingClientRect().top),
        });
        const labelsAtStart = sampleLabels();
        animations.forEach((animation) => { animation.currentTime = 125; });
        const labelsMidway = sampleLabels();
        const sideIconsMidway = sideIconOffsets();
        const mapMidway = Number(getComputedStyle(map).opacity);
        const gaps = [0, 100, 200, 300, 400].map((time) => {
          animations.forEach((animation) => { animation.currentTime = time; });
          return locate.getBoundingClientRect().left - pill.getBoundingClientRect().right;
        });
        const labelsAtEnd = sampleLabels();
        const locateEnd = locate.getBoundingClientRect().toJSON();
        const sideIconsAtEnd = sideIconOffsets();
        const mapAtEnd = Number(getComputedStyle(map).opacity);
        animations.forEach((animation) => animation.finish());
        return { start, gaps, labelsAtStart, labelsMidway, labelsAtEnd, locateStart, locateEnd,
          sideIconsAtStart, sideIconsMidway, sideIconsAtEnd, pencilHeight, locateHeight,
          mapAtStart, mapMidway, mapAtEnd,
          opacities: [footer, surface, circle].map((element) => getComputedStyle(element).opacity) };
      });
      expect(handoff.start.x).toBeCloseTo(navigateBounds.x, 0);
      expect(handoff.start.width).toBeCloseTo(navigateBounds.width, 0);
      expect(Math.min(...handoff.gaps)).toBeGreaterThanOrEqual(23);
      expect(handoff.locateStart).toEqual(handoff.locateEnd);
      expect(handoff.locateStart.x).toBeCloseTo(circle!.x, 0);
      expect(handoff.locateStart.y).toBeCloseTo(circle!.y, 0);
      expect(handoff.sideIconsAtStart).toEqual([0, handoff.locateHeight]);
      expect(handoff.sideIconsAtEnd).toEqual([-handoff.pencilHeight, 0]);
      handoff.sideIconsMidway.forEach((offset, index) => {
        expect(offset).toBeLessThan(handoff.sideIconsAtStart[index]);
        expect(offset).toBeGreaterThan(handoff.sideIconsAtEnd[index]);
      });
      expect(handoff.mapAtStart).toBe(0);
      expect(handoff.mapMidway).toBeGreaterThan(0);
      expect(handoff.mapMidway).toBeLessThan(1);
      expect(handoff.mapAtEnd).toBe(1);
      expect(handoff.opacities).toEqual(["0", "0", "0"]);
      await expect(editor.locator(".mobile-album-location__confirm-next")).toHaveText("Navigate");
      expect(handoff.labelsAtStart.opacities).toEqual([1, 0]);
      expect(handoff.labelsAtEnd.opacities).toEqual([0, 1]);
      for (const opacity of handoff.labelsMidway.opacities) {
        expect(opacity).toBeGreaterThan(0);
        expect(opacity).toBeLessThan(1);
      }
      expect(handoff.labelsMidway.offsets[0]).toBeLessThan(handoff.labelsAtStart.offsets[0]);
      expect(handoff.labelsMidway.offsets[1]).toBeLessThan(handoff.labelsAtStart.offsets[1]);
    }
    const actions = editor.locator(".mobile-album-location__actions");
    await expect(actions).toHaveCSS("bottom", "8px");
    if (!fromDate) {
      await page.locator("html").evaluate((root) => root.style.setProperty("--safe-area-inset-bottom", "24px"));
      await expect(actions).toHaveCSS("bottom", "32px");
      await page.locator("html").evaluate((root) => root.style.removeProperty("--safe-area-inset-bottom"));
    }
    await expect(editor.getByRole("button", { name: "Confirm" })).toBeEnabled();
    await expect.poll(() => tileZooms.has(17)).toBe(true);
    const editorPin = editor.getByRole("img", { name: "Location" });
    await expect(editorPin).toHaveCSS("width", "36px");
    const editorStart = (await editorPin.boundingBox())!;
    await drag(30, 320);
    await expect.poll(async () => Math.abs((await editorPin.boundingBox())!.x - editorStart.x)).toBeGreaterThan(30);
    await context.setGeolocation({ latitude: 21.04, longitude: 105.87 });
    tileZooms.clear();
    await editor.getByRole("button", { name: "Find my location" }).click();
    await expect.poll(() => tileZooms.has(18)).toBe(true);
    await editor.getByRole("button", { name: "Back" }).click();
    await expect(edit).toBeFocused();
    await expect(page.getByRole("button", { name: "Navigate", exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Gallery" }).click();
    await expect(filter).toHaveAttribute("data-test-identity", "circle");
    expect(await filter.boundingBox()).toEqual(circle);
    if (fromDate) {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page).toHaveURL(/\/album\?date=2026-11-29$/);
      await page.goForward();
      await expect(filter).toBeEnabled();
      await expect(filter.locator(".mobile-menu-bar__plus")).toHaveCSS("opacity", "0");
      await page.getByRole("tab", { name: "Location" }).click();
      await expect(edit).toBeEnabled();
      await expect(edit.locator(".mobile-menu-bar__edit-location")).toHaveCSS("opacity", "1");
    }
  });
}

test("shows the album location without route preview and retains offline feedback", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user: { id: "viewer", username: "Alex", role: "user", status: "active" },
      accessToken: "test", refreshToken: "test",
    }, version: 0 }));
  });
  await page.route("**/hubs/**", (route) => route.abort());
  let vectorTileRequests = 0;
  const spriteFormats = new Set<string>();
  const themes = await mockTomTomStreetStyle(page, true);
  await page.route("https://api.tomtom.com/maps/orbis/assets/sprites/**", (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("key")).toBe("e2e-tomtom-key");
    expect(url.searchParams.get("map")).toBe("basic_street-dark");
    const json = url.pathname.endsWith(".json");
    spriteFormats.add(json ? "json" : "png");
    return json
      ? route.fulfill({ json: { museum: { x: 0, y: 0, width: 1, height: 1, pixelRatio: 1 } } })
      : route.fulfill({
        contentType: "image/png",
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64"),
      });
  });
  await page.route(tomTomTileRoute, (route) => {
    vectorTileRequests++;
    return route.fulfill({
      status: 200,
      contentType: "application/vnd.mapbox-vector-tile",
      body: Buffer.alloc(0),
    });
  });
  await page.route(/https:\/\/api\.tomtom\.com\/search\/2\/reverseGeocode\//, (route) =>
    route.fulfill({ json: { addresses: [{ address: { freeformAddress: "Số 8, Phố Lê Lai, Hoàn Kiếm, Hà Nội, Hà Nội" } }] } }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json:
    new URL(route.request().url()).pathname === "/api/library/album/route"
      ? { id: "route", name: "Trip", isPublic: true, mediaCount: 0, owner: { id: "owner", username: "Jo" }, location: { latitude: 21.03, longitude: 105.85 } }
      : [],
  }));
  await page.goto("/album/route");
  const addMediaBounds = (await page.getByRole("button", { name: "Add media" }).boundingBox())!;
  await page.getByRole("tab", { name: "Location" }).click();
  const view = page.getByRole("button", { name: "View", exact: true });
  expect((await view.boundingBox())!.width - addMediaBounds.width).toBeGreaterThanOrEqual(70);
  await expect(page.getByRole("button", { name: /Media filter:/ })).toHaveCount(0);
  await view.click();
  const dialog = page.getByRole("dialog", { name: "Location" });
  const header = dialog.locator("header");
  await expect(header.getByText("Số 8, Phố Lê Lai, Hoàn Kiếm, Hà Nội", { exact: true })).toBeVisible();
  await expect(header.getByRole("button", { name: "Back" })).toBeVisible();
  expect((await header.boundingBox())!.y).toBeGreaterThanOrEqual(16);
  await expect(dialog.locator(".maplibregl-marker").getByText("8", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("img", { name: "Location" })).toBeVisible();
  await expect(dialog.locator(".maplibregl-ctrl-attrib a", { hasText: "TomTom" })).toBeAttached();
  expect(vectorTileRequests).toBeGreaterThan(0);
  expect(themes).toEqual(["basic_street-dark"]);
  await expect.poll(() => [...spriteFormats].sort()).toEqual(["json", "png"]);
  await expect(dialog.getByRole("button", { name: /(?:preview route|refresh route preview)/i })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Navigate", exact: true })).toBeEnabled();
  await context.setOffline(true);
  await expect(dialog.getByText("Offline: map and location services may be unavailable.")).toBeVisible();
  await context.setOffline(false);
  await expect(dialog.getByText("Offline: map and location services may be unavailable.")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
