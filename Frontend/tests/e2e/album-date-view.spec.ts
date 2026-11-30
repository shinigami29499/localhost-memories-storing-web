import { expect, test, type Locator, type Page, type WebSocketRoute } from "@playwright/test";
import { mockTomTomStreetStyle, tomTomTileRoute } from "./fixtures/tomTomStreetStyle";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
test(`non-owner views an album location without changing its marker (${reducedMotion})`, async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion });
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 21.02, longitude: 105.84 });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user: { id: "viewer", username: "Alex", role: "user", status: "active" },
      accessToken: "test", refreshToken: "test",
    }, version: 0 }));
    window.open = (url) => {
      document.documentElement.dataset.navigationUrl = String(url);
      return null;
    };
  });
  const album = { id: "view-location", name: "Weekend trip", isPublic: true, mediaCount: 0,
    owner: { id: "owner", username: "Jo", avatarSeed: "owner-seed" }, location: { latitude: 21.03, longitude: 105.85 } };
  let writes = 0;
  await page.route("**/hubs/**", (route) => route.abort());
  await mockTomTomStreetStyle(page);
  await page.route(tomTomTileRoute, (route) =>
    route.fulfill({ status: 200, contentType: "application/vnd.mapbox-vector-tile", body: Buffer.alloc(0) }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/library/album/") && ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes += 1;
    return route.fulfill({ json: path === "/api/library/album/view-location" ? album : [] });
  });
  await page.goto("/album/view-location");
  await page.getByRole("tab", { name: "Location" }).click();
  await expect(page.getByRole("button", { name: "Edit location" })).toHaveCount(0);
  await page.getByRole("button", { name: "View", exact: true }).click();
  const map = page.getByRole("dialog", { name: "Location" });
  await expect(map).toBeVisible();
  await expect(map.getByRole("search")).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Confirm" })).toHaveCount(0);
  const marker = map.getByRole("img", { name: "Location" });
  await expect(marker).toBeVisible();
  await expect(marker.locator(".user-avatar--saved img")).toHaveAttribute("src", /seed=owner-seed/);
  await expect(marker.locator(".user-avatar")).toHaveCSS("border-radius", "50%");
  const locate = map.getByRole("button", { name: "Find my location" });
  await expect(locate).toBeEnabled();
  await map.evaluate(async (dialog) => {
    await Promise.all(dialog.getAnimations().map((animation) => animation.finished));
  });
  const markerX = async () => Math.round((await marker.boundingBox())!.x);
  const position = await markerX();
  await map.locator(".maplibregl-canvas").click({ position: { x: 100, y: 500 } });
  expect(await markerX()).toBe(position);
  await locate.evaluate((button) => {
    button.addEventListener("click", () => {
      const pin = button.closest('[role="dialog"]')!.querySelector(".mobile-album-location__marker")!;
      const positions = new Set<number>();
      const start = performance.now();
      const sample = () => {
        positions.add(Math.round(pin.getBoundingClientRect().x));
        if (performance.now() - start < 1000) requestAnimationFrame(sample);
        else button.dataset.cameraPositions = String(positions.size);
      };
      sample();
    }, { once: true });
  });
  await locate.click();
  await expect(locate).toBeEnabled();
  await expect(locate).toHaveAttribute("data-camera-positions", reducedMotion === "reduce" ? "2" : /^(?:[3-9]|\d{2,})$/);
  await map.getByRole("button", { name: "Navigate" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-navigation-url",
    "https://www.google.com/maps/dir/?api=1&destination=21.03,105.85");
  expect(writes).toBe(0);
  await map.getByRole("button", { name: "Back" }).click();
  await expect(map).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View", exact: true })).toBeFocused();
});
}

test("non-owner confirms a location request and can retry a failed send", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
    user: { id: "viewer", username: "Alex", role: "user", status: "active" },
    accessToken: "test", refreshToken: "test",
  }, version: 0 })));
  let sends = 0;
  await page.route("**/hubs/**", (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/request-location/location-request") {
      expect(route.request().method()).toBe("POST");
      sends += 1;
      return sends === 1
        ? route.fulfill({ status: 503, json: { detail: "Could not send location request. Try again." } })
        : route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: path === "/api/library/album/request-location"
      ? { id: "request-location", name: "Weekend trip", isPublic: true, mediaCount: 0,
        owner: { id: "owner", username: "Jo" }, location: null } : [] });
  });
  await page.goto("/album/request-location");
  await page.getByRole("tab", { name: "Location" }).click();
  const request = page.getByRole("button", { name: "Request", exact: true });
  await request.click();
  const dialog = page.getByRole("alertdialog", { name: "Request album location" });
  await expect(dialog).toContainText("Ask the owner to add a location to Weekend trip?");
  expect(sends).toBe(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(sends).toBe(0);
  await request.click();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Could not send location request. Try again.", { exact: true })).toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Location request sent.", { exact: true })).toBeVisible();
  expect(sends).toBe(2);
  await expect(request).toBeFocused();
});

test("album owner receives location request notifications", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
    user: { id: "owner", username: "Jo", role: "user", status: "active" },
    accessToken: "test", refreshToken: "test",
  }, version: 0 })));
  const event = { eventId: "request-1", albumId: "weekend", albumName: "Weekend trip", ownerId: "owner",
    actorId: "alex", username: "Alex", created: false, type: "location-request", createdAt: new Date().toISOString() };
  const offlineEvent = { ...event, eventId: "request-0", albumId: "lake", albumName: "Lake day",
    createdAt: new Date(Date.now() - 60_000).toISOString() };
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/location-requests" ? [offlineEvent] : [],
  }));
  await page.route("**/hubs/notifications/negotiate?*", (route) => route.fulfill({
    json: { negotiateVersion: 1, connectionId: "test", connectionToken: "test", availableTransports: [
      { transport: "WebSockets", transferFormats: ["Text"] },
    ] },
  }));
  const frame = (value: object) => JSON.stringify(value) + "\u001e";
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/hubs\/notifications(?:\?|$)/, (route) => {
    route.onMessage((message) => {
      for (const payload of String(message).split("\u001e").filter(Boolean)) {
        const invocation = JSON.parse(payload);
        if (invocation.protocol === "json") route.send(frame({}));
        if (invocation.target === "TrackActivity") {
          route.send(frame({ type: 3, invocationId: invocation.invocationId }));
          socket = route;
        }
      }
    });
  });
  await page.goto("/notifications");
  const offlineNotification = page.getByRole("link", { name: /Location request.*Alex requested a location for album Lake day/ });
  await expect(offlineNotification).toBeVisible();
  await expect(offlineNotification).toHaveAttribute("href", "/album/lake");
  await expect(page.locator(".toast-root").filter({ hasText: "Alex requested a location for album Lake day." })).toBeVisible();
  await expect.poll(() => Boolean(socket)).toBe(true);
  socket!.send(frame({ type: 1, target: "AlbumLocationRequested", arguments: [{ ...event, eventId: "other", ownerId: "other" }] }));
  socket!.send(frame({ type: 1, target: "AlbumLocationRequested", arguments: [event] }));
  socket!.send(frame({ type: 1, target: "AlbumLocationRequested", arguments: [offlineEvent] }));
  const notification = page.getByRole("link", { name: /Location request.*Alex requested a location for album Weekend trip/ });
  await expect(notification).toBeVisible();
  await expect(notification).toHaveAttribute("href", "/album/weekend");
  await expect(notification).toHaveAttribute("data-unread", "true");
  await expect(page.locator(".mobile-notifications__item")).toHaveCount(2);
  await expect(page.locator(".toast-root").filter({ hasText: "Lake day" })).toHaveCount(1);
  const mediaAdded = { ...event, action: "media", addedMediaId: "media-1" };
  for (const payload of [mediaAdded, mediaAdded, { ...mediaAdded, actorId: "owner", addedMediaId: "own" },
    { ...mediaAdded, addedMediaId: null }]) {
    socket!.send(frame({ type: 1, target: "AlbumChanged", arguments: [payload] }));
  }
  const added = page.getByRole("link", { name: /New media.*Alex added media to Weekend trip/ });
  await expect(added).toHaveAttribute("href", "/album/weekend");
  await expect(page.locator(".mobile-notifications__item")).toHaveCount(3);
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(notification).not.toHaveAttribute("data-unread");
  await expect(added).not.toHaveAttribute("data-unread");
  await page.reload();
  await expect(notification).toBeVisible();
  await expect(notification).not.toHaveAttribute("data-unread");
});

for (const colorScheme of ["light", "dark"] as const) {
test(`mobile album location can be selected, saved, and edited (${colorScheme})`, async ({ page }, testInfo) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 21.02, longitude: 105.84 });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  let album = { id: "first", name: "First album", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: false, caption: "",
    previewMediaId: null, customPreviewMediaId: null, mediaCount: 0,
    location: null as { latitude: number; longitude: number } | null };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route("**/hubs/**", (route) => route.abort());
  const tileZooms = new Set<number>();
  await mockTomTomStreetStyle(page);
  await page.route(tomTomTileRoute, (route) => {
    tileZooms.add(Number(new URL(route.request().url()).pathname.split("/").at(-3)));
    return route.fulfill({ status: 200, contentType: "application/vnd.mapbox-vector-tile", body: Buffer.alloc(0) });
  });
  await page.route(/https:\/\/api\.tomtom\.com\/search\/2\/search\//, (route) => route.fulfill({ json: {
    results: [
      { id: "hanoi", position: { lat: 21.03, lon: 105.85 }, address: { freeformAddress: "Hanoi" } },
      { id: "cafe", position: { lat: 21.031, lon: 105.851 }, address: { freeformAddress: "Hanoi" },
        poi: { name: "Corner Cafe", classifications: [{ code: "CAFE_PUB" }] } },
    ],
  } }));
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname === "/api/library/album/first") {
      if (request.method() === "PUT") album = { ...album, location: request.postDataJSON().location };
      return route.fulfill({ json: album });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album/first");
  await page.getByRole("tab", { name: "Location" }).click();
  await expect(page.getByRole("button", { name: "Edit location" })).toHaveCount(0);
  const add = page.getByRole("button", { name: "Add location" });
  await page.waitForFunction(() => document.querySelector(".mobile-album-detail__footer")
    ?.getAnimations({ subtree: true }).every((animation) => animation.playState !== "running"));
  const origin = (await add.boundingBox())!;
  await add.click();
  const editor = page.getByRole("dialog", { name: "Location" });
  await expect(editor).toBeVisible();
  expect(await editor.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(page.locator(".mobile-shell")).toHaveAttribute("inert", "");
  const animations = await editor.evaluate((element) => {
    const animations = element.getAnimations({ subtree: true }).filter((animation) =>
      animation.effect instanceof KeyframeEffect && animation.effect.target instanceof Element
      && !animation.effect.target.closest(".mobile-search__placeholder"));
    animations.forEach((animation) => { animation.pause(); animation.currentTime = 0; });
    const map = element.querySelector<HTMLElement>(":scope > .tomtom-map")!;
    const mapOpacity = () => Number(getComputedStyle(map).opacity);
    const startMapOpacity = mapOpacity();
    const search = element.querySelector<HTMLElement>(".place__location-search")!;
    const confirm = element.querySelector<HTMLElement>(".mobile-album-location__confirm")!;
    const start = { searchWidth: search.getBoundingClientRect().width, searchOpacity: Number(getComputedStyle(search).opacity), confirmWidth: confirm.getBoundingClientRect().width };
    animations.forEach((animation) => { animation.currentTime = 200; });
    const midpointMapOpacity = mapOpacity();
    const midpoint = { searchWidth: search.getBoundingClientRect().width, searchOpacity: Number(getComputedStyle(search).opacity), confirmWidth: confirm.getBoundingClientRect().width };
    animations.forEach((animation) => animation.finish());
    return { start, midpoint, startMapOpacity, midpointMapOpacity, endMapOpacity: mapOpacity(),
      names: animations.map((animation) => animation instanceof CSSAnimation ? animation.animationName : "confirm") };
  });
  expect(animations.names).toEqual(expect.arrayContaining([
    "album-location-map-enter", "album-location-backdrop-enter", "album-location-back-enter", "album-location-locate-enter", "confirm",
  ]));
  expect(animations.start.confirmWidth).toBeGreaterThan(origin.width * .95);
  expect(animations.start.confirmWidth).toBeLessThanOrEqual(origin.width);
  expect(animations.midpoint.confirmWidth).toBeLessThan(animations.start.confirmWidth);
  expect(animations.start.searchOpacity).toBe(0);
  expect(animations.startMapOpacity).toBe(0);
  expect(animations.midpointMapOpacity).toBeGreaterThan(0);
  expect(animations.midpointMapOpacity).toBeLessThan(1);
  expect(animations.endMapOpacity).toBe(1);
  expect(animations.midpoint.searchOpacity).toBeGreaterThan(0);
  expect(animations.midpoint.searchWidth).toBe(animations.start.searchWidth);
  const confirm = editor.getByRole("button", { name: "Confirm" });
  await page.mouse.move(0, 0);
  await expect(confirm).toBeEnabled();
  await expect.poll(() => tileZooms.has(18)).toBe(true);
  await expect(editor.locator(".mobile-album-location__details")).toHaveCount(0);
  await expect(editor.getByRole("img", { name: "Location" })).toBeVisible();
  await expect(editor.getByRole("img", { name: "Location" }).locator(".user-avatar--fallback")).toHaveText("AL");
  for (const button of await editor.locator(".mobile-album-location__actions > button").all()) {
    await expect(button).toHaveCSS("height", "40px");
    await expect(button).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)");
  }
  await expect(confirm).toHaveCSS("border-radius", "999px");
  await page.screenshot({ path: testInfo.outputPath("location-editor.png") });
  await editor.locator(".maplibregl-canvas").click({ position: { x: 100, y: 500 } });
  await expect(editor.getByRole("img", { name: "Location" })).toBeVisible();
  await editor.getByRole("button", { name: "Find my location" }).click();
  await expect.poll(() => editor.getByRole("button", { name: "Find my location" }).isEnabled()).toBe(true);
  await editor.getByRole("button", { name: "Confirm" }).click();
  await expect(editor).toHaveAttribute("data-closing", "true");
  await expect(editor.locator(".mobile-album-location__confirm-next")).toHaveText("Navigate");
  const savedHandoff = await editor.evaluate(async (dialog) => {
    const pill = dialog.querySelector(".mobile-album-location__confirm")!;
    const footer = document.querySelector(".mobile-album-detail__add")!;
    const animations = pill.getAnimations();
    const animation = animations.find((candidate) => candidate.effect instanceof KeyframeEffect
      && candidate.effect.getKeyframes().some((frame) => "width" in frame)
      && candidate.effect.getTiming().fill === "forwards")!;
    const time = animation.currentTime;
    animation.pause();
    await Promise.all(animations.filter((candidate) => candidate.effect instanceof KeyframeEffect
      && candidate.effect.getKeyframes().some((frame) => "scale" in frame)).map((candidate) => candidate.finished));
    animation.currentTime = Number(animation.effect!.getTiming().duration);
    const rect = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const result = { pill: rect(pill), footer: rect(footer), opacity: getComputedStyle(footer).opacity };
    animation.currentTime = time;
    animation.play();
    return result;
  });
  expect(savedHandoff.pill).toEqual(savedHandoff.footer);
  expect(savedHandoff.opacity).toBe("0");
  await expect(editor).toHaveCount(0);
  expect(album.location).toEqual({ latitude: 21.02, longitude: 105.84 });
  await page.evaluate(() => {
    history.pushState(history.state, "", "/location/map");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  await expect(page.getByRole("region", { name: "Places map" })).toBeVisible();
  await page.goBack();
  await page.getByRole("tab", { name: "Location" }).click();
  await page.getByRole("button", { name: "Edit location" }).click();
  const search = editor.getByRole("searchbox", { name: "Search a city or address" });
  const field = editor.locator(".mobile-search__field");
  const dimension = editor.getByRole("button", { name: "3D map" });
  await expect(dimension).toHaveAttribute("aria-pressed", "false");
  const dimensionBounds = (await dimension.boundingBox())!;
  const fieldBounds = (await field.boundingBox())!;
  expect(dimensionBounds.x).toBeGreaterThan(fieldBounds.x + fieldBounds.width);
  expect(dimensionBounds.width).toBe(40);
  expect(dimensionBounds.height).toBe(40);
  expect(dimensionBounds.y).toBeCloseTo(fieldBounds.y, 0);
  expect(fieldBounds.height).toBe(dimensionBounds.height);
  await expect(dimension.locator("svg")).toHaveCSS("width", "20px");
  await expect(dimension.locator("svg")).toHaveCSS("height", "20px");
  await dimension.click();
  await expect(dimension).toHaveAttribute("aria-pressed", "true");
  await dimension.click();
  await expect(dimension).toHaveAttribute("aria-pressed", "false");
  await expect(editor.locator(".place__location-search")).toHaveCSS("opacity", "1");
  await expect(editor.locator(".mobile-search__placeholder")).toBeVisible();
  const searchBounds = (await field.boundingBox())!;
  await search.focus();
  await expect(editor.getByText("Enter 3 characters to begin.")).toBeVisible();
  await expect(search).toHaveCSS("border-top-width", "0px");
  await expect(field).toHaveCSS("border-radius", "999px");
  expect(await field.boundingBox()).toEqual(searchBounds);
  await search.fill("Hanoi");
  const cafeIcon = editor.getByRole("button", { name: "Corner Cafe, Hanoi", exact: true })
    .locator(".location-result-label__icon");
  await expect(cafeIcon).toBeVisible();
  await expect(cafeIcon).toHaveAttribute("data-color", "food");
  const address = editor.getByRole("button", { name: "Hanoi", exact: true });
  await expect(address.locator(".location-result-label__icon")).toBeVisible();
  await expect(address.locator(".location-result-label__icon[data-color]")).toHaveCount(0);
  await address.click();
  await expect(editor.getByRole("img", { name: "Location" })).toBeVisible();
  const exitMotion = editor.evaluate((dialog) => new Promise<{
    locateSlides: boolean; leftDuration: number; pillDuration: number; leftEasing: string; pillEasing: string;
  }>((resolve, reject) => {
    const deadline = performance.now() + 5000;
    const sample = () => {
      if (dialog.hasAttribute("data-closing")) {
        const exit = (selector: string) => {
          const effects = dialog.querySelector(selector)?.getAnimations().flatMap((animation) =>
            !(animation instanceof CSSAnimation) && animation.effect instanceof KeyframeEffect ? [animation.effect] : []);
          return effects?.at(-1);
        };
        const locate = exit(".mobile-album-location__actions > .icon-button:last-child");
        const back = exit(".mobile-album-location__actions > .mobile-album-location__back");
        const pill = exit(".mobile-album-location__confirm");
        if (back && pill) {
          resolve({ locateSlides: locate?.getKeyframes().some((frame) => frame.translate !== locate.getKeyframes()[0].translate) ?? false,
            leftDuration: Number(back.getTiming().duration), pillDuration: Number(pill.getTiming().duration),
            leftEasing: back.getTiming().easing, pillEasing: pill.getTiming().easing });
          return;
        }
      }
      if (performance.now() < deadline) requestAnimationFrame(sample);
      else reject(new Error("Missing album location exit animations"));
    };
    requestAnimationFrame(sample);
  }));
  await editor.getByRole("button", { name: "Confirm" }).click();
  const motion = await exitMotion;
  expect(motion.locateSlides).toBe(false);
  expect(motion.pillDuration).toBe(motion.leftDuration);
  expect(motion.pillEasing).toBe(motion.leftEasing);
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Navigate" })).toBeVisible();
  const preview = page.getByRole("region", { name: "Location" });
  await expect(preview.getByRole("img", { name: "Location" })).toBeVisible();
  expect((await preview.boundingBox())!.height).toBeGreaterThan(192);
  expect(album.location).toEqual({ latitude: 21.03, longitude: 105.85 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Edit location" }).click();
  expect(await editor.evaluate((element) => element.getAnimations({ subtree: true }).filter((animation) =>
    animation.effect instanceof KeyframeEffect && animation.effect.target instanceof Element
    && !animation.effect.target.closest(".maplibregl-map")).length)).toBe(0);
  await expect(editor.getByRole("img", { name: "Location" })).toBeVisible();
  await editor.locator(".maplibregl-canvas").click({ position: { x: 230, y: 420 } });
  await editor.getByRole("button", { name: "Back" }).click();
  await expect(editor).toHaveCount(0);
  expect(album.location).toEqual({ latitude: 21.03, longitude: 105.85 });
});
}

function observeMenuCrossing(page: Page, pathname: string) {
  return page.evaluate((target) => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 5000;
    let started: number | undefined;
    let visible = false;
    const sample = () => {
      if (location.pathname === target) {
        started ??= performance.now();
        const menu = document.querySelector<HTMLElement>(".mobile-menu-bar");
        const rect = menu?.getBoundingClientRect();
        visible ||= Boolean(menu && rect && getComputedStyle(menu).visibility === "visible"
          && rect.right > 0 && rect.left < innerWidth && rect.bottom > 0 && rect.top < innerHeight);
      }
      if ((started !== undefined && performance.now() - started >= 600) || performance.now() >= deadline) resolve(visible);
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }), pathname);
}

function observeHeaderSwap(page: Page, pathname: string, text: string, selector = ".mobile-page-title") {
  return page.evaluate(({ target, text, selector }) => new Promise<{
    elapsed: number; inTransition: boolean; oldOpacity: string; newOpacity: string; menuTransition: boolean;
    headingFade: boolean;
  } | null>((resolve) => {
    const deadline = performance.now() + 5000;
    let committedAt: number | undefined;
    const sample = () => {
      if (location.pathname === target) {
        committedAt ??= performance.now();
        const incoming = Array.from(document.querySelectorAll<HTMLElement>(`${selector} [data-slot="swapping-text-in"]`))
          .find((element) => getComputedStyle(element).transform !== "none"
            && Number(getComputedStyle(element).opacity) > 0.05);
        const label = document.querySelector(`${selector} [data-slot="swapping-text"] > .sr-only`);
        if (label?.textContent === text && incoming) {
          resolve({ elapsed: performance.now() - committedAt,
            inTransition: document.documentElement.matches(":active-view-transition"),
            oldOpacity: getComputedStyle(document.documentElement, "::view-transition-old(root)").opacity,
            newOpacity: getComputedStyle(document.documentElement, "::view-transition-new(root)").opacity,
            headingFade: document.getAnimations().some(({ effect }) =>
              effect instanceof KeyframeEffect && effect.pseudoElement === "::view-transition-old(mobile-album-date-heading)"),
            menuTransition: document.getAnimations().some(({ effect }) =>
              effect instanceof KeyframeEffect && effect.pseudoElement === "::view-transition-group(mobile-menu-action)") });
          return;
        }
      }
      if (performance.now() < deadline) requestAnimationFrame(sample);
      else resolve(null);
    };
    requestAnimationFrame(sample);
  }), { target: pathname, text, selector });
}

test("mobile album controls keep navigation hidden during detail handoff", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = { id: "first", name: "First album", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: false, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-29");
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
  await page.waitForTimeout(300);
  const menuOnEntry = observeMenuCrossing(page, "/album/first");
  await page.getByRole("link", { name: "Open album First album" }).click();
  expect(await menuOnEntry).toBe(false);
  const menuOnReturn = observeMenuCrossing(page, "/album");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  expect(await menuOnReturn).toBe(false);
  await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeVisible();
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
});

test("mobile album summary morphs between list and detail header", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "owner", username: "Sam", role: "user", status: "active" };
  const album = { id: "first", name: "Shinigami", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: true, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });
  const observePillMorph = (pathname: string) => page.evaluate((target) => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 3000;
    const sample = () => {
      const active = document.getAnimations().some(({ effect }) =>
        effect instanceof KeyframeEffect && effect.pseudoElement === "::view-transition-group(mobile-album-pill)");
      if (active && location.pathname === target) resolve(true);
      else if (performance.now() >= deadline) resolve(false);
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }), pathname);

  await page.goto("/album?date=2026-11-29");
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
  await page.waitForTimeout(300);
  const sourcePill = page.locator(".mobile-album-date-heading .album-date-card__heading");
  const sourceY = (await sourcePill.boundingBox())?.y ?? 0;
  const openingMorph = observePillMorph("/album/first");
  await page.getByRole("link", { name: "Open album Shinigami" }).click();
  expect(await openingMorph).toBe(true);
  const detailPill = page.locator(".mobile-shell-header__labels[data-album-pill]");
  await expect(detailPill).toBeVisible();
  await expect(detailPill).toContainText("Shinigami");
  await expect(detailPill).toContainText("Hanoi, Vietnam");
  await expect(detailPill).toHaveCSS("border-radius", "999px");
  expect((await detailPill.boundingBox())?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(sourceY);
  await expect(page.getByRole("button", { name: "Add media" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit album" })).toHaveCount(0);

  const closingMorph = observePillMorph("/album");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  expect(await closingMorph).toBe(true);
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
});

for (const mode of ["motion", "reduced motion", "motion off"] as const) {
test(`mobile album filter replaces the plus on the same button (${mode})`, async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: mode === "reduced motion" ? "reduce" : "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const viewer = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = { id: "first", name: "First album", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner: { id: "owner", username: "Sam" },
    isPublic: true, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript(({ user, enabled }) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", String(enabled));
  }, { user: viewer, enabled: mode !== "motion off" });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });

  await page.goto("/album?date=2026-11-29");
  const heading = page.locator(".mobile-album-date-heading");
  await expect(heading).toHaveAttribute("data-visible", "true");
  const summaryPill = heading.locator(".album-date-card__heading");
  const action = page.locator(".mobile-menu-bar__add");
  await expect(action).toBeVisible();
  await expect(action).toHaveCSS("width", "40px");
  await expect(action).toHaveCSS("height", "40px");
  await action.evaluate((button) => { button.dataset.testIdentity = "original"; });
  const initialBounds = await action.boundingBox();
  const recordIcons = () => page.evaluate(() => new Promise<{
    filter: boolean; plusY: number; filterY: number; opacity: number; x: number; y: number; width: number; height: number;
  }[]>((resolve) => {
    const samples: { filter: boolean; plusY: number; filterY: number; opacity: number; x: number; y: number; width: number; height: number }[] = [];
    const start = performance.now();
    const sample = () => {
      const button = document.querySelector<HTMLElement>(".mobile-menu-bar__add[data-test-identity='original']");
      const plus = button?.querySelector<HTMLElement>(".mobile-menu-bar__plus");
      const filter = button?.querySelector<HTMLElement>(".mobile-menu-bar__filter");
      const icons = button?.querySelector<HTMLElement>(".mobile-menu-bar__action-icons");
      if (button && plus && filter && icons) {
        const bounds = button.getBoundingClientRect();
        samples.push({ filter: button.hasAttribute("data-gallery-filter"),
          plusY: new DOMMatrix(getComputedStyle(plus).transform).m42,
          filterY: new DOMMatrix(getComputedStyle(filter).transform).m42,
          opacity: Number(getComputedStyle(icons).opacity),
          x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
      }
      if (performance.now() - start < 1000) requestAnimationFrame(sample);
      else resolve(samples);
    };
    requestAnimationFrame(sample);
  }));
  const openingFrames = recordIcons();
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(page).toHaveURL(/\/album\/first$/);
  await expect(action).toHaveAttribute("data-gallery-filter", "true");
  await expect(action).toHaveAttribute("data-test-identity", "original");
  await expect(page.locator(".mobile-album-detail__footer[data-album-fixed] .mobile-album-detail__filter")).toHaveCount(0);
  await expect(summaryPill).toHaveCSS("opacity", "1");
  const opening = await openingFrames;
  expect(opening.some((frame) => frame.filter && frame.opacity > 0.99 && frame.plusY < -1 && frame.plusY > -19 && frame.filterY > 1 && frame.filterY < 19)).toBe(mode === "motion");
  await expect(action.locator(".mobile-menu-bar__filter svg")).toHaveCSS("width", "20px");
  await expect(action.locator(".mobile-menu-bar__filter svg")).toHaveCSS("height", "20px");
  const addMedia = page.getByRole("button", { name: "Add media", exact: true });
  const addBounds = (await addMedia.boundingBox())!;
  const filterBounds = (await action.boundingBox())!;
  expect(addBounds.height).toBe(40);
  expect(filterBounds.height).toBe(addBounds.height);
  expect(filterBounds.y).toBeCloseTo(addBounds.y, 0);
  expect(filterBounds.x - addBounds.x - addBounds.width).toBeGreaterThanOrEqual(23);
  const picker = page.waitForEvent("filechooser");
  await addMedia.click();
  expect((await picker).isMultiple()).toBe(true);
  await action.click();
  await expect(action).toHaveAccessibleName("Media filter: Videos. Activate to show Images.");
  await action.click();
  await expect(action).toHaveAccessibleName("Media filter: Images. Activate to show All.");
  await action.click();
  await expect(action).toHaveAccessibleName("Media filter: All. Activate to show Videos.");
  const recordFilterSlide = (button: Locator, iconSelector: string) => button.evaluate((element, selector) =>
    new Promise<{ x: number; y: number; visible: boolean; opaque: boolean; icon: string;
      pillRight: number; headingRight?: number; labelMoving: boolean }[]>((resolve) => {
      const footer = document.querySelector(".mobile-album-detail__footer");
      const primary = footer?.querySelector("button.mobile-album-detail__add");
      const galleryLabel = primary?.querySelector("[data-gallery]");
      const locationLabel = primary?.querySelector("[data-location]");
      const heading = document.querySelector(".mobile-album-date-heading");
      const readFrame = () => {
        const { x, y } = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const icon = element.querySelector(selector);
        return { x, y, visible: style.visibility === "visible", icon: icon?.innerHTML ?? "",
          opaque: style.opacity === "1" && (!icon || getComputedStyle(icon).opacity === "1"),
          pillRight: primary?.getBoundingClientRect().right ?? 0,
          headingRight: heading?.getBoundingClientRect().right,
          labelMoving: [galleryLabel, locationLabel].every((label) => {
            if (!label) return false;
            const style = getComputedStyle(label);
            return Number(style.opacity) > 0 && Number(style.opacity) < 1 && style.translate !== "none";
          }) };
      };
      const frames = [readFrame()];
      const end = performance.now() + 800;
      const sample = () => {
        frames.push(readFrame());
        if (performance.now() < end) requestAnimationFrame(sample);
        else resolve(frames);
      };
      requestAnimationFrame(sample);
    }), iconSelector);
  const verifySlide = async (samples: ReturnType<typeof recordFilterSlide>, direction: "out" | "in") => {
    const frames = await samples;
    const [first, last] = [frames[0], frames.at(-1)!];
    const [inside, outside] = direction === "out" ? [first, last] : [last, first];
    expect(inside.visible).toBe(true);
    expect(outside.visible).toBe(false);
    expect(outside.x).toBeGreaterThanOrEqual(390);
    expect(inside.icon).not.toBe("");
    expect(frames.every((frame) => frame.icon === inside.icon && frame.opaque && Math.abs(frame.y - inside.y) < 1)).toBe(true);
    expect(frames.some((frame) => frame.visible && frame.x > inside.x + 1 && frame.x < 389)).toBe(mode === "motion");
    expect(outside.pillRight - inside.pillRight).toBeGreaterThanOrEqual(filterBounds.width + 23);
    const closest = frames.reduce((min, frame) => frame.x - frame.pillRight < min.x - min.pillRight ? frame : min);
    expect(closest.x - closest.pillRight, JSON.stringify({ first, last, closest })).toBeGreaterThanOrEqual(23);
    expect(frames.every((frame) => frame.headingRight === undefined || Math.abs(frame.headingRight - frame.pillRight) < 1)).toBe(true);
    expect(frames.some((frame) => frame.pillRight > inside.pillRight + 2 && frame.pillRight < outside.pillRight - 2)).toBe(mode === "motion");
    expect(frames.some((frame) => frame.labelMoving)).toBe(mode === "motion");
  };
  const slideOut = recordFilterSlide(action, ".mobile-menu-bar__filter");
  await page.getByRole("tab", { name: "Location" }).click();
  await expect(page.getByRole("button", { name: "Request", exact: true })).toBeVisible();
  await expect(addMedia).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Media filter:/ })).toHaveCount(0);
  await verifySlide(slideOut, "out");
  const slideIn = recordFilterSlide(action, ".mobile-menu-bar__filter");
  await page.getByRole("tab", { name: "Gallery" }).click();
  await verifySlide(slideIn, "in");
  await expect(action).toHaveAttribute("data-gallery-filter", "true");
  await expect.poll(async () => Math.abs((await action.boundingBox())!.width - initialBounds!.width)).toBeLessThan(0.1);
  await expect.poll(async () => Math.abs((await action.boundingBox())!.x - initialBounds!.x)).toBeLessThan(0.1);
  const closingFrames = recordIcons();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/album\?date=2026-11-29$/);
  await expect(summaryPill).toHaveCSS("opacity", "1");
  await expect(action).toHaveAttribute("data-test-identity", "original");
  const closing = await closingFrames;
  expect(closing.some((frame) => !frame.filter && frame.opacity > 0.99 && frame.plusY < -1 && frame.plusY > -19 && frame.filterY > 1 && frame.filterY < 19)).toBe(mode === "motion");
  expect(initialBounds).not.toBeNull();
  for (const frame of [...opening, ...closing]) {
    expect(Math.abs(frame.x - initialBounds!.x), JSON.stringify({ frame, initialBounds })).toBeLessThan(1);
    expect(Math.abs(frame.y - initialBounds!.y)).toBeLessThan(1);
    expect(Math.abs(frame.width - initialBounds!.width)).toBeLessThan(1);
    expect(Math.abs(frame.height - initialBounds!.height)).toBeLessThan(1);
  }
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(action).toHaveAttribute("data-gallery-filter", "true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/album\?date=2026-11-29$/);
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(action).toHaveAttribute("data-gallery-filter", "true");
  await expect(action).toHaveAttribute("data-test-identity", "original");
  await action.click();
  await expect(action).toHaveAccessibleName("Media filter: Videos. Activate to show Images.");
  await page.goto("/album/first?direct=1");
  const directFilter = page.locator(".mobile-album-detail__footer .mobile-album-detail__filter");
  await expect(directFilter).toBeVisible();
  await expect(addMedia).toBeVisible();
  const directPicker = page.waitForEvent("filechooser");
  await addMedia.click();
  expect((await directPicker).isMultiple()).toBe(true);
  await directFilter.click();
  await expect(directFilter).toHaveAccessibleName("Media filter: Videos. Activate to show Images.");
  const directSlide = recordFilterSlide(directFilter, ".mobile-menu-bar__filter");
  await page.getByRole("tab", { name: "Location" }).click();
  await verifySlide(directSlide, "out");
});
}

test("mobile album heading fades without view transitions", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = { id: "first", name: "First album", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: false, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
    Object.defineProperty(document, "startViewTransition", { value: undefined });
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-29");
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
  await page.waitForTimeout(300);
  const fade = page.evaluate(() => new Promise<Array<{ opacity: number; top: number }>>((resolve) => {
    const deadline = performance.now() + 3000;
    const samples: Array<{ opacity: number; top: number }> = [];
    const sample = () => {
      const heading = document.querySelector<HTMLElement>('.mobile-album-date-heading[aria-hidden="true"][data-visible]');
      if (location.pathname === "/album/first" && heading) {
        samples.push({ opacity: Number(getComputedStyle(heading).opacity), top: heading.getBoundingClientRect().top });
      }
      if ((samples.length && !heading) || performance.now() >= deadline) resolve(samples);
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }));
  await page.getByRole("link", { name: "Open album First album" }).click();
  const samples = await fade;
  expect(samples.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
  expect(new Set(samples.map(({ top }) => top)).size).toBe(1);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(page).toHaveURL(/\/album\/first$/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("[data-album-heading-exit]")).toHaveCount(0);
  await expect(page.locator(".mobile-album-date-heading")).toHaveAttribute("data-visible", "true");
});

test("mobile album and place headers swap promptly in both directions", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.goto("/album");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const title = page.locator(".mobile-page-title");
  await expect(title.locator(".sr-only")).toHaveText("Album");
  await page.waitForTimeout(600);
  const toPlace = observeHeaderSwap(page, "/location", "Place");
  await nav.getByRole("link", { name: "Place" }).click();
  const placeSwap = await toPlace;
  expect(placeSwap).not.toBeNull();
  expect(placeSwap!.elapsed).toBeLessThan(150);
  await expect(title.locator(".sr-only")).toHaveText("Place");
  const toAlbum = observeHeaderSwap(page, "/album", "Album");
  await nav.getByRole("link", { name: "Album" }).click();
  const albumSwap = await toAlbum;
  expect(albumSwap).not.toBeNull();
  expect(albumSwap!.elapsed).toBeLessThan(150);
  await expect(title.locator(".sr-only")).toHaveText("Album");
});

test("mobile album headers follow the selected date and detail", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = { id: "first", name: "First album", albumDate: "2026-11-07",
    createdAt: "2026-11-07T12:00:00Z", owner, isPublic: false, previewMediaId: "cover", mediaCount: 0 };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    if (path === "/api/library/album/empty") return route.fulfill({ json: { ...album, id: "empty", previewMediaId: null } });
    if (path.endsWith("/cover/file")) return route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>' });
    return route.fulfill({ json: [] });
  });

  await page.goto("/album?date=2026-11-07");
  const header = page.locator(".mobile-shell-header");
  const november = header.getByRole("button", { name: "November 7, 2026" });
  await expect(header.locator(".mobile-page-title")).toHaveText("07, Nov 2026");
  await expect(header.locator('[data-slot="swapping-text"]')).toHaveCount(0);
  await expect(page.locator(".album-date-view__bar .album-date-view__month")).toHaveCount(0);
  await november.click();
  const picker = page.locator("dialog.album-date-sheet");
  await expect(picker).toHaveAccessibleName("Select date");
  await picker.getByRole("button", { name: /November 1st, 2026/ }).click();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(header.getByRole("button", { name: "November 1, 2026" })).toBeFocused();
  const stage = (await page.locator(".album-date-view__body").boundingBox())!;
  await page.mouse.move(stage.x + stage.width / 2, stage.y + 20);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width / 2 + 80, stage.y + 20);
  await page.mouse.up();
  const october = header.getByRole("button", { name: "October 31, 2026" });
  await expect(header.locator(".mobile-page-title")).toHaveText("31, Oct 2026");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search albums" }).fill("First");
  await expect(october).toBeVisible();
  await page.goto("/album/first");
  await expect(header.getByRole("heading", { name: "First album" })).toBeVisible();
  await expect(header.locator(".mobile-album-detail__byline")).toHaveText("Hanoi, Vietnam");
  await expect(header).not.toContainText("Alex");
  await expect(page.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true");
  await expect(header.getByRole("button", { name: "Back" })).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/album/empty");
  await expect(header.getByRole("heading", { name: "First album" })).toHaveCSS("color", "rgb(34, 34, 34)");
  await expect(header.locator(".mobile-album-detail__byline")).toHaveCSS("color", "rgb(75, 75, 75)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(header.locator(".mobile-album-detail__byline")).toHaveCSS("color", "rgb(205, 205, 205)");
});

test("mobile date changes animate the header", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.goto("/album?date=2026-11-07");
  const title = page.locator(".mobile-page-title");
  await expect(title.locator(".sr-only")).toHaveText("07, Nov 2026");
  await page.waitForTimeout(1000);
  const observeRoll = (direction: number) => title.evaluate((element, direction) => new Promise<{ from: string; to: string } | null>((resolve) => {
    const deadline = performance.now() + 5000;
    const sample = () => {
      const roller = element.querySelector<HTMLElement>("[data-date-roller]");
      const outgoing = roller?.children[1] as HTMLElement | undefined;
      const incoming = roller?.children[2] as HTMLElement | undefined;
      const oldY = outgoing && new DOMMatrix(getComputedStyle(outgoing).transform).m42;
      const newY = incoming && new DOMMatrix(getComputedStyle(incoming).transform).m42;
      if (outgoing && incoming && oldY !== undefined && newY !== undefined && oldY * direction < -0.5 && newY * direction > 0.5) {
        resolve({ from: outgoing.textContent ?? "", to: incoming.textContent ?? "" });
      }
      else if (performance.now() < deadline) requestAnimationFrame(sample);
      else resolve(null);
    };
    requestAnimationFrame(sample);
  }), direction);
  const swap = observeRoll(1);
  await page.getByRole("group", { name: "Album dates" }).getByRole("button", { name: "Sunday, November 8, 2026" }).click();
  expect(await swap).toMatchObject({ from: "7", to: "8" });
  await expect(title.locator(".sr-only")).toHaveText("08, Nov 2026");
  await expect(title.locator("[data-date-roller]")).toHaveCount(0);
  const reverse = observeRoll(-1);
  await page.getByRole("group", { name: "Album dates" }).getByRole("button", { name: "Saturday, November 7, 2026" }).click();
  expect(await reverse).toMatchObject({ from: "8", to: "7" });
  await expect(title.locator("[data-date-roller]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("group", { name: "Album dates" }).getByRole("button", { name: "Monday, November 9, 2026" }).click();
  await expect(title).toHaveText("09, Nov 2026");
  await expect(title.locator("[data-date-roller]")).toHaveCount(0);
});

test("mobile album creation opens the new album before the feed refresh finishes", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = {
    id: "new-album", name: "Weekend", albumDate: "2026-11-07", createdAt: "2026-11-29T12:00:00Z",
    owner, isPublic: true, previewMediaId: null, mediaCount: 0,
  };
  const { promise: feedRefresh, resolve: releaseFeedRefresh } = Promise.withResolvers<void>();
  let created = false;
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "false");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/library/album" && request.method() === "POST") {
      created = true;
      return route.fulfill({ status: 201, json: album });
    }
    if (path === "/api/library/album/page") {
      if (created) await feedRefresh;
      return route.fulfill({ json: { items: created ? [album] : [], hasMore: false } });
    }
    if (path === `/api/library/album/${album.id}`) return route.fulfill({ json: album });
    if (path === "/api/library/album/date-count") return route.fulfill({ json: { count: Number(created) } });
    return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
  });
  await page.goto(`/album?date=${album.albumDate}`);
  await page.getByRole("button", { name: "Add album", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New album" });
  await dialog.getByRole("textbox").fill(album.name);
  try {
    await dialog.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(`/album/${album.id}`);
    await expect(dialog).toBeHidden();
  } finally {
    releaseFeedRefresh();
  }
  await page.goBack();
  await expect(page.getByRole("link", { name: `Open album ${album.name}` })).toBeVisible();
});

test("mobile album creation keeps the date header unchanged", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.goto("/album?date=2026-11-07");
  const title = page.locator(".mobile-page-title");
  await expect(title.locator(".sr-only")).toHaveText("07, Nov 2026");
  await page.waitForTimeout(1000);
  await title.evaluate((element) => {
    const label = element.querySelector(".sr-only")!;
    const changes: string[] = [];
    (window as unknown as { titleChanges: string[] }).titleChanges = changes;
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.oldValue) changes.push(record.oldValue);
        for (const node of record.removedNodes) changes.push(node.textContent ?? "");
        for (const node of record.addedNodes) changes.push(node.textContent ?? "");
      }
    }).observe(label, { childList: true, characterData: true, characterDataOldValue: true, subtree: true });
  });
  const add = page.getByRole("button", { name: "Add album", exact: true });
  await add.click();
  await expect(page.getByRole("dialog", { name: "New album" })).toBeVisible();
  await expect(title.locator(".sr-only")).toHaveText("07, Nov 2026");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "New album" })).toBeHidden();
  await expect(add).toBeFocused();
  await expect(title.locator(".sr-only")).toHaveText("07, Nov 2026");
  await add.click();
  await expect(page.getByRole("dialog", { name: "New album" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "New album" })).toBeHidden();
  await expect(add).toBeFocused();
  await expect(title.locator(".sr-only")).toHaveText("07, Nov 2026");
  expect(await page.evaluate(() => (window as unknown as { titleChanges: string[] }).titleChanges)).toEqual([]);
});

test("mobile album header swaps text without shared-element flights", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = { id: "first", name: "First album", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: false, previewMediaId: "cover", mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      document.documentElement.dataset.albumTransitionActive = "true";
      const transition = start(update);
      void transition.finished.then(
        () => { delete document.documentElement.dataset.albumTransitionActive; },
        () => { delete document.documentElement.dataset.albumTransitionActive; },
      );
      return transition;
    };
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    if (path.endsWith("/cover/file")) return route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>' });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-29");
  const title = page.locator(".mobile-shell-header .mobile-page-title");
  const support = page.locator(".mobile-shell-header__album-support");
  await expect(title).toContainText("29, Nov 2026");
  await expect(title.locator('[data-slot="swapping-text"]')).toHaveCount(1);
  await title.evaluate((element) => { (window as unknown as { savedTitle: Element }).savedTitle = element; });
  await support.evaluate((element) => { (window as unknown as { savedSupport: Element }).savedSupport = element; });
  await page.evaluate(() => {
    const deadline = performance.now() + 10000;
    const sample = () => {
      const state = location.pathname === "/album/first" ? "entry" : "return";
      for (const [part, selector] of [["title", ".mobile-page-title"], ["support", ".mobile-shell-header__album-support"]]) {
        const incoming = document.querySelector(`${selector} [data-slot="swapping-text-in"]`);
        if (incoming && getComputedStyle(incoming).transform !== "none") {
          document.documentElement.dataset[`${state}${part}`] = "true";
        }
      }
      if (performance.now() < deadline) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const entrySwap = observeHeaderSwap(page, "/album/first", "First album");
  const entrySupport = observeHeaderSwap(page, "/album/first", "Hanoi, Vietnam", ".mobile-shell-header__album-support > span:first-child");
  await page.getByRole("link", { name: "Open album First album" }).click();
  const entryTiming = await entrySwap;
  const supportTiming = await entrySupport;
  expect(entryTiming).not.toBeNull();
  expect(entryTiming!.headingFade).toBe(true);
  expect(entryTiming!.elapsed).toBeLessThan(150);
  expect(entryTiming!.inTransition).toBe(true);
  expect(entryTiming!.oldOpacity).toBe("0");
  expect(entryTiming!.newOpacity).toBe("1");
  expect(entryTiming!.menuTransition).toBe(true);
  expect(supportTiming).not.toBeNull();
  expect(supportTiming!.elapsed).toBeLessThan(150);
  expect(supportTiming!.inTransition).toBe(true);
  await expect(title).toContainText("First album");
  expect(await title.evaluate((element) => element === (window as unknown as { savedTitle: Element }).savedTitle)).toBe(true);
  expect(await support.evaluate((element) => element === (window as unknown as { savedSupport: Element }).savedSupport)).toBe(true);
  await expect(support.locator('[data-slot="swapping-text"]')).toHaveCount(2);
  await expect(page.locator("html")).toHaveAttribute("data-entrytitle", "true");
  await expect(page.locator("html")).toHaveAttribute("data-entrysupport", "true");
  await expect(title).toHaveCSS("view-transition-name", "none");
  await expect(support).toHaveCSS("view-transition-name", "none");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", scheme);
    await expect(support).toHaveCSS("color", "rgb(224, 224, 224)");
    const gradient = await page.locator(".mobile-album-detail__cover").evaluate((element) =>
      getComputedStyle(element, "::after").backgroundImage);
    expect(gradient).toContain("0.68");
    const contrast = await page.locator(".mobile-album-detail__cover").evaluate((cover) => {
      const bounds = cover.getBoundingClientRect();
      const byline = document.querySelector(".mobile-album-detail__byline")!.getBoundingClientRect();
      const gradientHeight = parseFloat(getComputedStyle(cover, "::after").height);
      const stop = (byline.bottom - bounds.top) / gradientHeight;
      const alpha = stop <= .7 ? .68 : .68 * Math.max(0, (1 - stop) / .3);
      const linear = (value: number) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
      return (linear(224 / 255) + .05) / (linear(1 - alpha) + .05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  }
  const returnSwap = observeHeaderSwap(page, "/album", "29, Nov 2026");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  const returnTiming = await returnSwap;
  expect(returnTiming).not.toBeNull();
  expect(returnTiming!.elapsed).toBeLessThan(150);
  await expect(title).toContainText("29, Nov 2026");
  await expect(page.locator("html")).toHaveAttribute("data-returntitle", "true");
  await expect(page.locator("html")).toHaveAttribute("data-returnsupport", "true");
  expect(await title.evaluate((element) => element === (window as unknown as { savedTitle: Element }).savedTitle)).toBe(true);
  await expect(page.getByRole("button", { name: "November 29, 2026" })).toBeVisible();
});

test("mobile album preview press matches date button motion", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const album = {
    id: "first", name: "First", albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z",
    owner, isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
  };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-29");
  const date = page.getByRole("button", { name: "Sunday, November 29, 2026" });
  const preview = page.getByRole("link", { name: "Open album First" });
  await expect(preview).toBeVisible();
  await expect(date).toBeVisible();
  const previewSize = (await preview.locator(".album-date-card__preview").boundingBox())!;
  expect(previewSize.width / previewSize.height).toBeCloseTo(3 / 2, 2);
  await page.setViewportSize({ width: 320, height: 600 });
  await expect.poll(async () => {
    const size = (await preview.locator(".album-date-card__preview").boundingBox())!;
    return size.width / size.height;
  }).toBeCloseTo(3 / 2, 2);
  await page.setViewportSize({ width: 390, height: 844 });

  const timing = async (control: Locator) => {
    await control.hover();
    await page.mouse.down();
    const result = await control.evaluate((element) => {
      const animation = element.getAnimations().find((item) => item.effect instanceof KeyframeEffect
        && item.effect.getKeyframes().some((frame) => frame.scale === "0.97"));
      if (!animation || !(animation.effect instanceof KeyframeEffect)) return null;
      return { duration: animation.effect.getTiming().duration, easing: animation.effect.getTiming().easing };
    });
    await expect.poll(() => control.evaluate((element) => Number(getComputedStyle(element).scale))).toBeCloseTo(.97, 3);
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect.poll(() => control.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
    return result;
  };
  expect(await timing(preview)).toEqual(await timing(date));
  expect(await timing(preview)).toEqual({ duration: 180, easing: "ease-out" });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await preview.hover();
  await page.mouse.down();
  expect(await preview.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
  await preview.hover();
  await page.mouse.down();
  expect(await preview.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
  await page.mouse.move(1, 1);
  await page.mouse.up();
});

test("mobile album previews snap with persistent details and load more on scroll", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  const albums = ["First", "Second", "Third"].map((name, index) => ({
    id: name.toLowerCase(), name, caption: index === 0 ? "A memorable day\nwith friends." : "", albumDate: "2026-11-29",
    createdAt: `2026-11-29T${12 - index}:00:00Z`, owner, isPublic: true,
    previewMediaId: `preview-${index}`, bannerMediaId: `banner-${index}`, customPreviewMediaId: null,
    isFavorited: false, mediaCount: 1, contributors: index === 0
      ? [owner, { id: "friend", username: "Sam" }, { id: "friend", username: "Sam" }, { id: "friend-2", username: "Jamie" }]
      : [owner],
  }));
  const pageRequests: string[] = [];
  let update: Record<string, unknown> | undefined;
  const favoriteRequests: string[] = [];
  let releaseFavorite: (() => void) | undefined;
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") {
      pageRequests.push(url.search);
      return route.fulfill({ json: url.searchParams.has("cursor")
        ? { items: albums.slice(2), hasMore: false }
        : { items: albums.slice(0, 2), nextCursor: "next", hasMore: true } });
    }
    if (url.pathname === "/api/library/album/first") {
      if (route.request().method() === "PUT") update = route.request().postDataJSON();
      return route.fulfill({ json: albums[0] });
    }
    if (/^\/api\/library\/album\/(first|second)\/favorite$/.test(url.pathname)) {
      const album = albums.find((item) => url.pathname.includes(`/${item.id}/`))!;
      if (favoriteRequests.length < 2) await new Promise<void>((resolve) => { releaseFavorite = resolve; });
      album.isFavorited = route.request().method() === "POST";
      favoriteRequests.push(`${album.id}:${route.request().method()}`);
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/library/album/first/media") return route.fulfill({ json: {
      offset: 0, total: 1, items: [{ id: "photo", originalFilename: "photo.jpg", mediaKind: "image" }],
    } });
    if (url.pathname.includes("preview")) return route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="teal"/></svg>' });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-29");
  const heading = page.locator(".mobile-album-date-heading");
  await expect(heading).toHaveAttribute("data-visible", "true");
  await expect(heading).toContainText("First");
  await expect(page.locator("[data-album-index='0'] .album-date-card__caption")).toHaveText("A memorable day\nwith friends.");
  await expect(page.locator("[data-album-index='1'] .album-date-card__caption")).toHaveText("No caption yet.");
  await expect(page.getByRole("region", { name: "Contributors" })).toHaveCount(0);
  await expect(page.locator("[data-album-index='0']").getByRole("button", { name: "Show more" })).toHaveCount(0);
  expect(pageRequests.every((query) => !query.includes("cursor="))).toBe(true);
  const cards = page.locator(".album-date-view__queue [data-album-index] .album-date-card--compact");
  await expect(cards).toHaveCount(2);
  const size = await cards.first().locator(".album-date-card__preview").boundingBox();
  expect(size!.width / size!.height).toBeCloseTo(3 / 2, 2);
  await expect(cards.first()).toHaveCSS("padding", "0px");
  await expect(cards.first()).toHaveCSS("border-top-width", "0px");
  await expect(cards.first()).toHaveCSS("box-shadow", "none");
  await expect(cards.first().locator("img")).toHaveCSS("touch-action", "pinch-zoom");
  const viewport = page.locator(".album-date-view__viewport");
  const addBox = (await page.getByRole("button", { name: "Add album" }).boundingBox())!;
  await expect(viewport).toHaveCSS("scroll-snap-type", "y mandatory");
  const firstItem = page.locator("[data-album-index='0']");
  const secondItem = page.locator("[data-album-index='1']");
  const firstBounds = (await firstItem.boundingBox())!;
  const secondBounds = (await secondItem.boundingBox())!;
  const viewportBox = (await viewport.boundingBox())!;
  expect(secondBounds.y).toBeGreaterThanOrEqual(viewportBox.y + viewportBox.height - 1);
  expect(firstBounds.y + firstBounds.height).toBeLessThanOrEqual(secondBounds.y + 1);
  expect((await firstItem.locator(".album-date-card__caption").boundingBox())!.y).toBeLessThan(addBox.y);
  await expect(page.getByRole("button", { name: "November 29, 2026", exact: true })).toBeVisible();
  const firstPreview = (await cards.first().locator("img").boundingBox())!;
  await page.mouse.move(firstPreview.x + firstPreview.width / 2, firstPreview.y + firstPreview.height / 2);
  await page.mouse.down();
  await page.mouse.move(firstPreview.x + firstPreview.width / 2, firstPreview.y + firstPreview.height / 2 - 80, { steps: 6 });
  await page.mouse.up();
  await expect(heading).toContainText("Second");
  const secondPreview = (await cards.nth(1).locator("img").boundingBox())!;
  await page.mouse.move(secondPreview.x + secondPreview.width / 2, secondPreview.y + secondPreview.height / 2);
  await page.mouse.down();
  await page.mouse.move(secondPreview.x + secondPreview.width / 2, secondPreview.y + secondPreview.height / 2 + 80, { steps: 6 });
  await page.mouse.up();
  await expect(heading).toContainText("First");
  expect(favoriteRequests).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Add album" })).toBeVisible();
  const pill = heading.locator(".album-date-card__heading");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    await expect(pill).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(pill).toHaveCSS("border-right-width", "0px");
  }
  await expect(pill).toHaveCSS("border-top-left-radius", "999px");
  const favorite = heading.locator(".mobile-album-date-heading__favorite-button");
  await expect(favorite).toHaveAccessibleName("Add to favorites");
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await expect(firstItem.getByRole("button", { name: "Add to favorites" })).toHaveCount(0);
  const pillBox = (await pill.boundingBox())!;
  const heartBox = (await heading.locator(".mobile-album-date-heading__favorite").boundingBox())!;
  expect(heartBox.x + heartBox.width).toBeGreaterThan(pillBox.x + pillBox.width - 40);
  await page.mouse.click(pillBox.x + 60, pillBox.y + pillBox.height / 2);
  await expect(favorite).toHaveAttribute("aria-busy", "true");
  await expect(heading.locator(".mobile-album-date-heading__favorite .spinner__wheel")).toHaveCSS("color", "rgb(34, 34, 34)");
  await expect.poll(() => Boolean(releaseFavorite)).toBe(true);
  releaseFavorite!();
  releaseFavorite = undefined;
  await expect.poll(() => favoriteRequests).toEqual(["first:POST"]);
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(favorite).toHaveAccessibleName("Remove from favorites");
  expect(await pill.evaluate((element) => getComputedStyle(element, "::before").backgroundImage))
    .toBe("linear-gradient(to right, rgb(255, 255, 255) 40%, rgb(245, 197, 201) 100%)");
  expect(await pill.evaluate((element) => getComputedStyle(element, "::before").maskPosition)).toBe("100% 0px");
  await page.mouse.click(heartBox.x + heartBox.width / 2, heartBox.y + heartBox.height / 2);
  await expect(favorite).toHaveAttribute("aria-busy", "true");
  await expect(heading.locator(".mobile-album-date-heading__favorite .spinner__wheel")).toHaveCSS("color", "rgb(199, 36, 54)");
  await expect.poll(() => Boolean(releaseFavorite)).toBe(true);
  releaseFavorite!();
  releaseFavorite = undefined;
  await expect.poll(() => favoriteRequests).toEqual(["first:POST", "first:DELETE"]);
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  expect(await pill.evaluate((element) => getComputedStyle(element, "::before").maskPosition)).toBe("0% 0px");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const reveal = await pill.evaluate(async (element) => {
    const root = document.documentElement;
    const previousMotion = root.dataset.motion;
    root.dataset.motion = "on";
    getComputedStyle(element, "::before").maskPosition;
    const sample = async (favorited: boolean) => {
      element.toggleAttribute("data-favorited", favorited);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const animation = element.getAnimations({ subtree: true }).find((item) => item instanceof CSSTransition && item.transitionProperty.includes("mask-position"));
      if (!animation) throw new Error("Favorite gradient transition did not start");
      animation.pause();
      const frames: string[] = [];
      for (const time of [0, 160, 320]) {
        animation.currentTime = time;
        frames.push(getComputedStyle(element, "::before").maskPosition);
      }
      animation.finish();
      return frames;
    };
    const adding = await sample(true);
    const removing = await sample(false);
    root.dataset.motion = "off";
    element.setAttribute("data-favorited", "");
    const motionOff = getComputedStyle(element, "::before").transitionDuration;
    element.removeAttribute("data-favorited");
    if (previousMotion === undefined) delete root.dataset.motion;
    else root.dataset.motion = previousMotion;
    return { adding, removing, motionOff };
  });
  expect(reveal.adding[0]).toBe("0% 0px");
  expect(reveal.adding[1]).toMatch(/^[\d.]+% 0px$/);
  expect(reveal.adding[2]).toBe("100% 0px");
  expect(reveal.removing[0]).toBe("100% 0px");
  expect(reveal.removing[1]).toMatch(/^[\d.]+% 0px$/);
  expect(reveal.removing[2]).toBe("0% 0px");
  for (const midpoint of [reveal.adding[1], reveal.removing[1]]) {
    const position = Number(midpoint.match(/([\d.]+)%/)?.[1]);
    expect(position).toBeGreaterThan(0);
    expect(position).toBeLessThan(100);
  }
  expect(reveal.motionOff).toBe("0s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await pill.evaluate((element) => getComputedStyle(element, "::before").transitionDuration)).toBe("0s");
  await favorite.focus();
  await page.keyboard.press("Space");
  await expect.poll(() => favoriteRequests).toEqual(["first:POST", "first:DELETE", "first:POST"]);
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Add album" })).toBeVisible();
  const firstCaption = (await firstItem.locator(".album-date-card__caption").boundingBox())!;
  expect(firstCaption.y + firstCaption.height).toBeLessThan(firstPreview.y);
  const previewToPill = pillBox.y - firstPreview.y - firstPreview.height;
  expect(previewToPill).toBeGreaterThanOrEqual(0);
  expect(previewToPill).toBeLessThanOrEqual(24);
  await page.getByRole("button", { name: "Add album" }).waitFor();
  await secondItem.evaluate((element) => element.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(heading).toHaveAttribute("data-visible", "true");
  await expect(heading).toContainText("Second");
  await expect(heading.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  await heading.getByRole("button", { name: "Add to favorites" }).click();
  await expect.poll(() => favoriteRequests).toEqual(["first:POST", "first:DELETE", "first:POST", "second:POST"]);
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2)).toHaveRole("link");
  await viewport.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const lastCard = (await cards.nth(2).boundingBox())!;
  expect(lastCard.y + lastCard.height).toBeLessThanOrEqual(addBox.y);
  await cards.first().scrollIntoViewIfNeeded();
  await expect(heading).toContainText("First");
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("link", { name: "Open album First" }).click();
  await expect(page).toHaveURL(/\/album\/first$/);
  await expect(favorite).toHaveAttribute("inert", "");
  await expect.poll(() => pill.evaluate((element) => getComputedStyle(element, "::before").maskPosition)).toBe("0% 0px");
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("tab").first()).toHaveText("Gallery");
  await expect(page.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "About" })).toHaveCount(0);
  await expect(page.locator(".mobile-album-detail__cover")).toHaveCount(0);
  await expect(page.getByRole("tabpanel", { name: "Gallery" }).getByRole("button", { name: "photo.jpg" })).toBeVisible();
  const header = (await page.locator(".mobile-shell-header").boundingBox())!;
  const sheet = (await page.locator(".mobile-album-detail__card").boundingBox())!;
  expect(sheet.y).toBeCloseTo(header.y + header.height);
  await page.getByRole("tab", { name: "Location" }).click();
  await expect(page.getByRole("tabpanel", { name: "Location" })).toBeEmpty();
  await page.getByRole("tab", { name: "Gallery" }).click();
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add media" }).click();
  expect((await picker).isMultiple()).toBe(true);
  await page.getByRole("button", { name: "Edit album" }).click();
  const form = page.getByRole("dialog", { name: "Edit album" });
  await expect(form.getByText("Banner image")).toHaveCount(0);
  await expect(form.getByText("Preview image")).toBeVisible();
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => update).toMatchObject({ previewMediaId: null });
  expect(update).not.toHaveProperty("banner");
  await page.goBack();
  await expect(page).toHaveURL(/\/album\?date=2026-11-29/);
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => pill.evaluate((element) => getComputedStyle(element, "::before").maskPosition)).toBe("100% 0px");
  expect(favoriteRequests).toEqual(["first:POST", "first:DELETE", "first:POST", "second:POST"]);
});

test("mobile album pill owner avatar has equal insets and shows the name on hover, focus and touch", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "light" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  const album = {
    id: "first", name: "First", albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z",
    owner, isPublic: true, isFavorited: false, mediaCount: 0,
    contributors: [owner, { id: "friend", username: "Sam" }, { id: "friend-2", username: "Jamie" }],
  };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [album], hasMore: false } : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const heading = page.locator(".mobile-album-date-heading");
  const trigger = heading.getByRole("button", { name: "Alex" });
  const favorite = heading.getByRole("button", { name: "Add to favorites" });
  const avatar = trigger.locator(".user-avatar");
  const tooltip = page.getByRole("tooltip");
  await expect(avatar).toBeVisible();
  await expect.poll(async () => {
    const pill = (await heading.locator(".album-date-card__heading").boundingBox())!;
    const box = (await avatar.boundingBox())!;
    return [box.x - pill.x, box.y - pill.y, pill.y + pill.height - box.y - box.height].map(Math.round);
  }).toEqual([4, 4, 4]);
  await expect(page.getByRole("region", { name: "Contributors" })).toHaveCount(0);
  await trigger.hover();
  await expect(tooltip).toHaveText("Alex");
  await page.mouse.move(1, 1);
  await expect(tooltip).toHaveCount(0);
  await favorite.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(trigger).toBeFocused();
  await expect(tooltip).toHaveText("Alex");
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const tap = async (x: number, y: number) => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const box = (await avatar.boundingBox())!;
  await tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tooltip).toHaveText("Alex");
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await tap(1, 1);
  await expect(tooltip).toHaveCount(0);
  await touch.detach();
});

test.describe("mobile contributor avatars", () => {
  test.use({ hasTouch: true });

  test("saved contributor avatars do not flash when changing albums", async ({ page }) => {
    test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
    const owner = { id: "viewer", username: "Alex", avatarSeed: "owner", role: "user", status: "active" };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    const albums = ["first", "second"].map((id, index) => ({
      id, name: id, caption: "", albumDate: "2026-11-29",
      createdAt: `2026-11-29T${12 - index}:00:00Z`, owner,
      contributors: [{ id: "friend", username: "Sam", avatarSeed: `friend-${index}` }],
      isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
    }));
    let releaseAvatar: (() => void) | undefined;
    await page.route("https://api.dicebear.com/**", async (route) => {
      if (new URL(route.request().url()).searchParams.get("seed") === "friend-1") {
        await new Promise<void>((resolve) => { releaseAvatar = resolve; });
      }
      await route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="red"/></svg>',
      });
    });
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
      json: new URL(route.request().url()).pathname === "/api/library/album/page"
        ? { items: albums, hasMore: false } : [],
    }));
    await page.goto("/album?date=2026-11-29");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
    const first = page.locator("[data-album-index='0']");
    const second = page.locator("[data-album-index='1']");
    const pending = second.locator(".album-date-card__mobile-contributors .user-avatar__image").nth(1);
    await expect(pending).toHaveAttribute("data-image-state", "loading");
    await expect(pending).toHaveCSS("animation-name", "none");
    await expect.poll(() => Boolean(releaseAvatar)).toBe(true);
    releaseAvatar!();
    for (const item of [first, second]) {
      const images = item.locator(".album-date-card__mobile-contributors .user-avatar__image");
      await expect(images).toHaveCount(2);
      for (const image of await images.all()) {
        await expect(image).toHaveAttribute("data-image-state", "loaded");
        await expect(image).toHaveCSS("animation-name", "none");
      }
    }
    await first.locator(".album-date-card__caption").hover();
    await page.mouse.wheel(0, 120);
    await expect(page.locator(".mobile-album-date-heading")).toContainText("second");
    await expect(second.locator(".album-date-card__mobile-contributors")).toBeInViewport();
    await expect(second.locator(".album-date-card__mobile-contributors .user-avatar__image").first())
      .toHaveCSS("opacity", "1");
  });

  test("show labeled circular avatars and touch tooltips above the description", async ({ page }) => {
    test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
    await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    })), owner);
    const album = {
      id: "first", name: "First", caption: "", albumDate: "2026-11-29",
      createdAt: "2026-11-29T12:00:00Z", owner,
      contributors: [owner, { id: "friend", username: "Sam" }, { id: "friend", username: "Sam" },
        { id: "friend-2", username: "Jamie" }],
      isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
    };
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
      json: new URL(route.request().url()).pathname === "/api/library/album/page"
        ? { items: [album], hasMore: false } : [],
    }));
    await page.goto("/album?date=2026-11-29");
    const item = page.locator("[data-album-index='0']");
    const group = item.getByRole("group", { name: "Contributors" });
    const heading = item.getByRole("heading", { name: "Contributors" });
    const description = item.getByRole("heading", { name: "Description" });
    const buttons = group.getByRole("button");
    await expect(buttons).toHaveCount(3);
    await expect(buttons.nth(0)).toHaveAccessibleName("Alex");
    await expect(buttons.nth(1)).toHaveAccessibleName("Sam");
    await expect(heading).toHaveCSS("font-size", await description.evaluate((element) => getComputedStyle(element).fontSize));
    const avatar = buttons.first().locator(".user-avatar");
    await expect(avatar).toHaveCSS("border-radius", "50%");
    expect((await buttons.first().boundingBox())!.width).toBeGreaterThanOrEqual(48);
    const firstAvatar = (await avatar.boundingBox())!;
    const secondAvatar = (await buttons.nth(1).locator(".user-avatar").boundingBox())!;
    expect(firstAvatar.width).toBeCloseTo(40, 0);
    expect(firstAvatar.x).toBeCloseTo((await heading.boundingBox())!.x, 0);
    expect(firstAvatar.x + firstAvatar.width - secondAvatar.x).toBeCloseTo(12, 0);
    expect((await description.boundingBox())!.y - ((await buttons.first().boundingBox())!.y + 48)).toBeGreaterThanOrEqual(16);
    await page.evaluate(() => { document.documentElement.dataset.mobileTheme = "dark"; });
    await expect(avatar).not.toHaveCSS("border-top-color", "rgb(255, 255, 255)");
    await page.evaluate(() => { document.documentElement.dataset.mobileTheme = "light"; });
    await expect(avatar).toHaveCSS("border-top-color", "rgb(255, 255, 255)");
    await buttons.nth(1).tap();
    await expect(page.getByRole("tooltip")).toHaveText("Sam");
    await buttons.nth(1).tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await buttons.nth(1).tap();
    await expect(page.getByRole("tooltip")).toHaveText("Sam");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await buttons.nth(2).tap();
    await expect(page.getByRole("tooltip")).toHaveText("Jamie");
    await page.keyboard.press("Escape");
    await buttons.nth(0).focus();
    await expect(page.getByRole("tooltip")).toHaveText("Alex");
  });
});

test("mobile album caption uses available space and shrinks its preview", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const album = { id: "first", name: "First", caption: "A long caption with more to read. ".repeat(100),
    albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z", owner,
    contributors: [{ id: "contributor", username: "Jamie" }],
    isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0 };
  const shortAlbum = { ...album, id: "second", name: "Second", caption: "Short caption" };
  shortAlbum.owner = { id: "other", username: "Sam", role: "user", status: "active" };
  shortAlbum.contributors = [];
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [album, shortAlbum], hasMore: false } : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const item = page.locator("[data-album-index='0']");
  const caption = item.locator(".album-date-card__caption");
  const preview = item.locator(".album-date-card__mobile-preview");
  const toggle = item.getByRole("button", { name: "Show more" });
  const toggleLabelBottom = (button: HTMLElement) => {
    const label = document.createRange();
    label.selectNodeContents(button);
    return label.getBoundingClientRect().bottom;
  };
  const previewGap = await toggle.evaluate((button) => {
    const preview = button.closest("[data-album-index]")!.querySelector(".album-date-card__mobile-preview")!;
    const label = document.createRange();
    label.selectNodeContents(button);
    return preview.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
  });
  expect(previewGap).toBeGreaterThanOrEqual(0);
  expect(previewGap).toBeLessThanOrEqual(20);
  await expect(toggle).toHaveCSS("font-size", "15.75px");
  await expect(toggle).toHaveCSS("min-height", "48px");
  const lineHeight = await caption.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
  expect(lineHeight).toBeLessThan(18);
  const editCaption = item.getByRole("button", { name: "Description" });
  await expect(editCaption).toBeVisible();
  await expect(editCaption).toHaveAccessibleDescription("Edit caption");
  await expect(page.locator("[data-album-index='1']").getByRole("button", { name: "Description" })).toHaveCount(0);
  const descriptionLayout = (index: number) => page.locator(`[data-album-index='${index}']`).evaluate((element) => {
    const heading = element.querySelector(".album-date-card__caption-section h3")!;
    const caption = element.querySelector(".album-date-card__caption")!;
    const headingBounds = heading.getBoundingClientRect();
    return {
      headingHeight: headingBounds.height,
      captionOffset: caption.getBoundingClientRect().top - headingBounds.top,
    };
  });
  expect(await descriptionLayout(0)).toEqual(await descriptionLayout(1));
  const visiblePositions = (index: number) => page.locator(`[data-album-index='${index}']`).evaluate((element) => {
    const section = element.querySelector(".album-date-card__caption-section")!.getBoundingClientRect();
    const heading = element.querySelector(".album-date-card__caption-section h3")!;
    const caption = element.querySelector(".album-date-card__caption")!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(heading.querySelector("button")?.firstChild ?? heading.firstChild!);
    const text = range.getBoundingClientRect();
    return { textInset: text.left - caption.left,
      textOffset: text.top - section.top };
  });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const editablePositions = await visiblePositions(0);
    const staticPositions = await visiblePositions(1);
    expect(editablePositions.textInset).toBeCloseTo(0, 0);
    expect(editablePositions.textOffset).toBeCloseTo(staticPositions.textOffset, 0);
  }
  const captionTypography = await caption.evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight,
      lineHeight: style.lineHeight, letterSpacing: style.letterSpacing };
  });
  await editCaption.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const editor = item.getByRole("textbox", { name: "Description" });
  expect(await editor.evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight,
      lineHeight: style.lineHeight, letterSpacing: style.letterSpacing };
  })).toEqual(captionTypography);
  await expect(editor).toHaveAttribute("placeholder", "Write something...");
  await expect(editor).toBeFocused();
  await expect(editor).toHaveCSS("outline-style", "none");
  await expect(editor).toHaveCSS("box-shadow", "none");
  await expect(preview).toHaveAttribute("inert", "");
  const saveButton = page.getByRole("button", { name: "Save caption" });
  await expect(item.getByText("Save caption")).toHaveCount(0);
  await expect(saveButton).toHaveAttribute("data-caption-save", "true");
  await expect(saveButton.locator(".mobile-menu-bar__save")).toHaveCSS("opacity", "1");
  await editor.fill("Updated description");
  const saveRequest = page.waitForRequest((request) =>
    request.method() === "PUT" && new URL(request.url()).pathname === "/api/library/album/first/caption");
  await saveButton.click();
  expect((await saveRequest).postDataJSON()).toEqual({ caption: "Updated description" });
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add album" })).toBeVisible();
  await expect.poll(async () => (await preview.boundingBox())!.height)
    .toBeCloseTo((await page.locator("[data-album-index='1'] .album-date-card__mobile-preview").boundingBox())!.height, 0);
  await expect(toggle).toBeVisible();
  await expect(caption).toHaveCSS("mask-image", /linear-gradient/);
  await expect(page.locator("[data-album-index='1'] .album-date-card__caption")).toHaveCSS("mask-image", "none");
  const headingBox = (await item.locator(".album-date-card__caption-section h3").boundingBox())!;
  const captionBox = (await caption.boundingBox())!;
  const toggleBox = (await toggle.boundingBox())!;
  const collapsedLabelInset = toggleBox.y + toggleBox.height - await toggle.evaluate(toggleLabelBottom);
  const sectionBox = (await item.locator(".album-date-card__caption-section").boundingBox())!;
  expect(headingBox.x - sectionBox.x).toBeCloseTo(8, 0);
  expect(captionBox.x).toBeCloseTo(headingBox.x, 0);
  expect(toggleBox.x).toBeCloseTo(headingBox.x, 0);
  expect(captionBox.y - headingBox.y - headingBox.height).toBeGreaterThanOrEqual(12);
  expect(toggleBox.y - captionBox.y - captionBox.height).toBeGreaterThanOrEqual(4);
  const initial = await caption.evaluate((element) => ({
    height: element.clientHeight,
    lineHeight: parseFloat(getComputedStyle(element).lineHeight),
  }));
  expect(initial.height).toBeGreaterThanOrEqual(initial.lineHeight * 6);
  const initialPreviewHeight = (await preview.boundingBox())!.height;
  const shortPreview = page.locator("[data-album-index='1'] .album-date-card__mobile-preview");
  expect((await shortPreview.boundingBox())!.height).toBeCloseTo(initialPreviewHeight, 0);
  const samples = page.evaluate(() => new Promise<Array<{ height: number; opacity: number; caption: number }>>((resolve) => {
    const preview = document.querySelector<HTMLElement>("[data-album-index='0'] .album-date-card__mobile-preview")!;
    const caption = document.querySelector<HTMLElement>("[data-album-index='0'] .album-date-card__caption")!;
    const start = performance.now();
    const values: Array<{ height: number; opacity: number; caption: number }> = [];
    const sample = () => {
      values.push({ height: preview.getBoundingClientRect().height, opacity: Number(getComputedStyle(preview).opacity),
        caption: caption.clientHeight });
      if (performance.now() - start < 600) requestAnimationFrame(sample);
      else resolve(values);
    };
    requestAnimationFrame(sample);
  }));
  await toggle.click();
  const values = await samples;
  expect(values.some((value) => value.height < initialPreviewHeight * 0.8
    && value.height > initialPreviewHeight * 0.2 && value.caption > initial.height && value.opacity > 0.95)).toBe(true);
  expect(values.filter((value) => value.opacity < 0.95)
    .every((value) => value.height <= initialPreviewHeight * 0.12)).toBe(true);
  await expect(preview).toHaveCSS("opacity", "0");
  await expect(preview).toHaveAttribute("inert", "");
  await expect(caption).toHaveCSS("mask-image", /linear-gradient/);
  await expect(caption).toHaveCSS("line-height", `${lineHeight}px`);
  const expandedToggle = item.getByRole("button", { name: "Show less" });
  const expandedToggleBox = (await expandedToggle.boundingBox())!;
  expect(expandedToggleBox.x).toBeCloseTo(toggleBox.x, 0);
  expect(expandedToggleBox.y + expandedToggleBox.height - await expandedToggle.evaluate(toggleLabelBottom))
    .toBeCloseTo(collapsedLabelInset, 0);
  const reverseSamples = page.evaluate(() => new Promise<Array<{ height: number; opacity: number; caption: number }>>((resolve) => {
    const preview = document.querySelector<HTMLElement>("[data-album-index='0'] .album-date-card__mobile-preview")!;
    const caption = document.querySelector<HTMLElement>("[data-album-index='0'] .album-date-card__caption")!;
    const start = performance.now();
    const values: Array<{ height: number; opacity: number; caption: number }> = [];
    const sample = () => {
      values.push({ height: preview.getBoundingClientRect().height, opacity: Number(getComputedStyle(preview).opacity),
        caption: caption.clientHeight });
      if (performance.now() - start < 600) requestAnimationFrame(sample);
      else resolve(values);
    };
    requestAnimationFrame(sample);
  }));
  await item.getByRole("button", { name: "Show less" }).click();
  const reverse = await reverseSamples;
  expect(reverse.some((value) => value.height > initialPreviewHeight * 0.2
    && value.height < initialPreviewHeight * 0.8 && value.caption > initial.height && value.opacity > 0.95)).toBe(true);
  expect(reverse.filter((value) => value.opacity < 0.95)
    .every((value) => value.height <= initialPreviewHeight * 0.12)).toBe(true);
  await expect(preview).not.toHaveAttribute("inert");
  await expect.poll(async () => (await preview.boundingBox())!.height).toBeGreaterThan(initialPreviewHeight - 2);
});

test("mobile inline caption edit cancels without saving", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const album = { id: "first", name: "First", caption: "", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, contributors: [],
    isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0 };
  let saves = 0;
  let failSave = false;
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    if (route.request().method() === "PUT") {
      saves++;
      if (failSave) return route.fulfill({ status: 500, json: { detail: "Caption save failed" } });
    }
    return route.fulfill({ json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [album], hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-29");
  const item = page.locator("[data-album-index='0']");
  const edit = item.getByRole("button", { name: "Description" });
  const preview = item.locator(".album-date-card__mobile-preview");
  const editor = item.getByRole("textbox", { name: "Description" });
  const initialHeight = (await preview.boundingBox())!.height;
  const samples = page.evaluate(() => new Promise<number[]>((resolve) => {
    const preview = document.querySelector<HTMLElement>("[data-album-index='0'] .album-date-card__mobile-preview")!;
    const heights: number[] = [];
    const start = performance.now();
    const sample = () => {
      heights.push(preview.getBoundingClientRect().height);
      if (performance.now() - start < 500) requestAnimationFrame(sample);
      else resolve(heights);
    };
    requestAnimationFrame(sample);
  }));
  const iconSamples = page.evaluate(() => new Promise<Array<{ plus: number; save: number }>>((resolve) => {
    const plus = document.querySelector<HTMLElement>(".mobile-menu-bar__plus")!;
    const save = document.querySelector<HTMLElement>(".mobile-menu-bar__save")!;
    const values: Array<{ plus: number; save: number }> = [];
    const start = performance.now();
    const sample = () => {
      values.push({ plus: Number(getComputedStyle(plus).opacity), save: Number(getComputedStyle(save).opacity) });
      if (performance.now() - start < 400) requestAnimationFrame(sample);
      else resolve(values);
    };
    requestAnimationFrame(sample);
  }));
  await edit.click();
  await expect(editor).toHaveValue("");
  const saveButton = page.getByRole("button", { name: "Save caption" });
  await expect(saveButton.locator(".mobile-menu-bar__save")).toHaveCSS("transition-duration", "0.18s, 0.18s");
  await expect(editor).toHaveAttribute("placeholder", "Write something...");
  await expect.poll(async () => (await preview.boundingBox())!.height).toBeLessThan(1);
  expect((await samples).some((height) => height > initialHeight * 0.2 && height < initialHeight * 0.8)).toBe(true);
  expect((await iconSamples).some(({ plus, save }) => plus > 0 && plus < 1 && save > 0 && save < 1)).toBe(true);
  await editor.fill("Discard this");
  await edit.click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add album" })).toBeVisible();
  await expect.poll(async () => (await preview.boundingBox())!.height).toBeGreaterThan(initialHeight - 2);
  await edit.click();
  await expect(editor).toHaveValue("");
  await editor.fill("Discard this too");
  await page.locator(".mobile-album-date-heading").getByRole("button", { name: "Alex" }).click();
  await expect(editor).toHaveCount(0);
  await expect(item.locator(".album-date-card__caption")).toHaveText("No caption yet.");
  expect(saves).toBe(0);
  await edit.click();
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(edit).toBeFocused();
  failSave = true;
  await edit.click();
  await editor.fill("Keep this draft");
  await saveButton.click();
  await expect(editor).toHaveValue("Keep this draft");
  await expect(page.getByText("Caption save failed")).toBeVisible();
  expect(saves).toBe(1);
  await edit.click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await edit.click();
  await expect(preview).toHaveCSS("transition-duration", "0s");
  await expect(saveButton.locator(".mobile-menu-bar__save")).toHaveCSS("transition-duration", "0s");
  await expect.poll(async () => (await preview.boundingBox())!.height).toBeLessThan(1);
});

test("mobile album snap clips long captions and supports pointer drags on a short screen", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  const albums = ["First", "Second"].map((name, index) => ({
    id: name.toLowerCase(), name, caption: index === 0 ? "Long caption. ".repeat(200) : "",
    albumDate: "2026-11-29", createdAt: `2026-11-29T${12 - index}:00:00Z`, owner,
    isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page"
      ? { items: albums, hasMore: false } : path === "/api/library/album/second" ? albums[1] : [] });
  });
  await page.goto("/album?date=2026-11-29");
  const caption = page.locator("[data-album-index='0']").getByRole("region", { name: "Description" });
  const viewport = page.locator(".album-date-view__viewport");
  const heading = page.locator(".mobile-album-date-heading");
  await expect(caption).toBeVisible();
  const bounds = await caption.evaluate((element) => ({
    top: element.getBoundingClientRect().top, bottom: element.getBoundingClientRect().bottom,
    clientHeight: element.clientHeight, scrollHeight: element.scrollHeight,
  }));
  expect(bounds.clientHeight).toBeGreaterThan(0);
  expect(bounds.scrollHeight).toBeGreaterThan(bounds.clientHeight);
  expect(bounds.bottom).toBeLessThanOrEqual((await heading.boundingBox())!.y);
  expect(await caption.textContent()).toBe(albums[0].caption.trim());
  expect(await caption.evaluate((element) => {
    const style = getComputedStyle(element);
    return { overflow: style.overflow, lineClamp: style.webkitLineClamp };
  })).toEqual({ overflow: "hidden", lineClamp: "none" });
  await expect(caption).not.toHaveAttribute("tabindex");
  const toggle = page.locator("[data-album-index='0'] .album-date-card__caption-toggle");
  await expect(toggle).toHaveText("Show more");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await caption.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(caption).toHaveAttribute("tabindex", "0");
  await caption.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(caption).not.toHaveAttribute("tabindex");
  await toggle.click();
  await expect(toggle).toHaveText("Show less");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(caption).toHaveAttribute("tabindex", "0");
  expect(await caption.evaluate((element) => element.clientHeight)).toBeGreaterThan(bounds.clientHeight);
  await expect(page.locator("[data-album-index='0'] .album-date-card__mobile-preview")).toHaveAttribute("inert", "");
  await caption.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await caption.evaluate((element) => element.scrollTop + element.clientHeight))
    .toBeGreaterThanOrEqual(await caption.evaluate((element) => element.scrollHeight - 1));
  await expect(caption).toHaveCSS("mask-image", "none");
  await caption.evaluate((element) => { element.scrollTop = 0; });
  await caption.focus();
  await page.keyboard.press("ArrowDown");
  await expect(heading).toContainText("First");
  await expect.poll(() => caption.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await toggle.click();
  await expect(toggle).toHaveText("Show more");
  await expect.poll(() => caption.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(caption).not.toHaveAttribute("tabindex");
  await expect(page.locator("[data-album-index='0'] .album-date-card__mobile-preview")).not.toHaveAttribute("inert");
  const preview = (await page.locator("[data-album-index='0'] .album-date-card__preview").boundingBox())!;
  expect(preview.height).toBeGreaterThan(80);
  expect(preview.y).toBeGreaterThanOrEqual(bounds.bottom);
  const shortPreview = (await page.locator("[data-album-index='1'] .album-date-card__preview").boundingBox())!;
  expect(shortPreview.height).toBeCloseTo(preview.height, 0);
  const drag = async (target: Locator, dy: number) => {
    const box = (await target.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag(page.locator("[data-album-index='0'] .album-date-card__preview"), -80);
  await expect(heading).toContainText("Second");
  await drag(page.locator("[data-album-index='1'] .album-date-card__preview"), 80);
  await expect(heading).toContainText("First");
  const pen = await page.context().newCDPSession(page);
  const penSwipe = async (target: Locator, dy: number) => {
    const box = (await target.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await pen.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1, pointerType: "pen" });
    await pen.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: y + Math.sign(dy) * 16, button: "left", buttons: 1, pointerType: "pen" });
    await pen.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: y + dy, button: "left", buttons: 1, pointerType: "pen" });
    await pen.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y: y + dy, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
  };
  await penSwipe(caption, -80);
  await expect(heading).toContainText("Second");
  await penSwipe(page.locator("[data-album-index='1'] .album-date-card__preview"), 80);
  await expect(heading).toContainText("First");
  await expect(heading.getByRole("button", { name: "Add to favorites" })).toHaveCount(1);
  await page.locator("[data-album-index='0'] .album-date-card--compact").focus();
  await page.keyboard.press("ArrowDown");
  await expect(heading).toContainText("Second");
  await expect.poll(async () => {
    const item = (await page.locator("[data-album-index='1']").boundingBox())!;
    const area = (await viewport.boundingBox())!;
    return Math.abs(item.y - area.y - 12);
  }).toBeLessThanOrEqual(1);
  await page.getByRole("link", { name: "Open album Second" }).click();
  await expect(page).toHaveURL(/\/album\/second$/);
  await page.goBack();
  await expect(heading).toContainText("Second");
  await expect.poll(async () => {
    const item = (await page.locator("[data-album-index='1']").boundingBox())!;
    const area = (await viewport.boundingBox())!;
    return Math.abs(item.y - area.y - 12);
  }).toBeLessThanOrEqual(1);
});

test("mobile album heading swaps title and metadata together", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const albums = ["First album", "Second album", "Third album"].map((name, index) => ({
    id: `album-${index}`, name, albumDate: "2026-11-29", createdAt: `2026-11-29T${12 - index}:00:00Z`,
    owner: index === 1 ? { ...owner, id: "sam", username: "Sam" } : owner,
    isPublic: index !== 1, previewMediaId: null, isFavorited: false, mediaCount: 0,
    location: [{ latitude: 21.03, longitude: 105.85 }, null, { latitude: 0, longitude: 0 }][index],
  }));
  await page.route("**/search/2/reverseGeocode/**", (route) =>
    new URL(route.request().url()).pathname.endsWith("/21.03,105.85.json")
      ? route.fulfill({ json: { addresses: [{ address: {
        freeformAddress: "8 Xuan Dieu, Quang An, Tay Ho, Hanoi, Vietnam",
        streetNumber: "8", streetName: "Xuan Dieu", neighbourhood: "Quang An",
        municipalitySubdivision: "Tay Ho", municipality: "Hanoi", country: "Vietnam",
      } }] } })
      : route.fulfill({ status: 503 }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: albums, hasMore: false } : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const cards = page.locator(".album-date-view__queue [data-album-index] .album-date-card--compact");
  const heading = page.locator(".mobile-album-date-heading");
  const showAlbum = (index: number) => cards.nth(index).evaluate((element) =>
    element.closest("[data-album-index]")?.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(cards).toHaveCount(3);
  await expect(heading.getByRole("heading", { name: "First album", exact: true })).toBeVisible();
  await expect(heading.locator(".album-date-card__text")).toHaveCount(1);
  await expect(heading.locator(".album-date-card__byline")).toHaveText("Hanoi, Vietnam");
  await page.waitForTimeout(300);
  const ownerAvatar = heading.locator(".mobile-album-date-heading__owner-avatar");
  await expect(ownerAvatar).toHaveText("AL");
  const avatarBox = (await ownerAvatar.boundingBox())!;
  const titleBox = (await heading.locator(".album-date-card__name").boundingBox())!;
  expect(avatarBox.x + avatarBox.width).toBeLessThan(titleBox.x);
  const pillBox = (await heading.locator(".album-date-card__heading").boundingBox())!;
  const clip = { x: Math.ceil(pillBox.x), y: Math.ceil(pillBox.y + pillBox.height), width: 40, height: 8 };
  const atRest = await page.screenshot({ clip, scale: "css" });
  const outgoing = heading.locator(".album-date-card__text");
  await outgoing.evaluate((element) => { element.style.translate = "0 24px"; });
  const slidingOut = await page.screenshot({ clip, scale: "css" });
  await outgoing.evaluate((element) => { element.style.removeProperty("translate"); });
  expect(slidingOut.equals(atRest)).toBe(true);
  await page.evaluate(() => {
    const sample = () => {
      for (const text of document.querySelectorAll<HTMLElement>(".mobile-album-date-heading .album-date-card__text")) {
        const transform = getComputedStyle(text).transform;
        const y = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
        const title = text.querySelector(".album-date-card__name")?.textContent;
        if (text.querySelector(".album-date-card__byline")) {
          if (title === "First album" && y > 1) document.documentElement.dataset.albumHeadingExit = "true";
          if (title === "Second album" && y < -1) document.documentElement.dataset.albumHeadingEntry = "true";
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await showAlbum(1);
  await expect(page.locator("html")).toHaveAttribute("data-album-heading-exit", "true");
  await expect(page.locator("html")).toHaveAttribute("data-album-heading-entry", "true");
  await expect(heading.locator(".album-date-card__text")).toHaveCount(1);
  await expect(heading.locator(".album-date-card__name")).toHaveText("Second album");
  await expect(heading.locator(".album-date-card__byline")).toHaveText("Unknown");
  await expect(ownerAvatar).toHaveText("SA");
  await showAlbum(0);
  await page.waitForTimeout(40);
  await showAlbum(2);
  await expect(heading.locator(".album-date-card__text")).toHaveCount(1);
  await expect(heading.locator(".album-date-card__name")).toHaveText("Third album");
  await expect(heading.locator(".album-date-card__byline")).toHaveText("Unknown");
  await expect(heading.locator(".album-date-card__text")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Open album Third album" })).toBeVisible();
  await showAlbum(1);
  await page.waitForTimeout(40);
  await showAlbum(2);
  await page.waitForTimeout(350);
  await expect(heading.locator(".album-date-card__text")).toHaveCount(1);
  await expect(heading.locator(".album-date-card__name")).toHaveText("Third album");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await showAlbum(1);
  await expect(heading.locator(".album-date-card__name")).toHaveText("Second album");
  await expect(heading.locator(".album-date-card__byline")).toHaveText("Unknown");
  await expect(heading.locator(".album-date-card__text")).not.toHaveAttribute("style");
});

test("mobile date changes keep populated previews visible during the handoff", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const albums = ["2026-11-29", "2026-11-27"].map((date, index) => ({
    id: `album-${index}`, name: `Album ${index}`, albumDate: date, createdAt: `${date}T12:00:00Z`,
    owner, isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
  }));
  albums.push({ ...albums[0], id: "album-2", name: "Album 2", createdAt: "2026-11-29T11:00:00Z" });
  let releaseCount!: () => void;
  const countReady = new Promise<void>((resolve) => { releaseCount = resolve; });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/date-count") {
      if (url.searchParams.get("date") === "2026-11-27") await countReady;
      return route.fulfill({ json: { count: url.searchParams.get("date") === "2026-11-29" ? 2 : 1 } });
    }
    return route.fulfill({ json: url.pathname === "/api/library/album/page"
      ? { items: albums, hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-29");
  await expect(page.getByRole("link", { name: "Open album Album 0" })).toBeVisible();
  await page.waitForTimeout(300);
  const samples = page.evaluate(() => new Promise<Array<{
    old: number; incoming: number; left: number | null; width: number | null; previewLeft: number | null;
  }>>((resolve) => {
    const values: Array<{ old: number; incoming: number; left: number | null; width: number | null; previewLeft: number | null }> = [];
    const start = performance.now();
    const sample = () => {
      const opacity = (id: string) => {
        const link = document.querySelector<HTMLElement>(`a[href="/album/${id}"]`);
        const item = link?.closest<HTMLElement>("[data-album-exit-item]");
        const viewport = document.querySelector(".album-date-view__viewport")?.getBoundingClientRect();
        const rect = item?.getBoundingClientRect();
        return item && rect && viewport && rect.bottom > viewport.top && rect.top < viewport.bottom
          ? Number(getComputedStyle(item).opacity) : 0;
      };
      const old = document.querySelector<HTMLElement>('a[href="/album/album-0"]')?.closest<HTMLElement>("[data-album-exit-item]");
      const rect = old?.getBoundingClientRect();
      const preview = old?.querySelector<HTMLElement>(".album-date-card__mobile-preview")?.getBoundingClientRect();
      values.push({ old: opacity("album-0"), incoming: opacity("album-1"),
        left: rect?.left ?? null, width: rect?.width ?? null, previewLeft: preview?.left ?? null });
      if (performance.now() - start < 600) requestAnimationFrame(sample);
      else resolve(values);
    };
    requestAnimationFrame(sample);
  }));
  await page.getByRole("button", { name: "Friday, November 27, 2026" }).click();
  const values = await samples;
  expect(Math.min(...values.map(({ old, incoming }) => Math.max(old, incoming))), JSON.stringify(values))
    .toBeGreaterThan(0.2);
  const initial = values.find(({ old, left }) => old > 0.9 && left !== null)!;
  const outgoingFrames = values.filter(({ old, left }) => old > 0.05 && left !== null);
  expect(outgoingFrames.length).toBeGreaterThan(1);
  for (const frame of outgoingFrames) {
    expect(frame.left).toBeCloseTo(initial.left!, 0);
    expect(frame.width).toBeCloseTo(initial.width!, 0);
    expect(frame.previewLeft).toBeCloseTo(initial.previewLeft!, 0);
  }
  await expect(page.getByRole("link", { name: "Open album Album 1" })).toBeVisible();
  await expect(page.locator(".album-date-view__queue:not([inert]) [data-loading-holder]")).toHaveCount(0);
  releaseCount();
  await page.getByRole("button", { name: "Sunday, November 29, 2026" }).click();
  const second = page.getByRole("link", { name: "Open album Album 2" });
  await second.scrollIntoViewIfNeeded();
  await expect(page.locator(".mobile-album-date-heading")).toContainText("Album 2");
  await page.getByRole("button", { name: "Friday, November 27, 2026" }).click();
  const outgoing = page.locator(".album-date-view__queue[inert] [data-album-index='1']");
  await expect(outgoing).toBeAttached();
  const inViewport = await outgoing.evaluate((item) => {
    const rect = item.getBoundingClientRect();
    const viewport = item.closest(".album-date-view__viewport")!.getBoundingClientRect();
    return rect.bottom > viewport.top && rect.top < viewport.bottom;
  });
  expect(inViewport).toBe(true);
  await expect(page.locator(".album-date-view__queue[inert]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Sunday, November 29, 2026" }).click();
  await expect(page.getByRole("link", { name: "Open album Album 0" })).toBeVisible();
  await expect(page.locator(".album-date-view__queue[inert]")).toHaveCount(0);
  await expect(page.locator(".album-date-view__queue:not([inert]) [data-album-index='0']")).toHaveCSS("opacity", "1");
});

test("mobile date changes fade previews in order and keep the summary pill on empty dates", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const albums = ["First", "Second"].map((name, index) => ({
    id: name.toLowerCase(), name, albumDate: "2026-11-29", createdAt: `2026-11-29T${12 - index}:00:00Z`,
    owner, isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
  }));
  albums.push({ ...albums[0], id: "older", name: "Older", albumDate: "2026-11-27", createdAt: "2026-11-27T12:00:00Z" });
  const dateCountRequests = new Set<string>();
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/date-count") {
      const date = url.searchParams.get("date");
      if (date) dateCountRequests.add(date);
      return route.fulfill({ json: { count: albums.filter((album) => album.albumDate === date).length } });
    }
    return route.fulfill({ json: url.pathname === "/api/library/album/page"
      ? { items: albums, hasMore: true, nextCursor: "next" } : [] });
  });
  await page.goto("/album?date=2026-11-29");
  await expect(page.locator(".mobile-album-date-heading").getByRole("heading", { name: "First", exact: true })).toBeVisible();
  await page.waitForTimeout(300);
  const observeHeadingTextTransition = () => page.evaluate(() => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 2000;
    const sample = () => {
      const heading = document.querySelector(".mobile-album-date-heading");
      const movingText = heading && Array.from(heading.querySelectorAll<HTMLElement>(".album-date-card__text"))
        .some((text) => text.getAnimations().some((animation) => animation.playState === "running"));
      if (movingText) resolve(true);
      else if (performance.now() >= deadline) resolve(false);
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }));
  const pill = page.locator(".mobile-album-date-heading");
  await pill.evaluate((element) => { element.dataset.transitionProbe = "mounted"; });
  await page.evaluate(() => {
    const sample = () => {
      const queue = document.querySelector<HTMLElement>(".album-date-view__queue[inert]");
      if (queue) {
        const cards = queue.querySelectorAll<HTMLElement>(":scope > div");
        if (cards.length >= 2 && Number(getComputedStyle(cards[0]).opacity) + .05 < Number(getComputedStyle(cards[1]).opacity))
          document.documentElement.dataset.albumFadeOrder = "top-down";
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const dates = page.getByRole("group", { name: "Album dates" });
  const toEmptyHeading = observeHeadingTextTransition();
  await dates.getByRole("button", { name: "Saturday, November 28, 2026" }).click();
  expect(await toEmptyHeading).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-album-fade-order", "top-down");
  await expect(page.locator(".album-date-view__queue[inert]")).toHaveCount(0);
  await expect.poll(() => dateCountRequests.has("2026-11-28")).toBe(true);
  await expect(page.getByText("No albums yet")).toHaveCount(0);
  const emptyHeading = page.locator(".mobile-album-date-heading");
  await expect(emptyHeading).toHaveAttribute("data-visible", "true");
  await expect(emptyHeading).toContainText("Album Name");
  await expect(emptyHeading.locator(".album-date-card__byline")).toHaveText("Location");
  await expect(emptyHeading.locator(".mobile-album-date-heading__owner-avatar")).toHaveCount(0);
  const placeholder = emptyHeading.locator(".mobile-album-date-heading__owner-placeholder");
  await expect(placeholder).toBeVisible();
  await expect(placeholder).toHaveAttribute("aria-hidden", "true");
  const emptyPill = (await emptyHeading.locator(".album-date-card__heading").boundingBox())!;
  const emptyAvatar = (await placeholder.boundingBox())!;
  expect(emptyAvatar.x - emptyPill.x).toBeCloseTo(4, 0);
  expect(emptyAvatar.y - emptyPill.y).toBeCloseTo(4, 0);
  expect(emptyPill.y + emptyPill.height - emptyAvatar.y - emptyAvatar.height).toBeCloseTo(4, 0);
  await expect(emptyHeading).toHaveAttribute("data-transition-probe", "mounted");
  await expect(page.getByRole("button", { name: "Add album" })).toBeVisible();
  const toPopulatedHeading = observeHeadingTextTransition();
  await dates.getByRole("button", { name: "Friday, November 27, 2026" }).click();
  expect(await toPopulatedHeading).toBe(true);
  await expect(page.locator(".mobile-album-date-heading").getByRole("heading", { name: "Older", exact: true })).toBeVisible();
  await dates.getByRole("button", { name: "Sunday, November 29, 2026" }).click();
  await expect(page.locator(".mobile-album-date-heading").getByRole("heading", { name: "First", exact: true })).toBeVisible();
  await dates.getByRole("button", { name: "Saturday, November 28, 2026" }).click();
  await dates.getByRole("button", { name: "Sunday, November 29, 2026" }).click();
  await expect(page.locator(".mobile-album-date-heading").getByRole("heading", { name: "First", exact: true })).toBeVisible();
  await expect(page.locator(".album-date-view__queue[inert]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dates.getByRole("button", { name: "Saturday, November 28, 2026" }).click();
  await expect(page.locator(".album-date-card--compact")).toHaveCount(0);
  await expect(page.getByText("No albums yet")).toHaveCount(0);
  await expect(emptyHeading).toContainText("Album Name");
});

test("mobile loading placeholders start at the bottom of the preview stack", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: [] }));
  await page.route("**/api/library/album/page**", () => {});

  for (const height of [844, 360]) {
    await page.setViewportSize({ width: 390, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/album?date=2026-11-29");
    await expect(page.locator(".album-date-card--placeholder")).toHaveCount(2);
    const bounds = await page.locator(".album-date-view__viewport").evaluate((viewport) => {
      const featured = viewport.querySelector(".album-date-card--featured .album-date-card__preview")!.getBoundingClientRect();
      const compact = viewport.querySelector(".album-date-card--compact")!.getBoundingClientRect();
      const label = viewport.querySelector(".album-date-view__placeholder-label")!.getBoundingClientRect();
      return { featuredBottom: featured.bottom, viewportBottom: viewport.getBoundingClientRect().bottom,
        compactTop: compact.top, compactBottom: compact.bottom, labelBottom: label.bottom, featuredTop: featured.top,
        bottomGap: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop };
    });
    expect(bounds.bottomGap).toBeLessThanOrEqual(1);
    expect(bounds.featuredBottom).toBeCloseTo(bounds.viewportBottom - 12, 0);
    expect(bounds.labelBottom).toBeLessThan(bounds.compactTop);
    expect(bounds.compactBottom).toBeLessThan(bounds.featuredTop);
  }
});

test("mobile album heading replaces the menu after it exits", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [
        { id: "first", name: "First", albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z", owner, isPublic: true, previewMediaId: null },
        { id: "second", name: "Second", albumDate: "2026-11-29", createdAt: "2026-11-29T11:00:00Z", owner, isPublic: true, previewMediaId: null },
      ], hasMore: false }
      : [],
  }));
  await page.goto("/album");
  await page.getByRole("button", { name: /Sunday, November 29, 2026/ }).click();
  const heading = page.locator(".mobile-album-date-heading:not([inert])");
  await expect(heading).toHaveCount(1);
  const handoff = await heading.evaluate((element) => {
    const incoming = element.getAnimations()[0];
    const menu = document.querySelector(".mobile-menu-bar")!;
    const outgoing = menu.getAnimations().find((animation) =>
      animation instanceof CSSTransition && animation.transitionProperty === "transform");
    if (!incoming || !outgoing) return null;
    return {
      outgoingDuration: outgoing.effect!.getTiming().duration,
      incomingWait: Number(incoming.effect!.getTiming().delay) - Number(incoming.currentTime),
      outgoingTime: Number(outgoing.effect!.getComputedTiming().endTime) - Number(outgoing.currentTime),
    };
  });
  expect(handoff).not.toBeNull();
  expect(handoff?.outgoingDuration).toBe(750);
  if (handoff) expect(handoff.incomingWait).toBeGreaterThanOrEqual(handoff.outgoingTime - 40);
  await expect(heading.getByRole("heading", { name: "First" })).toBeVisible();
  await expect.poll(() => heading.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  const bounds = await page.evaluate(() => {
    const header = document.querySelector(".mobile-album-date-heading")!.getBoundingClientRect();
    const menu = document.querySelector(".mobile-bottom-slot")!.getBoundingClientRect();
    const add = document.querySelector(".mobile-menu-bar__add")!.getBoundingClientRect();
    const cover = document.querySelector(".album-date-view__viewport .album-date-card__preview")!.getBoundingClientRect();
    return { headerBottom: header.bottom, menuBottom: menu.bottom, headerRight: header.right, addLeft: add.left,
      coverBottom: cover.bottom, headerTop: header.top };
  });
  expect(bounds.headerBottom).toBeCloseTo(bounds.menuBottom, 0);
  expect(bounds.headerRight).toBeLessThanOrEqual(bounds.addLeft);
  expect(bounds.coverBottom).toBeLessThan(bounds.headerTop);
  await expect(heading.locator(".album-date-card__name")).toHaveCSS("font-size", "14px");
  await expect(heading.locator(".album-date-card__byline")).toHaveCSS("font-size", "11px");
  await page.getByRole("button", { name: "Back" }).click();
  const exiting = page.locator(".mobile-album-date-heading[inert]");
  await expect(exiting).toHaveCount(1);
  expect(await exiting.evaluate((element) => element.getAnimations()[0]?.effect?.getTiming().duration)).toBe(320);
  await expect(exiting).toHaveCount(0, { timeout: 2000 });
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /Sunday, November 29, 2026/ }).click();
  await expect(heading.getByRole("heading", { name: "First" })).toBeVisible();
  expect(await heading.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.getByRole("link", { name: "Open album Second" }).press("Enter");
  await expect(page).toHaveURL(/\/album\/second$/);
  await page.goBack();
  await expect(heading.getByRole("heading", { name: "Second" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(exiting).toHaveCount(0);
});

test("mobile date rail tiles align with Add and the album column insets", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [{
        id: "first", name: "First", albumDate: "2026-11-01", createdAt: "2026-11-01T12:00:00Z",
        owner: { id: "viewer", username: "Alex" }, isPublic: true, mediaCount: 0,
      }], hasMore: false }
      : [],
  }));
  await page.goto("/album?date=2026-11-01");
  const rail = page.getByRole("group", { name: "Album dates" });
  const days = rail.locator(".album-date-view__days");
  const selectedTile = rail.locator('[data-date="2026-11-01"][aria-pressed="true"] .album-date-view__day-tile');
  await expect(selectedTile).toBeVisible();
  const caption = page.locator("[data-album-index='0'] .album-date-card__caption-section");
  const preview = page.locator("[data-album-index='0'] .album-date-card__mobile-preview");
  const footer = page.locator(".mobile-album-date-heading[data-visible] .album-date-card__heading");
  await expect(caption).toBeVisible();
  const topInset = await selectedTile.evaluate((tile) =>
    tile.getBoundingClientRect().top - tile.closest(".album-date-view__days")!.getBoundingClientRect().top);
  expect(topInset).toBeGreaterThanOrEqual(8);
  expect((await selectedTile.boundingBox())!.y).toBeCloseTo((await caption.boundingBox())!.y, 0);
  for (const width of [320, 390, 600]) {
    await page.setViewportSize({ width, height: 844 });
    const add = page.locator(".mobile-menu-bar__add");
    await expect(add).toHaveCSS("width", "45px");
    await expect(add.locator(".mobile-menu-bar__plus svg")).toHaveCSS("width", "22.5px");
    for (const date of ["2026-11-01", "2026-11-02"]) {
      const day = rail.locator(`[data-date="${date}"]`);
      const [tile, target, action] = await Promise.all([
        day.locator(".album-date-view__day-tile").boundingBox(), day.boundingBox(), add.boundingBox(),
      ]);
      expect(tile!.width).toBeCloseTo(action!.width);
      expect(tile!.x).toBeCloseTo(action!.x);
      expect(tile!.height).toBeGreaterThan(tile!.width);
      expect(target!.width).toBeGreaterThanOrEqual(48);
    }
    await days.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    const lastTile = (await days.locator(".album-date-view__day-tile").last().boundingBox())!;
    const previewBox = (await preview.boundingBox())!;
    const railBox = (await days.boundingBox())!;
    const previewGap = (await footer.boundingBox())!.y - (previewBox.y + previewBox.height);
    const dateGap = (await add.boundingBox())!.y - (railBox.y + railBox.height);
    expect(Math.abs(dateGap - previewGap)).toBeLessThanOrEqual(1);
    expect(Math.abs(lastTile.y + lastTile.height - previewBox.y - previewBox.height)).toBeLessThanOrEqual(1);
    await days.evaluate((element) => { element.scrollTop = 0; });
  }
  const previewBottom = await preview.evaluate((element) => element.getBoundingClientRect().bottom);
  const captionTop = await caption.evaluate((element) => element.getBoundingClientRect().top);
  const laterDate = rail.locator('[data-date="2026-11-22"]');
  await laterDate.evaluate((button: HTMLButtonElement) => button.click());
  await expect(laterDate).toHaveAttribute("aria-pressed", "true");
  const selectedBottom = await laterDate.locator(".album-date-view__day-tile").evaluate((tile) => tile.getBoundingClientRect().bottom);
  expect(Math.abs(selectedBottom - previewBottom)).toBeLessThanOrEqual(1);
  const firstDate = rail.locator('[data-date="2026-11-01"]');
  await firstDate.evaluate((button: HTMLButtonElement) => button.click());
  await expect(firstDate).toHaveAttribute("aria-pressed", "true");
  const selectedTop = await firstDate.locator(".album-date-view__day-tile").evaluate((tile) => tile.getBoundingClientRect().top);
  expect(Math.abs(selectedTop - captionTop)).toBeLessThanOrEqual(1);
});

test("mobile date rail highlights unselected dates on hover in both themes", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [], hasMore: false }
      : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const rail = page.getByRole("group", { name: "Album dates" });
  const idle = rail.getByRole("button", { name: "Saturday, November 28, 2026" });
  const selected = rail.getByRole("button", { name: "Sunday, November 29, 2026" });
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => { document.documentElement.dataset.mobileTheme = value; }, theme);
    await expect(idle.locator(".album-date-view__day-tile")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await idle.hover();
    await expect(idle.locator(".album-date-view__day-tile"))
      .toHaveCSS("background-color", theme === "light" ? "rgb(246, 245, 243)" : "rgb(41, 41, 41)");
    await selected.hover();
    await expect(selected.locator(".album-date-view__day-tile"))
      .toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(245, 245, 245)");
    await page.mouse.move(0, 0);
    await expect(idle.locator(".album-date-view__day-tile")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("mobile date rail sits beside albums and supports vertical navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [{ id: "first", name: "First", albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z", owner, isPublic: true, previewMediaId: null }], hasMore: false }
      : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const rail = page.getByRole("group", { name: "Album dates" });
  const selected = rail.getByRole("button", { name: "Sunday, November 29, 2026" });
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(rail.locator('[data-date="2026-11-01"] .album-date-view__day-number')).toHaveText("01");
  await expect(page.locator(".mobile-album-date-heading").getByRole("heading", { name: "First", exact: true })).toBeVisible();
  const geometry = await page.evaluate(() => {
    const rail = document.querySelector(".album-date-view__bar")!.getBoundingClientRect();
    const album = document.querySelector(".album-date-view__viewport")!.getBoundingClientRect();
    const days = document.querySelector(".album-date-view__days")!;
    const buttons = days.querySelectorAll("button");
    const first = buttons[0].getBoundingClientRect();
    const second = buttons[1].getBoundingClientRect();
    return { railLeft: rail.left, albumRight: album.right, firstX: first.x, secondX: second.x,
      firstY: first.y, secondY: second.y, scrollable: days.scrollHeight > days.clientHeight,
      overflows: document.documentElement.scrollWidth > window.innerWidth };
  });
  expect(geometry.railLeft).toBeGreaterThanOrEqual(geometry.albumRight);
  expect(geometry.firstX).toBe(geometry.secondX);
  expect(geometry.firstY).toBeLessThan(geometry.secondY);
  expect(geometry.scrollable).toBe(true);
  expect(geometry.overflows).toBe(false);
  const mobileApp = await page.locator(".mobile-albums-page").count() > 0;
  const month = mobileApp ? page.locator(".mobile-shell-header").getByRole("button", { name: "November 29, 2026" })
    : rail.getByRole("button", { name: "November 2026" });
  await expect(month.locator("svg")).toHaveCount(0);
  if (mobileApp) {
    await expect(page.locator(".mobile-shell-header .mobile-page-title")).toContainText("29, Nov 2026");
    await expect(rail.locator(".album-date-view__month")).toHaveCount(0);
  } else {
    const monthBounds = (await month.boundingBox())!;
    const railBounds = (await rail.boundingBox())!;
    expect(monthBounds.x + monthBounds.width / 2).toBeCloseTo(railBounds.x + railBounds.width / 2, 0);
  }
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => { document.documentElement.dataset.mobileTheme = value; }, theme);
    await expect(rail.getByRole("button", { name: "Saturday, November 28, 2026" }).locator(".album-date-view__day-tile"))
      .toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(selected.locator(".album-date-view__day-tile"))
      .toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(245, 245, 245)");
  }
  const dates = rail.locator(".album-date-view__days");
  await dates.evaluate((element) => { element.scrollTop = 0; });
  const stage = (await page.locator(".album-date-view__body").boundingBox())!;
  const swipeDate = async (direction: 1 | -1) => {
    const x = stage.x + stage.width / 2;
    const y = stage.y + 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + direction * 80, y);
    await page.mouse.up();
  };
  await swipeDate(1);
  const previous = rail.getByRole("button", { name: "Saturday, November 28, 2026" });
  await expect(previous).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => {
    const [day, viewport] = await Promise.all([previous.boundingBox(), dates.boundingBox()]);
    return day && viewport ? Math.max(viewport.y - day.y,
      day.y + day.height - viewport.y - viewport.height) : Number.POSITIVE_INFINITY;
  }).toBeLessThanOrEqual(1);
  await swipeDate(-1);
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  const visibleScrollTop = await dates.evaluate((element) => element.scrollTop);
  await swipeDate(1);
  await expect(previous).toHaveAttribute("aria-pressed", "true");
  expect(await dates.evaluate((element) => element.scrollTop)).toBe(visibleScrollTop);
  await swipeDate(-1);
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  const wholeRowsVisible = () => rail.locator(".album-date-view__days").evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll("button")).every((button) => {
      const rect = button.getBoundingClientRect();
      return rect.bottom <= bounds.top || rect.top >= bounds.bottom
        || (rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1);
    });
  });
  await expect.poll(wholeRowsVisible).toBe(true);
  await rail.locator(".album-date-view__days").evaluate((element) => { element.scrollTop = 500; });
  await expect.poll(wholeRowsVisible).toBe(true);
  for (const viewportSize of [{ width: 390, height: 844 }, { width: 320, height: 700 }]) {
    await page.setViewportSize(viewportSize);
    await expect.poll(wholeRowsVisible).toBe(true);
    await dates.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect.poll(async () => {
      return dates.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const add = document.querySelector<HTMLElement>(".mobile-menu-bar__add")!.getBoundingClientRect();
        return bounds.bottom - add.top;
      });
    }).toBeLessThanOrEqual(-1);
    await expect.poll(async () => {
      return selected.evaluate((element) => {
        const day = element.getBoundingClientRect();
        const viewport = element.parentElement!.getBoundingClientRect();
        const hit = document.elementFromPoint(day.left + day.width / 2, day.top + day.height / 2);
        return day.top >= viewport.top && day.bottom <= viewport.bottom && element.contains(hit);
      });
    }).toBe(true);
    await expect.poll(async () => {
      const [album, add] = await Promise.all([
        page.locator(".album-date-view__viewport").boundingBox(), page.locator(".mobile-menu-bar__add").boundingBox(),
      ]);
      return album && add ? album.y + album.height - add.y + 12 : Number.POSITIVE_INFINITY;
    }).toBeLessThanOrEqual(1);
  }
  await selected.focus();
  await page.keyboard.press("ArrowUp");
  await expect(rail.getByRole("button", { name: "Saturday, November 28, 2026" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rail.getByRole("button", { name: "Saturday, November 28, 2026" })).toHaveAttribute("aria-pressed", "true");
  await month.click();
  const picker = page.locator("dialog.album-date-sheet");
  await expect(picker).toBeVisible();
  if (mobileApp) {
    await picker.getByRole("button", { name: /November 1st, 2026/ }).click();
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(month).toBeFocused();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.locator(".mobile-shell-header").getByRole("heading", { name: "Album" })).toBeVisible();
  }
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

const mobileTouchTest = test.extend({ hasTouch: true, isMobile: true });

mobileTouchTest("mobile album swipes and wheel scrolling fade one view at a time", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium" || !test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile Chromium only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  const albums = ["First", "Second", "Third", "Fourth"].map((name, index) => ({
    id: name.toLowerCase(), name, caption: index === 1 ? "Long caption. ".repeat(200) : "",
    albumDate: "2026-11-29", createdAt: `2026-11-29T${12 - index}:00:00Z`, owner,
    isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: albums, hasMore: false } : [],
  }));
  await page.goto("/album?date=2026-11-29");
  const heading = page.locator(".mobile-album-date-heading");
  const touch = await page.context().newCDPSession(page);
  const swipe = async (target: Locator, dx: number, dy: number, delay = 100, beforeRelease?: () => Promise<void>) => {
    const box = (await target.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 4; step++) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step / 4, y: y + dy * step / 4 }] });
      if (delay) await page.waitForTimeout(delay);
    }
    await beforeRelease?.();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const preview = (index: number) => page.locator(`[data-album-index="${index}"] .album-date-card__preview`);
  await expect(heading).toContainText("First");
  await swipe(preview(0), 0, -25);
  await expect(heading).toContainText("First");
  await swipe(preview(0), 0, -80);
  await expect(heading).toContainText("Second");
  const caption = page.locator('[data-album-index="1"] .album-date-card__caption');
  await swipe(caption, 0, -70);
  await expect(heading).toContainText("Third");
  await swipe(preview(2), 0, 80);
  await expect(heading).toContainText("Second");
  await swipe(caption, 0, 80);
  await expect(heading).toContainText("First");
  await expect(heading.getByRole("button", { name: "Add to favorites" })).toHaveCount(1);
  await swipe(preview(0), 0, 80);
  await expect(heading).toContainText("First");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const viewport = page.locator(".album-date-view__viewport");
  const firstTop = (await preview(0).boundingBox())!.y;
  const before = await viewport.evaluate((element) => element.scrollTop);
  await swipe(preview(0), 0, -280, 30, async () => {
    expect(await viewport.evaluate((element) => element.scrollTop)).toBe(before);
  });
  const item = (index: number) => page.locator(`[data-album-index="${index}"]`);
  const sampleFade = (index: number) => item(index).evaluate((element) => {
    const caption = element.querySelector(".album-date-card__caption")!;
    const animation = caption.getAnimations().find((item) => item.effect instanceof KeyframeEffect
      && item.effect.getKeyframes().some((frame) => Number(frame.opacity) === 0));
    if (!animation) throw new Error("Incoming album did not fade");
    animation.pause();
    animation.currentTime = 120;
    const opacity = Number(getComputedStyle(caption).opacity);
    const steady = [element, element.querySelector("h3")!, element.querySelector(".album-date-card__cover-icon")!]
      .map((node) => getComputedStyle(node).opacity);
    animation.finish();
    return { opacity, steady };
  });
  const fade = await sampleFade(1);
  expect(fade.opacity).toBeGreaterThan(0);
  expect(fade.opacity).toBeLessThan(1);
  expect(fade.steady).toEqual(["1", "1", "1"]);
  expect((await preview(1).boundingBox())!.y).toBeCloseTo(firstTop, 0);
  await expect(heading).toContainText("Second");
  await page.waitForTimeout(700);
  await expect(heading).toContainText("Second");
  await swipe(preview(1), 100, 0);
  await expect(page).toHaveURL(/[?&]date=2026-11-29(?:&|$)/);
  await expect(heading).toContainText("Second");

  const box = (await preview(1).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 360);
  const wheelFade = await sampleFade(2);
  expect(wheelFade.opacity).toBeGreaterThan(0);
  expect(wheelFade.opacity).toBeLessThan(1);
  expect(wheelFade.steady).toEqual(["1", "1", "1"]);
  expect((await preview(2).boundingBox())!.y).toBeCloseTo(firstTop, 0);
  await expect(heading).toContainText("Third");

  await page.waitForTimeout(200);
  await page.mouse.wheel(0, -360);
  await page.mouse.wheel(0, -360);
  await expect(heading).toContainText("Second");
  await page.waitForTimeout(200);
  await expect(heading).toContainText("Second");

  await page.mouse.wheel(0, 360);
  await expect(heading).toContainText("Third");
  await page.waitForTimeout(200);
  await page.mouse.wheel(0, 360);
  await expect(heading).toContainText("Fourth");
  await expect(item(3).locator(".album-date-card__caption")).toHaveText("No caption yet.");
  expect(await item(3).evaluate((element) => element.getAnimations({ subtree: true }).some((animation) =>
    animation.effect instanceof KeyframeEffect
      && animation.effect.getKeyframes().some((frame) => Number(frame.opacity) === 0),
  ))).toBe(false);
});

mobileTouchTest("mobile date rail scrolls by touch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page" ? { items: [], hasMore: false } : [],
  }));
  await page.goto("/album?date=2026-11-07");
  const dates = page.locator(".album-date-view__days");
  const bounds = (await dates.boundingBox())!;
  const before = await dates.evaluate((element) => element.scrollTop);
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height - 30;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 5; step++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 50 }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => dates.evaluate((element) => element.scrollTop)).toBeGreaterThan(before + 60);
});

test("mobile album overview navigates dates, rotates previews, and creates for today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const albums = [
    { id: "first", name: "First", albumDate: "2026-11-05", createdAt: "2026-11-05T12:00:00Z", owner, isPublic: true, previewMediaId: null },
    { id: "latest", name: "Latest", albumDate: "2026-11-19", createdAt: "2026-11-19T12:00:00Z", owner, isPublic: true, previewMediaId: null },
  ];
  let createdDate: string | undefined;
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") {
      return route.fulfill({ json: url.searchParams.has("cursor")
        ? { items: [albums[1]], hasMore: false }
        : { items: [albums[0]], nextCursor: "next", hasMore: true } });
    }
    if (url.pathname === "/api/library/album" && route.request().method() === "POST") {
      createdDate = route.request().postDataJSON().albumDate;
      return route.fulfill({ json: { ...albums[0], id: "created", albumDate: createdDate } });
    }
    if (url.pathname === "/api/library/album/created") return route.fulfill({ json: { ...albums[0], id: "created", albumDate: createdDate } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  await expect(page.locator(".mobile-menu-bar")).toHaveCSS("transition-duration", "0.5s, 0.26s");
  const contentGap = () => page.locator(".mobile-albums-page").evaluate((content) => {
    const menu = document.querySelector(".mobile-menu-bar__add")!;
    const visibleContent = content.querySelector(".album-date-view__viewport") ?? content;
    return menu.getBoundingClientRect().top - visibleContent.getBoundingClientRect().bottom;
  });
  await expect.poll(contentGap).toBeCloseTo(12, 0);
  const years = page.getByRole("group", { name: "Year", exact: true });
  const currentYear = years.getByRole("button", { name: "2026", exact: true });
  await expect(currentYear).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "December", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "December", exact: true }).getByRole("button").first()).toBeDisabled();
  await years.getByRole("button", { name: "2025", exact: true }).click();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("button", { name: /November 5, 2025, 0 albums/ })).toBeVisible();
  await page.getByRole("group", { name: "November", exact: true }).getByRole("button", { name: /November 30, 2025/ }).click();
  await expect(page).toHaveURL(/date=2025-11-30/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(currentYear).toHaveAttribute("aria-pressed", "true");
  const november = page.getByRole("group", { name: "November", exact: true });
  await expect(november.getByRole("button", { name: /November 19, 2026, 1 album/ })).toHaveAttribute("data-level", "1");
  const activePreview = page.locator('.mobile-album-overview__cover[aria-hidden="false"]');
  await expect(page.locator(".mobile-album-overview__cover")).toHaveCount(2);
  const firstPreview = await activePreview.getAttribute("aria-label");
  await page.clock.fastForward(4000);
  await page.clock.runFor(500);
  await expect(activePreview).not.toHaveAttribute("aria-label", firstPreview!);
  await november.getByRole("button", { name: /November 19, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-11-19/);
  await expect.poll(contentGap).toBeCloseTo(12, 0);
  await expect(page.locator(".mobile-menu-bar")).toHaveAttribute("inert", "");
  await expect.poll(() => page.locator(".mobile-menu-bar").evaluate((element) => element.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  const action = page.locator(".mobile-menu-bar__add");
  await expect(action).toHaveAttribute("data-album-ring", "true");
  const shadow = await action.evaluate((element) => getComputedStyle(element.parentElement!, "::after").boxShadow);
  expect(shadow).not.toBe("none");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(action).not.toHaveAttribute("data-album-ring");
  await expect.poll(() => action.evaluate((element) => getComputedStyle(element.parentElement!, "::after").boxShadow)).toBe(shadow);
  await page.getByRole("group", { name: "November", exact: true }).getByRole("button", { name: /November 5, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-11-05/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Add album" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Today");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect.poll(() => createdDate).toBe("2026-11-21");
});

test("mobile album overview scrolls year pills and refreshes the preview", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.clock.setFixedTime(new Date("2026-11-21T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const albums = [
    { id: "first", name: "First", albumDate: "2026-11-05", createdAt: "2026-11-05T12:00:00Z", owner, isPublic: true, previewMediaId: null },
    { id: "latest", name: "Latest", albumDate: "2026-11-19", createdAt: "2026-11-19T12:00:00Z", owner, isPublic: true, previewMediaId: null },
    { id: "archive", name: "Archive", albumDate: "2025-12-19", createdAt: "2026-01-03T12:00:00Z", owner, isPublic: true, previewMediaId: null },
  ];
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page" ? { items: albums, hasMore: false } : [],
  }));
  await page.goto("/album");
  const years = page.getByRole("group", { name: "Year", exact: true });
  const year = (label: string) => years.getByRole("button", { name: label, exact: true });
  const preview = page.getByRole("region", { name: "Album preview" });
  const covers = preview.locator(".mobile-album-overview__cover");
  await expect(years.getByRole("button")).toHaveText(["2026", "2025", "2024", "2023", "2022", "2021", "2020"]);
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2026");
  await expect(covers).toHaveCount(2);
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("group", { name: "October", exact: true })).toBeVisible();

  const badge = year("2026").locator("span");
  await expect(badge).toHaveCSS("padding", "4px 16px");
  await expect(badge).toHaveCSS("height", "28px");
  await expect(badge).toHaveCSS("border-radius", "999px");
  await expect(badge).toHaveCSS("font-size", await page.locator(".mobile-header__title")
    .evaluate((title) => getComputedStyle(title).fontSize));
  await expect(badge).toHaveCSS("font-weight", "400");

  await expect(year("2026")).toBeInViewport({ ratio: 1 });
  await expect(year("2020")).not.toBeInViewport();
  const yearsBounds = (await years.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const y = yearsBounds.y + yearsBounds.height / 2;
  const x = yearsBounds.x + yearsBounds.width - 30;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 5; step++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - step * 45, y }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2026");
  await expect(year("2020")).toBeInViewport({ ratio: 0.98 });
  const scrolled = await years.evaluate((element) => element.scrollLeft);
  const reverseX = yearsBounds.x + 30;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: reverseX, y }] });
  for (let step = 1; step <= 5; step++) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: reverseX + step * 30, y }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => years.evaluate((element) => element.scrollLeft)).toBeLessThan(scrolled);
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2026");
  await touch.detach();
  await year("2020").click();
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2020");
  await expect(preview).toHaveText("No albums yet");

  await year("2025").press("Enter");
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2025");
  await expect(page.getByRole("group", { name: "December", exact: true })).toBeVisible();
  await expect(preview.getByRole("button", { name: /^Archive,/ })).toBeVisible();
  await expect(covers).toHaveCount(1);
  await year("2026").click();
  await expect(years.getByRole("button", { pressed: true })).toHaveText("2026");
  await expect(page.getByRole("group", { name: "November", exact: true })).toBeVisible();
  await expect(covers).toHaveCount(2);
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "December", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "December", exact: true }).getByRole("button").first()).toBeDisabled();
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("group", { name: "November", exact: true }).getByRole("button", { name: /November 19, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-11-19/);
});

test("mobile album calendar rolls dates and fades colors without moving headings", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-05-21T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    if (localStorage.getItem("shinigacim.animations-enabled") === null) {
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }
  }, owner);
  const albums = ["2026-05-01", "2026-04-03", "2026-04-03", "2026-04-03"].map((date, index) => ({
    id: `album-${index}`, name: `Album ${index}`, albumDate: date,
    createdAt: `${date}T12:00:00Z`, owner, isPublic: true, previewMediaId: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page" ? { items: albums, hasMore: false } : [],
  }));
  await page.goto("/album");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
  const heading = page.locator(".mobile-album-overview__month-heading");
  await expect(page.getByRole("heading", { name: "May", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "May", exact: true })).toHaveCount(0);
  await heading.click();
  await expect(page).toHaveURL(/\/album$/);

  const slot = page.locator(".mobile-album-overview__day").nth(5);
  await expect(slot).toHaveAttribute("data-level", "1");
  await expect(slot.locator(".mobile-album-overview__day-number")).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".mobile-album-overview__day").nth(3)).toHaveAttribute("data-empty", "true");
  await expect(page.locator(".mobile-album-overview__day").nth(35)).not.toHaveAttribute("data-empty");
  await page.evaluate(() => {
    const state = window as unknown as { weekday: Element; slot: Element };
    state.weekday = document.querySelector(".mobile-album-overview__weekday")!;
    state.slot = document.querySelectorAll(".mobile-album-overview__day")[5];
  });
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("heading", { name: "April", exact: true })).toBeVisible();
  await expect(slot).toHaveAttribute("data-level", "3");
  await expect(page.locator(".mobile-album-overview__day").nth(3)).not.toHaveAttribute("data-empty");
  await expect(page.locator(".mobile-album-overview__day").nth(35)).toHaveAttribute("data-empty", "true");
  await expect(page.locator(".mobile-album-overview__day").nth(35)).toBeDisabled();
  await expect(page.locator(".mobile-album-overview__day").nth(35)).toHaveAttribute("aria-hidden", "true");
  expect(await page.evaluate(() => {
    const state = window as unknown as { weekday: Element; slot: Element };
    return state.weekday === document.querySelector(".mobile-album-overview__weekday")
      && state.slot === document.querySelectorAll(".mobile-album-overview__day")[5];
  })).toBe(true);
  await expect(page.locator(".mobile-album-overview__days")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".mobile-album-overview__weekday").first()).toHaveCSS("opacity", "1");
  await expect(heading.locator(".mobile-album-overview__month-label")).toHaveCSS("transform", "none");
  await expect(slot.locator(".mobile-album-overview__day-number > span")).toHaveCount(2);
  expect(await slot.locator(".mobile-album-overview__day-number > span").evaluateAll((numbers) =>
    numbers.some((number) => new DOMMatrix(getComputedStyle(number).transform).m42 !== 0))).toBe(true);
  const transition = await slot.evaluate((element) => {
    const animation = element.getAnimations({ subtree: true }).find((item) =>
      item instanceof CSSTransition && item.transitionProperty === "background-color");
    if (!(animation instanceof CSSTransition)) return null;
    animation.pause();
    animation.currentTime = 0;
    const from = getComputedStyle(element, "::before").backgroundColor;
    animation.currentTime = 130;
    const middle = getComputedStyle(element, "::before").backgroundColor;
    animation.finish();
    return { from, middle, to: getComputedStyle(element, "::before").backgroundColor };
  });
  expect(transition).not.toBeNull();
  expect(transition!.middle).not.toBe(transition!.from);
  expect(transition!.middle).not.toBe(transition!.to);

  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "March", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "March", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "March", exact: true }).getByRole("button", { name: /March 1, 2026/ })).toBeEnabled();
  await expect(slot).toHaveAttribute("aria-label", /March 6, 2026/);
  await expect(slot.locator(".mobile-album-overview__day-number > span")).toHaveCount(1);
  await expect(slot.locator(".mobile-album-overview__day-number > span")).toHaveText("6");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "April", exact: true })).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "May", exact: true })).toBeVisible();
  await expect(page.locator(".mobile-album-overview__days")).toHaveCSS("animation-name", "none");
  await expect(slot.locator(".mobile-album-overview__day-number > span")).toHaveCount(0);
  await expect(slot).toHaveCSS("transition-duration", "0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { localStorage.setItem("shinigacim.animations-enabled", "false"); });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("heading", { name: "April", exact: true })).toBeVisible();
  await expect(page.locator(".mobile-album-overview__days")).toHaveCSS("animation-name", "none");
  await expect(slot.locator(".mobile-album-overview__day-number > span")).toHaveCount(0);
  await expect(slot).toHaveCSS("transition-duration", "0s");
  await page.getByRole("group", { name: "April", exact: true }).getByRole("button", { name: /April 15, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-04-15/);
});

test("mobile album previews keep their size when the keyboard resizes the viewport", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  const album = { id: "first", name: "First", caption: "", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, contributors: [],
    isPublic: true, previewMediaId: null, isFavorited: false, mediaCount: 0 };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [album], hasMore: false } : [],
  }));
  for (const [path, selector] of [
    ["/album", ".mobile-album-overview__preview"],
    ["/album?date=2026-11-29", "[data-album-index='0'] .album-date-card__mobile-preview"],
  ]) {
    await page.goto(path);
    const preview = page.locator(selector);
    await expect(preview).toBeVisible();
    await page.getByRole("button", { name: "Search albums", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Search albums" });
    await expect(search).toBeFocused();
    const before = (await preview.boundingBox())!;
    await page.setViewportSize({ width: 390, height: 524 });
    await expect(page.locator("html")).toHaveClass(/mobile-keyboard-open/);
    await expect.poll(async () => (await preview.boundingBox())?.width).toBeCloseTo(before.width, 0);
    await expect.poll(async () => (await preview.boundingBox())?.height).toBeCloseTo(before.height, 0);
    await search.fill("First");
    await expect(page.getByRole("button", { name: /First/ })).toBeVisible();
    await search.clear();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("html")).not.toHaveClass(/mobile-keyboard-open/);
    await expect.poll(async () => (await preview.boundingBox())?.height).toBeCloseTo(before.height, 0);
    await search.blur();
    await page.setViewportSize({ width: 390, height: 524 });
    await expect.poll(async () => (await preview.boundingBox())?.height ?? 0).toBeLessThanOrEqual(before.height);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await page.getByRole("button", { name: "Description" }).click();
  const editor = page.getByRole("textbox", { name: "Description" });
  await expect(editor).toBeFocused();
  await page.setViewportSize({ width: 390, height: 524 });
  await expect(page.locator("html")).toHaveClass(/mobile-keyboard-open/);
  await editor.fill("Draft typed with the keyboard open");
  const editorBounds = (await editor.boundingBox())!;
  expect(editorBounds.height).toBeGreaterThan(16);
  expect(editorBounds.y + editorBounds.height).toBeLessThanOrEqual(524);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Save caption" })).toBeVisible();
  await expect(editor).toHaveValue("Draft typed with the keyboard open");
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
test(`mobile album overview shows the first month under the preview at ${viewport.width}x${viewport.height}`, async ({ page }) => {
  await page.setViewportSize(viewport);
  const reducedMotion = viewport.width === 320;
  await page.emulateMedia({ reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  await page.clock.install({ time: new Date("2026-05-21T12:00:00") });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    if (new URL(route.request().url()).pathname === "/api/library/album/page") {
      return route.fulfill({ json: { items: [
        { id: "first", name: "First", albumDate: "2026-05-05", createdAt: "2026-05-05T12:00:00Z", owner, isPublic: true, previewMediaId: null },
      ], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  const year = page.getByRole("group", { name: "Year", exact: true });
  await expect(year.getByRole("button", { pressed: true })).toHaveText("2026");

  const scroll = page.locator(".mobile-albums-page");
  const months = page.locator(".mobile-album-overview__month");
  const bounds = (await scroll.boundingBox())!;
  const search = page.getByRole("button", { name: "Search albums", exact: true });
  const trigger = (await search.boundingBox())!;
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const bellBounds = (await bell.boundingBox())!;
  const yearBounds = (await year.boundingBox())!;
  const preview = (await page.locator(".mobile-album-overview__preview").boundingBox())!;
  expect(trigger.width).toBe(trigger.height);
  expect(trigger.width).toBe(bellBounds.width);
  expect(trigger.x + trigger.width).toBeLessThan(bellBounds.x);
  expect(trigger.y + trigger.height / 2).toBeCloseTo(bellBounds.y + bellBounds.height / 2, 0);
  await expect(page.locator("#mobile-header-search-action + .mobile-notification__trigger")).toBeVisible();
  expect(yearBounds.x).toBeCloseTo(bounds.x + 10, 0);
  expect(yearBounds.y).toBeGreaterThan(trigger.y);
  expect(yearBounds.y + yearBounds.height).toBeLessThanOrEqual(preview.y);
  expect(preview.y + preview.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  const firstMonth = (await months.nth(0).boundingBox())!;
  const days = months.nth(0).locator(".mobile-album-overview__days");
  const firstDays = (await days.boundingBox())!;
  expect(firstMonth.y - preview.y - preview.height).toBeGreaterThanOrEqual(12);
  expect(preview.width).toBeCloseTo((await page.locator(".mobile-album-overview__intro").boundingBox())!.width, 0);
  expect(preview.height).toBeGreaterThan(0);
  expect(preview.height).toBeLessThanOrEqual(preview.width / 1.5 + 1);
  const day = days.getByRole("button", { name: /May 5, 2026/ });
  const nextWeek = days.getByRole("button", { name: /May 12, 2026/ });
  const dayBounds = (await day.boundingBox())!;
  expect(dayBounds.height).toBeGreaterThanOrEqual(viewport.height >= 844 ? 40 : 32);
  expect((await nextWeek.boundingBox())!.y - dayBounds.y - dayBounds.height).toBeGreaterThanOrEqual(8);
  const legend = months.nth(0).locator(".mobile-album-overview__legend");
  await expect(legend).toContainText("Less");
  await expect(legend).toContainText("More");
  await expect(legend.locator(".mobile-album-overview__legend-swatch")).toHaveCount(4);
  const legendBounds = (await legend.boundingBox())!;
  expect(legendBounds.y).toBeGreaterThanOrEqual(firstDays.y + firstDays.height);
  expect(legendBounds.y + legendBounds.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  await expect(legend).toBeInViewport({ ratio: 1 });
  expect(await scroll.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  if (viewport.height >= 844) {
    await page.screenshot({ path: test.info().outputPath("overview-layout.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
    await page.screenshot({ path: test.info().outputPath("overview-layout-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });
  }
  await expect(months).toHaveCount(1);
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("group", { name: "April", exact: true })).toBeVisible();
  const lastAprilDay = (await page.getByRole("button", { name: /April 30, 2026/ }).boundingBox())!;
  const aprilLegend = (await legend.boundingBox())!;
  expect(aprilLegend.y - lastAprilDay.y - lastAprilDay.height).toBeCloseTo(8, 0);
  await expect(legend).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("group", { name: "May", exact: true })).toBeVisible();
  if (viewport.height >= 844) {
    const touch = await page.context().newCDPSession(page);
    const swipe = async (direction: -1 | 1) => {
      const box = (await months.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let step = 1; step <= 5; step++) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + direction * step * 20, y }] });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(-1);
    await expect(page.getByRole("group", { name: "April", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/album$/);
    await swipe(1);
    await expect(page.getByRole("group", { name: "May", exact: true })).toBeVisible();
    await touch.detach();
  }
  await expect(page.getByRole("searchbox", { name: "Search albums" })).toHaveCount(0);
  const expansion = await search.evaluate(async (button) => {
    const field = document.getElementById(button.getAttribute("aria-controls")!)!;
    const measure = () => {
      const { left, right, y, height } = field.getBoundingClientRect();
      return { left, right, y, height };
    };
    const start = measure();
    (button as HTMLButtonElement).click();
    await new Promise(requestAnimationFrame);
    field.getBoundingClientRect();
    const transitions = field.getAnimations();
    transitions.forEach((transition) => {
      transition.pause();
      transition.currentTime = 100;
    });
    const middle = measure();
    transitions.forEach((transition) => transition.finish());
    const end = measure();
    return { start, middle, end, transitions: transitions.length };
  });
  if (reducedMotion) {
    expect(expansion.transitions).toBe(0);
    expect(expansion.middle).toEqual(expansion.end);
  } else {
    expect(expansion.middle.left).toBeLessThan(expansion.start.left);
    expect(expansion.middle.left).toBeGreaterThan(expansion.end.left);
  }
  for (const frame of [expansion.start, expansion.middle, expansion.end]) {
    expect(frame.right).toBeCloseTo(trigger.x + trigger.width, 0);
    expect(frame.y).toBeCloseTo(trigger.y, 0);
    expect(frame.height).toBeCloseTo(trigger.height, 0);
  }
  expect(expansion.start.left).toBeCloseTo(trigger.x, 0);
  const avatar = page.locator(".mobile-shell-header__avatar");
  const avatarBounds = (await avatar.boundingBox())!;
  expect(expansion.end.left).toBeLessThanOrEqual(avatarBounds.x);
  const avatarOccluded = await avatar.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return Boolean(document.elementFromPoint(x + width / 2, y + height / 2)?.closest(".mobile-header-search"));
  });
  expect(avatarOccluded).toBe(true);
  expect(await bell.boundingBox()).toEqual(bellBounds);
  expect(await year.boundingBox()).toEqual(yearBounds);
  const field = page.getByRole("searchbox", { name: "Search albums" });
  await expect(field).toBeFocused();
  await expect(page.locator("#mobile-header-search-action button[aria-expanded]")).toHaveAttribute("aria-expanded", "true");
  await field.press("Escape");
  await expect(search).toBeFocused();
  await expect.poll(async () => (await year.boundingBox())!.y).toBeCloseTo(yearBounds.y, 0);
  await search.press("Enter");
  await field.fill("First");
  await bell.focus();
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(field).toHaveCount(0);
  await expect(bell).toBeFocused();
  await search.press("Enter");
  await expect(field).toHaveValue("");
  await field.press("Escape");
  await months.nth(0).getByRole("button", { name: /May 5, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-05-05/);
});
}

for (const colorScheme of ["light", "dark"] as const) {
test(`mobile album action shadow remains visible while returning to overview in ${colorScheme}`, async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-21T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [{ id: "first", name: "First", albumDate: "2026-11-19", createdAt: "2026-11-19T12:00:00Z", owner, isPublic: true, previewMediaId: null }], hasMore: false }
      : [],
  }));
  await page.goto("/album");
  await page.getByRole("group", { name: "November", exact: true }).getByRole("button", { name: /November 19, 2026/ }).click();
  const action = page.locator(".mobile-menu-bar__add");
  await expect(action).toHaveAttribute("data-album-ring", "true");
  await expect.poll(() => action.evaluate((element) => getComputedStyle(element.parentElement!, "::after").boxShadow)).not.toBe("none");
  const bounds = (await action.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const frames: string[] = [];
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    frames.push(data);
    void cdp.send("Page.screencastFrameAck", { sessionId });
  });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForTimeout(700);
  await cdp.send("Page.stopScreencast");
  await cdp.detach();
  expect(frames.length).toBeGreaterThan(5);
  const pixels = await page.evaluate(async ({ images, x, y }) => {
    const canvas = document.createElement("canvas");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const context = canvas.getContext("2d")!;
    return Promise.all(images.map(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      return [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
    }));
  }, { images: frames, x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height + 5) });
  if (colorScheme === "light") expect(pixels[0][0]).toBeLessThan(225);
  for (const pixel of pixels) {
    for (let channel = 0; channel < 3; channel++) expect(Math.abs(pixel[channel] - pixels[0][channel])).toBeLessThanOrEqual(2);
  }
});
}

test("mobile album overview respects reduced motion and retries feed errors", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  let failing = true;
  const album = { name: "First", albumDate: "2026-11-01", createdAt: "2026-11-01T12:00:00Z",
    owner: { id: "viewer", username: "Alex" }, isPublic: true, previewMediaId: null };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    if (new URL(route.request().url()).pathname === "/api/library/album/page") {
      return failing ? route.fulfill({ status: 500, json: { title: "Error" } })
        : route.fulfill({ json: { items: [{ ...album, id: "first" }, { ...album, id: "second", name: "Second" }], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  await page.clock.fastForward(3000);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  failing = false;
  await page.getByRole("button", { name: "Try again" }).click();
  const activePreview = page.locator('.mobile-album-overview__cover[aria-hidden="false"]');
  await expect(page.locator(".mobile-album-overview__cover")).toHaveCount(2);
  const firstPreview = await activePreview.getAttribute("aria-label");
  await page.clock.fastForward(10000);
  await expect(activePreview).toHaveAttribute("aria-label", firstPreview!);
  await activePreview.focus();
  await page.keyboard.press("ArrowRight");
  await expect(activePreview).not.toHaveAttribute("aria-label", firstPreview!);
  await expect(activePreview).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("mobile album overview advances previews every 4 seconds", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  const album = { albumDate: "2026-11-01", createdAt: "2026-11-01T12:00:00Z",
    owner: { id: "viewer", username: "Alex" }, isPublic: true, previewMediaId: null };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items: [{ ...album, id: "first", name: "First" }, { ...album, id: "second", name: "Second" }], hasMore: false }
      : [],
  }));
  await page.goto("/album");
  const slides = page.locator(".mobile-album-overview__cover");
  const active = page.locator('.mobile-album-overview__cover[aria-hidden="false"]');
  await expect(slides).toHaveCount(2);
  await active.hover();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
  await page.mouse.move(0, 0);
  const firstPreview = await active.getAttribute("aria-label");
  await page.clock.runFor(3999);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  await page.clock.runFor(1);
  await expect(active).not.toHaveAttribute("aria-label", firstPreview!);
  await page.clock.runFor(4000);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
});

test("mobile album overview loops seven random albums with passive dots and landscape slides", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
    Math.random = () => 0;
  }, owner);
  const albums = Array.from({ length: 14 }, (_, index) => ({
    id: `album-${index}`, name: `Album ${index}`, albumDate: "2026-11-07",
    createdAt: `2026-11-${String(index + 1).padStart(2, "0")}T12:00:00Z`,
    owner: { ...owner, username: `Owner ${index}` }, isPublic: true, previewMediaId: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") return route.fulfill({ json: url.searchParams.has("cursor")
      ? { items: albums.slice(5), hasMore: false }
      : { items: [...albums.slice(0, 5), albums[0]], nextCursor: "next", hasMore: true } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  const preview = page.getByRole("region", { name: "Album preview", exact: true });
  const slides = preview.locator(".mobile-album-overview__cover");
  const active = preview.locator('.mobile-album-overview__cover[aria-hidden="false"]');
  const dots = preview.locator(".mobile-album-overview__dots > span");
  await expect(slides).toHaveCount(7);
  await active.hover();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
  await page.mouse.move(0, 0);
  const sampledLabels = await slides.evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")));
  expect(new Set(sampledLabels).size).toBe(7);
  expect(sampledLabels).toEqual(Array.from({ length: 7 }, (_, index) =>
    `Album ${index + 1}, Owner ${index + 1}, ${String(index + 2).padStart(2, "0")}, Nov 2026`));
  await expect(dots).toHaveCount(7);
  await expect(preview.getByRole("link")).toHaveCount(0);
  await expect(preview.getByRole("button")).toHaveCount(1);
  await expect(preview.locator(".mobile-album-overview__controls")).toHaveCount(0);
  await expect(preview.locator(".mobile-album-overview__dots")).toHaveAttribute("aria-hidden", "true");
  await expect(dots.first()).toHaveCSS("pointer-events", "none");
  await expect(dots.first()).toHaveCSS("width", "28px");
  await expect(dots.nth(1)).toHaveCSS("width", "8px");
  await expect(preview.locator(".mobile-album-overview__caption")).toHaveCount(0);
  await expect(active).toHaveAccessibleName("Album 1, Owner 1, 02, Nov 2026");

  const firstPreview = await active.getAttribute("aria-label");
  await page.clock.fastForward(3999);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  for (let index = 0; index < 7; index++) {
    await page.clock.fastForward(index === 0 ? 1 : 3500);
    await page.clock.runFor(500);
    await expect(active).toHaveAttribute("aria-label", sampledLabels[(index + 1) % 7]!);
    await expect(dots.nth((index + 1) % 7)).toHaveAttribute("data-active", "true");
  }
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  expect(await slides.evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")))).toEqual(sampledLabels);

  await active.hover();
  await page.clock.fastForward(10000);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  await active.focus();
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(1000);
  await expect(active).toHaveAttribute("aria-label", sampledLabels[6]!);
  await expect(active).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.clock.runFor(1000);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  await page.mouse.move(0, 0);
  await page.clock.fastForward(10000);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);
  await expect(active).toBeFocused();

  const dragBox = (await active.boundingBox())!;
  await page.mouse.move(dragBox.x + dragBox.width * .8, dragBox.y + dragBox.height / 2);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
  await page.mouse.down();
  expect(await active.evaluate((element) => element.getAnimations().length)).toBe(0);
  await expect(active).toHaveCSS("scale", "none");
  const pressedBox = (await active.boundingBox())!;
  expect(pressedBox.width).toBeCloseTo(dragBox.width, 1);
  expect(pressedBox.height).toBeCloseTo(dragBox.height, 1);
  await page.mouse.move(dragBox.x + dragBox.width * .2, dragBox.y + dragBox.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.clock.runFor(1000);
  await expect(active).not.toHaveAttribute("aria-label", firstPreview!);
  await expect(page).toHaveURL(/\/album$/);
  await active.focus();
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(1000);
  await expect(active).toHaveAttribute("aria-label", firstPreview!);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(active).toHaveAccessibleName("Album 1, Owner 1, 02, Nov 2026");
  for (const { width, height } of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 768, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize({ width, height });
    const viewport = preview.locator(".mobile-album-overview__viewport");
    const box = (await viewport.boundingBox())!;
    const dotsContainer = preview.locator(".mobile-album-overview__dots");
    const dotsBox = (await dotsContainer.boundingBox())!;
    expect(box.height).toBeGreaterThan(0);
    expect(box.height).toBeLessThanOrEqual(box.width / 1.5 + 1);
    const overview = page.locator(".mobile-albums-page");
    const overviewBox = (await overview.boundingBox())!;
    const legend = overview.locator(".mobile-album-overview__legend");
    const legendBox = (await legend.boundingBox())!;
    expect(legendBox.y + legendBox.height, `legend bottom at ${width}x${height}`).toBeLessThanOrEqual(overviewBox.y + overviewBox.height);
    await expect(legend).toBeInViewport({ ratio: 1 });
    const introBox = (await preview.locator("..").boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(introBox.y + introBox.height + 1);
    expect(dotsBox.x + dotsBox.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
    expect(box.y + box.height - dotsBox.y - dotsBox.height).toBeCloseTo(12, 0);
    await expect(dotsContainer).toHaveCSS("background-color", "rgba(0, 0, 0, 0.5)");
    await expect(dotsContainer).toHaveCSS("backdrop-filter", "blur(8px)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
        await preview.screenshot({ path: test.info().outputPath(`album-preview-${colorScheme}.png`) });
      }
    }
  }
  await active.click();
  await expect(page).toHaveURL(/\/album\?date=2026-11-07$/);
});

test("mobile album gallery edges align with its footer", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const createdAt = "2026-11-21T04:00:00Z";
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  const album = { id: "gutter", name: "Gallery gutter", owner, createdAt, albumDate: "2026-11-21",
    isPublic: true, mediaCount: 2, previewMediaId: null };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/gutter") return route.fulfill({ json: album });
    if (path === "/api/library/album/gutter/media") return route.fulfill({ json: {
      offset: 0, total: 2, items: ["one", "two"].map((id) => ({
        id, mediaKind: "image", originalFilename: `${id}.png`, createdAt,
      })),
    } });
    if (path.endsWith("/file")) return route.fulfill({ contentType: "image/svg+xml", body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
    return route.fulfill({ json: [] });
  });

  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    for (const retained of [false, true]) {
      await page.goto(retained ? "/album?date=2026-11-21" : "/album/gutter");
      if (retained) await page.getByRole("link", { name: "Open album Gallery gutter" }).click();
      const grid = page.locator(".mobile-album-masonry__grid");
      const footer = page.locator(".mobile-album-detail__footer");
      await expect(grid.locator(".mobile-album-masonry__tile")).toHaveCount(2);
      await expect(footer).toBeVisible();
      const gridBounds = (await grid.boundingBox())!;
      const footerBounds = (await footer.boundingBox())!;
      expect(Math.abs(gridBounds.x - footerBounds.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(gridBounds.x + gridBounds.width - footerBounds.x - footerBounds.width)).toBeLessThanOrEqual(1);
    }
  }
});

test("mobile gallery reveals the first media page from both sides of the masonry grid", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const createdAt = "2026-11-21T04:00:00Z";
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  let releaseMedia!: () => void;
  const mediaReady = new Promise<void>((resolve) => { releaseMedia = resolve; });
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/entrance") return route.fulfill({ json: {
      id: "entrance", name: "Gallery entrance", owner, createdAt, isPublic: true, mediaCount: 3, previewMediaId: null,
    } });
    if (path === "/api/library/album/entrance/media") {
      await mediaReady;
      return route.fulfill({ json: {
        offset: 0, total: 3, items: ["one", "two", "three"].map((id) => ({
          id, mediaKind: "image", originalFilename: `${id}.png`, createdAt,
        })),
      } });
    }
    if (path.endsWith("/file")) return route.fulfill({ contentType: "image/svg+xml", body:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="teal"/></svg>' });
    return route.fulfill({ json: { items: [] } });
  });
  try {
    await page.goto("/album/entrance");
    const gallery = page.getByRole("tabpanel", { name: "Gallery" });
    await expect(gallery.getByText("Loading media...")).toBeVisible();
    const entrance = gallery.evaluate((panel) => new Promise<boolean>((resolve) => {
      const deadline = performance.now() + 3000;
      const sample = () => {
        const [left, right] = Array.from(panel.querySelectorAll(".mobile-album-masonry__content"), (tile) => {
          const { opacity, transform } = getComputedStyle(tile);
          return { opacity: Number(opacity), x: new DOMMatrixReadOnly(transform === "none" ? undefined : transform).m41 };
        });
        if (left && right && left.x < -1 && right.x > 1 && left.opacity > right.opacity) resolve(true);
        else if (performance.now() >= deadline) resolve(false);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    releaseMedia();
    expect(await entrance).toBe(true);
    const [left, right, fullRow] = await gallery.locator(".mobile-album-masonry__tile").all();
    await expect(left).toHaveCSS("grid-column", "1 / span 1");
    await expect(right).toHaveCSS("grid-column", "2 / span 1");
    await expect(fullRow).toHaveCSS("grid-column", "1 / span 2");
    await expect(fullRow.locator(".mobile-album-masonry__content")).toHaveCSS("opacity", "1");
    await expect(gallery.getByText("Loading media...")).toHaveCount(0);
  } finally {
    releaseMedia();
  }
});

test("gallery images show independent placeholders until each request settles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const createdAt = "2026-11-21T04:00:00Z";
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const second = new Promise<void>((resolve) => { releaseSecond = resolve; });
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/loading") return route.fulfill({ json: {
      id: "loading", name: "Loading album", owner, createdAt, isPublic: true, mediaCount: 2, previewMediaId: null,
    } });
    if (path === "/api/library/album/loading/media") return route.fulfill({ json: {
      offset: 0, total: 2, items: ["first", "second"].map((id) => ({
        id, mediaKind: "image", originalFilename: `${id}.png`, createdAt,
      })),
    } });
    if (path.endsWith("/first/file") || path.endsWith("/second/file")) {
      await (path.endsWith("/first/file") ? first : second);
      return route.fulfill({ contentType: "image/svg+xml", body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="teal"/></svg>' });
    }
    return route.fulfill({ json: { items: [] } });
  });
  try {
    await page.goto("/album/loading");
    await page.getByRole("tab", { name: "Gallery" }).click();
    const gallery = page.getByRole("tabpanel", { name: "Gallery" });
    const firstImage = gallery.getByRole("button", { name: "first.png" }).locator("img");
    const secondImage = gallery.getByRole("button", { name: "second.png" }).locator("img");
    await expect(firstImage).toHaveAttribute("data-image-state", "loading");
    await expect(secondImage).toHaveAttribute("data-image-state", "loading");
    await expect(firstImage).toHaveCSS("animation-name", "none");
    await page.evaluate(() => { document.documentElement.dataset.mobileTheme = "light"; });
    const placeholder = await firstImage.evaluate((image) => ({
      background: getComputedStyle(image).backgroundColor,
      width: image.getBoundingClientRect().width,
      height: image.getBoundingClientRect().height,
    }));
    expect(placeholder.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(placeholder.width).toBeGreaterThan(0);
    expect(placeholder.height).toBeGreaterThan(0);
    await page.evaluate(() => { document.documentElement.dataset.mobileTheme = "dark"; });
    await expect.poll(() => firstImage.evaluate((image) => getComputedStyle(image).backgroundColor))
      .not.toBe(placeholder.background);
    releaseFirst();
    await expect(firstImage).toHaveAttribute("data-image-state", "loaded");
    await expect(secondImage).toHaveAttribute("data-image-state", "loading");
    releaseSecond();
    await expect(secondImage).toHaveAttribute("data-image-state", "loaded");
  } finally {
    releaseFirst();
    releaseSecond();
  }
});

function observeTitleSwap(card: Locator) {
  return card.evaluate((element) => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 3000;
    function sample() {
      const title = element.querySelector(".album-date-card__name");
      const incoming = title?.querySelector('[data-slot="swapping-text-in"]');
      const swapping = Boolean(title && incoming && Number(getComputedStyle(title).opacity) > 0
        && getComputedStyle(incoming).transform !== "none");
      if (swapping || performance.now() >= deadline) resolve(swapping);
      else requestAnimationFrame(sample);
    }
    sample();
  }));
}

test("album calendar uses circular day cells with dots and red selection outlines", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-21T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" },
      accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  const items = [
    { id: "one", name: "One", owner, createdAt: "2026-11-05T04:00:00Z", isPublic: false, previewMediaId: null, mediaCount: 0 },
    { id: "two-a", name: "Two A", owner, createdAt: "2026-11-06T04:00:00Z", isPublic: false, previewMediaId: null, mediaCount: 0 },
    { id: "two-b", name: "Two B", owner, createdAt: "2026-11-06T03:00:00Z", isPublic: false, previewMediaId: null, mediaCount: 0 },
  ];
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page" ? { items, hasMore: false } : [],
  }));
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/album?date=2026-11-21");
    await expect(page.locator(".album-date-view__day[data-has-albums]")).toHaveCount(2);
    await page.getByRole("group", { name: "Album dates" }).getByRole("button", { name: "November 2026" }).click();
    const sheet = page.getByRole("dialog", { name: "Select date" });
    await expect(sheet.getByRole("grid")).toBeVisible();
    const geometry = await sheet.locator(".rdp-week").evaluateAll((weeks) => weeks.map((week) =>
      Array.from(week.querySelectorAll<HTMLButtonElement>(".rdp-day_button"), (button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x, y, width, height };
      }),
    ));
    expect(geometry.length).toBeGreaterThanOrEqual(4);
    for (const [rowIndex, row] of geometry.entries()) {
      expect(row).toHaveLength(7);
      for (const [columnIndex, day] of row.entries()) {
        expect(Math.abs(day.width - day.height)).toBeLessThan(1);
        const right = row[columnIndex + 1];
        const below = geometry[rowIndex + 1]?.[columnIndex];
        if (right) expect(right.x - (day.x + day.width)).toBeGreaterThanOrEqual(6);
        if (below) expect(below.y - (day.y + day.height)).toBeGreaterThanOrEqual(6);
      }
    }
    const markers = await sheet.locator(".rdp-day_button").evaluateAll((buttons) => buttons.map((button) => {
      const dot = getComputedStyle(button, "::before");
      const day = button.closest(".rdp-day");
      const hasAlbums = day?.classList.contains("album-date-sheet__heat-1")
        || day?.classList.contains("album-date-sheet__heat-2")
        || day?.classList.contains("album-date-sheet__heat-3");
      const dotVisible = dot.content !== "none" && dot.content !== "normal";
      return {
        borderRadius: getComputedStyle(button).borderRadius,
        dotVisible,
        dotIsCircular: !dotVisible || dot.borderRadius === "50%",
        hasAlbums: Boolean(hasAlbums),
      };
    }));
    expect(markers.length).toBeGreaterThan(28);
    expect(markers.filter((marker) => marker.borderRadius !== "50%" || !marker.dotIsCircular
      || marker.dotVisible !== marker.hasAlbums)).toEqual([]);
    expect(markers.some((marker) => marker.dotVisible)).toBe(true);
    expect(markers.some((marker) => !marker.dotVisible)).toBe(true);
    const selectedDay = sheet.locator(".rdp-selected .rdp-day_button");
    await page.keyboard.press("Tab");
    await selectedDay.focus();
    const selectedFocus = await selectedDay.evaluate((button) => ({
      outlineStyle: getComputedStyle(button).outlineStyle,
      selectedBorder: getComputedStyle(button, "::after").borderTopColor,
    }));
    const dangerColor = await sheet.evaluate((dialog) =>
      getComputedStyle(dialog).getPropertyValue("--danger").trim());
    const expectedDangerColor = await sheet.evaluate((dialog, color) => {
      const probe = document.createElement("span");
      probe.style.color = color;
      dialog.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    }, dangerColor);
    expect(selectedFocus).toEqual({ outlineStyle: "none", selectedBorder: expectedDangerColor });
  }
});

test("mobile date push keeps frames adjacent and ignores horizontal cover swipes", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 520 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  let releaseSecondCover!: () => void;
  const secondCoverReady = new Promise<void>((resolve) => { releaseSecondCover = resolve; });
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [{
      id: "one", name: "One", owner, createdAt: "2026-11-21T03:00:00Z", previewMediaId: "one", mediaCount: 1, isPublic: false,
    }, {
      id: "two", name: "Two", owner: { ...owner, username: "Jamie" }, createdAt: "2026-11-19T03:00:00Z", previewMediaId: "two", mediaCount: 1, isPublic: false,
    }, {
      id: "one-next", name: "Coast", owner, createdAt: "2026-11-21T02:00:00Z", previewMediaId: "one-next", mediaCount: 1, isPublic: false,
    }, {
      id: "two-next", name: "Mountains", owner: { ...owner, username: "Jamie" }, createdAt: "2026-11-19T02:00:00Z", previewMediaId: "two-next", mediaCount: 1, isPublic: false,
    }], hasMore: false } });
    if (path.endsWith("/file")) {
      if (/\/(two|one-next|two-next)\/file$/.test(path)) await secondCoverReady;
      return route.fulfill({ contentType: "image/png", body: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64") });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  const mobile = page.locator(".mobile-albums-page");
  await expect(mobile.locator(".album-date-card--featured img")).toBeVisible();
  const bar = page.getByRole("group", { name: "Album dates" });
  const featuredCard = mobile.locator(".album-date-card--featured:not([inert] *)");
  const compactCard = mobile.locator(".album-date-card--compact:not([inert] *)");
  await expect(compactCard.locator(".album-date-card__text")).toHaveAttribute("data-cover-pending", "true");
  const swaps = [featuredCard, compactCard].map(observeTitleSwap);
  await featuredCard.evaluate((element) => element.setAttribute("data-test-card", "original"));
  await bar.getByRole("button", { name: "Thursday, November 19, 2026" }).click();
  expect(await Promise.all(swaps)).toEqual([true, true]);
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  await expect(featuredCard).toHaveAttribute("data-test-card", "original");
  await expect(featuredCard.locator(".album-date-card__name")).toContainText("Two");
  await expect(featuredCard.locator('.album-date-card__name [data-slot="swapping-text-out"]').first()).toBeVisible();
  await expect(featuredCard.locator(".album-date-card__name")).toHaveCSS("opacity", "1");
  await expect(featuredCard.locator(".album-date-card__preview[data-cover-loading]")).toBeVisible();
  await expect(featuredCard.locator(".album-date-card__name")).toHaveCSS("opacity", "1");
  releaseSecondCover();
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(featuredCard).toHaveAttribute("data-test-card", "original");
  const checkPush = async (expectedDuration: number) => {
    const exit = mobile.locator("[data-date-push-exit]");
    await expect(exit).toHaveCount(1);
    const measurements = await mobile.evaluate((root) => {
      const outgoing = root.querySelector<HTMLElement>("[data-date-push-exit]")!;
      const incoming = root.querySelector<HTMLElement>(".album-date-view__body:not([data-date-push-exit])")!;
      const frames = Array.from(incoming.querySelectorAll<HTMLElement>(
        ".album-date-view__main-frame:not([inert]), .album-date-view__sub-frame:not([inert]), .empty-state",
      ));
      const durations = [outgoing, ...frames].map((element) => {
        const animation = element.getAnimations().find((item) => item.effect instanceof KeyframeEffect && item.effect.getKeyframes().some((frame) => frame.transform))!;
        const duration = animation.effect!.getComputedTiming().endTime;
        animation.pause();
        animation.currentTime = duration / 2;
        return duration;
      });
      const a = outgoing.getBoundingClientRect();
      const b = incoming.getBoundingClientRect();
      const offset = new DOMMatrixReadOnly(getComputedStyle(frames[0]).transform).m41;
      outgoing.getAnimations().forEach((animation) => animation.finish());
      return {
        gap: Math.max(a.left, b.left + offset) - Math.min(a.right, b.right + offset),
        width: Math.abs(a.width - b.width),
        durations,
      };
    });
    expect(Math.abs(measurements.gap)).toBeLessThan(1);
    expect(measurements.width).toBeLessThan(1);
    expect(measurements.durations.every((duration) => duration === expectedDuration)).toBe(true);
    await expect(exit).toHaveCount(0);
  };
  await bar.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  await checkPush(500);
  await expect(mobile.locator(".album-date-view__main-frame, .album-date-view__sub-frame")).toHaveCount(0);
  await expect(mobile.locator(".empty-state")).toBeVisible();
  const empty = mobile.locator(".empty-state");
  await empty.evaluate((element) => element.setAttribute("data-test-empty", "original"));
  await bar.getByRole("button", { name: "Wednesday, November 18, 2026" }).click();
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  await expect(empty).toHaveAttribute("data-test-empty", "original");
  await bar.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await checkPush(200);
  await bar.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  await checkPush(500);
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(1);
  await featuredCard.evaluate((element) => element.setAttribute("data-test-card", "during-push"));
  await bar.getByRole("button", { name: "Thursday, November 19, 2026" }).click();
  await expect(featuredCard).toHaveAttribute("data-test-card", "during-push");
  await expect(featuredCard.locator('.album-date-card__name [data-slot="swapping-text-out"]').first()).toBeVisible();
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  const image = mobile.locator(".album-date-card--featured img");
  const bounds = (await image.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * .4, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * .4 + 85, bounds.y + bounds.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(bar.getByRole("button", { name: "Saturday, November 21, 2026" })).toHaveAttribute("aria-pressed", "true");
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  const cover = (await image.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = cover.x + cover.width / 2;
  const y = cover.y + cover.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let delta = 20; delta <= 100; delta += 20)
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + delta, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(bar.getByRole("button", { name: "Saturday, November 21, 2026" })).toHaveAttribute("aria-pressed", "true");
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  await touch.detach();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  await expect(mobile.locator(".album-date-card--featured img")).toBeVisible();
});

test("mobile album date stays fixed after horizontal swipes from an empty date", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 520 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "false");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page" ? { items: [{
      id: "one", name: "One", owner, createdAt: "2026-11-21T03:00:00Z", mediaCount: 1, isPublic: false,
    }], hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-21");
  const mobile = page.locator(".mobile-albums-page");
  const bar = page.getByRole("group", { name: "Album dates" });
  await expect(bar.getByRole("button", { name: "Saturday, November 21, 2026" })).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  const body = mobile.locator(".album-date-view__body");
  await expect(body).toBeVisible();
  const bounds = (await body.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  for (const direction of [-1, 1]) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let distance = 20; distance <= 100; distance += 20)
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: x + direction * distance, y }],
      });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(bar.getByRole("button", { name: "Friday, November 20, 2026" })).toHaveAttribute("aria-pressed", "true");
      await expect(body).toBeVisible();
  }
  await touch.detach();
});

test.describe("mobile album touch action", () => {
test.use({ hasTouch: true, isMobile: true });

test("mobile album add ring supports swipe, hold, keyboard and idle reset", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page" ? { items: Array.from({ length: 5 }, (_, index) => ({
      id: `album-${index}`, name: `Album ${index + 1}`, owner, createdAt: `2026-11-21T0${4 - index}:00:00Z`,
      mediaCount: 1, isPublic: false,
    })), hasMore: false } : [] });
  });
  await page.goto("/album");
  const action = page.locator(".mobile-menu-bar__add");
  const ring = action.locator(".mobile-menu-bar__album-progress");
  await expect(action).toHaveAccessibleDescription(/Album 1 of 5/);
  await expect(ring).toHaveAttribute("stroke-dashoffset", "0.8");
  await action.focus();
  await action.press("ArrowUp");
  await expect(action).toHaveAccessibleName("Add album");
  await page.getByRole("button", { name: "Next album: Album 2" }).click();
  await expect(action).toHaveAccessibleDescription(/Album 2 of 5/);
  await expect(ring).toHaveAttribute("stroke-dashoffset", "0.6");
  const bounds = (await action.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 45 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(action).toHaveAccessibleName("Move up");
  await expect(action.locator(".mobile-menu-bar__move-up")).toHaveCSS("opacity", "1");
  await page.touchscreen.tap(x, y);
  await expect(action).toHaveAccessibleDescription(/Album 1 of 5/);
  await page.getByRole("button", { name: "Next album: Album 2" }).click();
  await action.focus();
  await action.press("ArrowUp");
  await expect(action).toHaveAccessibleName("Move up");
  await expect(action).toHaveAccessibleName("Add album", { timeout: 3000 });
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(550);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(action).toHaveAccessibleName("Move up");
  await action.press("Enter");
  await expect(action).toHaveAccessibleDescription(/Album 1 of 5/);
  await page.getByRole("button", { name: "Next album: Album 2" }).click();
  await page.touchscreen.tap(x, y);
  await expect(page.getByRole("dialog", { name: "New album" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await touch.detach();
});
});

test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

test("mobile album animates both metadata rows on enter and return and preserves populated-date swaps", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 670 });
  await page.emulateMedia({ colorScheme: "dark" });
  const createdAt = "2026-11-21T04:00:00Z";
  await page.clock.setFixedTime(new Date(createdAt));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  const album = { id: "riverside", name: "Riverside", owner, createdAt, isPublic: true, previewMediaId: "cover", mediaCount: 0 };
  const earlier = { ...album, id: "coast", name: "Coast", owner: { ...owner, username: "Jamie" },
    createdAt: "2026-11-20T04:00:00Z", previewMediaId: null };
  const albums = [album, { ...album, id: "forest", name: "Forest", previewMediaId: null }, earlier,
    { ...earlier, id: "mountains", name: "Mountains" }];
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      void transition.ready.then(() => {
        const returning = location.pathname === "/album";
        document.documentElement.dataset[returning ? "returningAlbumText" : "enteringAlbumText"] = JSON.stringify(
          ["mobile-album-title", "mobile-album-byline"].map((name) =>
            document.getAnimations().some(({ effect }) => effect instanceof KeyframeEffect
            && effect.pseudoElement === `::view-transition-group(${name})`
            && effect.getKeyframes().some((frame) => frame.transform))),
        );
        if (returning) {
          void transition.finished.then(() => { document.documentElement.dataset.albumReturnFinished = "true"; });
        }
      }, () => {});
      return transition;
    };
  }, owner);
  let releaseCover!: () => void;
  const coverReady = new Promise<void>((resolve) => { releaseCover = resolve; });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: albums, hasMore: false } });
    if (path === "/api/library/album/riverside") return route.fulfill({ json: album });
    if (path.endsWith("/cover/file")) {
      await coverReady;
      return route.fulfill({ contentType: "image/png", body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64",
      ) });
    }
    return route.fulfill({ json: { items: [], total: 0, hasMore: false } });
  });
  const list = page.locator(".mobile-albums-page");
  const open = page.getByRole("link", { name: "Open album Riverside" });
  try {
    await page.goto("/album", { waitUntil: "domcontentloaded" });
    await open.waitFor();
    test.skip(await list.count() === 0, "Mobile app only");
    const featured = list.locator("article.album-date-card--featured");
    await expect(featured.locator(".album-date-card__preview")).toHaveAttribute("data-cover-pending", "true");
    await expect(featured.locator(".album-date-card__avatar-group")).toHaveCount(0);
    await open.click();
    await expect(page.getByRole("heading", { name: "Riverside", level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-entering-album-text", "[false,false]");
    const detailTitle = page.getByRole("heading", { name: "Riverside", level: 1 });
    const byline = page.locator(".mobile-album-detail__byline");
    const sheet = page.locator(".mobile-album-detail__card");
    const headerBounds = (await page.locator(".mobile-shell-header").boundingBox())!;
    const sheetBounds = (await sheet.boundingBox())!;
    expect(sheetBounds.y).toBeCloseTo(headerBounds.y + headerBounds.height);
    await expect(page.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true");
    await expect(byline).toHaveText("Hanoi, Vietnam");
    const pin = byline.locator(".mobile-album-detail__location svg path");
    await expect(pin).toHaveAttribute("fill", "currentColor");
    await expect(pin).toHaveAttribute("fill-rule", "evenodd");
    const typography = (element: Element) => {
      const { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing } = getComputedStyle(element);
      return { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing };
    };
    const detailTypography = await Promise.all([
      detailTitle.evaluate(typography),
      byline.evaluate(typography),
    ]);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-returning-album-text", "[false,false]");
    await expect(page.locator("html")).toHaveAttribute("data-album-return-finished", "true");
    await expect(featured.locator(".album-date-card__preview")).toHaveAttribute("data-cover-pending", "true");
    await expect(featured.locator(".album-date-card__name")).toHaveCSS("opacity", "1");
    await expect(featured.locator(".album-date-card__text")).not.toContainText("Alex");
    await expect(featured.locator(".album-date-card__byline")).toHaveText("Hanoi, Vietnam");
    expect(await Promise.all([
      featured.locator(".album-date-card__name").evaluate(typography),
      featured.locator(".album-date-card__byline").evaluate(typography),
    ])).toEqual(detailTypography);

    const swaps = [featured, list.locator(".album-date-card--compact")].map(observeTitleSwap);
    const dates = page.getByRole("group", { name: "Album dates" });
    await dates.getByRole("button", { name: "Friday, November 20, 2026" }).click();
    await expect(featured.getByRole("heading", { name: "Coast" })).toBeVisible();
    expect(await Promise.all(swaps)).toEqual([true, true]);
  } finally {
    releaseCover();
  }
});

test("mobile album return never makes the document scrollable", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium");
  await page.setViewportSize({ width: 390, height: 670 });
  const createdAt = "2026-11-21T04:00:00Z";
  await page.clock.setFixedTime(new Date(createdAt));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  const album = { id: "riverside", name: "Riverside", owner, createdAt, isPublic: true, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      void transition.ready.then(() => {
        if (location.pathname !== "/album") return;
        document.documentElement.dataset.albumReturnTransition = "active";
        let maxOverflow = 0;
        let maxScroll = 0;
        const sample = () => {
          maxOverflow = Math.max(maxOverflow, document.documentElement.scrollHeight - document.documentElement.clientHeight);
          maxScroll = Math.max(maxScroll, window.scrollY);
          if (document.documentElement.dataset.albumReturnTransition) requestAnimationFrame(sample);
          else document.documentElement.dataset.albumReturnScroll = JSON.stringify({ maxOverflow, maxScroll });
        };
        sample();
        void transition.finished.then(() => { delete document.documentElement.dataset.albumReturnTransition; });
      });
      return transition;
    };
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album, { ...album, id: "second", name: "Second" }], hasMore: false } });
    if (path === "/api/library/album/riverside") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  await page.getByRole("link", { name: "Open album Riverside" }).click();
  await expect(page.getByRole("heading", { name: "Riverside", level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-album-return-scroll", /.+/);
  const result = JSON.parse((await page.locator("html").getAttribute("data-album-return-scroll"))!);
  expect(result).toEqual({ maxOverflow: 0, maxScroll: 0 });
  await page.setViewportSize({ width: 390, height: 390 });
  const list = page.locator(".mobile-albums-page");
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("album date sheet shows only heatmap and swipes between months", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);

  const album = (id: string, createdAt: string) => ({
    id, name: id, owner, createdAt, previewMediaId: id, mediaCount: 1, caption: "", isPublic: false,
  });
  const items = [
    album("one-album", "2026-11-05T04:00:00Z"),
    album("two-albums-a", "2026-11-06T04:00:00Z"),
    album("two-albums-b", "2026-11-06T03:00:00Z"),
    album("selected-a", "2026-11-07T04:00:00Z"),
    album("selected-b", "2026-11-07T03:00:00Z"),
    album("selected-c", "2026-11-07T02:00:00Z"),
  ];
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page"
      ? { items, hasMore: false, nextCursor: null }
      : [] });
  });

  await page.goto("/album");
  const bar = page.getByRole("group", { name: "Album dates" });
  const selectedDate = bar.getByRole("button", { name: "Saturday, November 7, 2026" });
  await selectedDate.click();
  await expect(selectedDate).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "November 2026" }).click();

  const sheet = page.getByRole("dialog", { name: "Select date" });
  const calendar = sheet.getByRole("grid");
  await expect(calendar).toHaveAttribute("aria-label", "November 2026");
  await expect(sheet.getByRole("combobox")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /November 5th, 2026, 1 album/ }).locator(".."))
    .toHaveClass(/album-date-sheet__heat-1/);
  await expect(sheet.getByRole("button", { name: /November 6th, 2026, 2 albums/ }).locator(".."))
    .toHaveClass(/album-date-sheet__heat-2/);
  await expect(sheet.getByRole("button", { name: /November 7th, 2026, selected/ }).locator(".."))
    .toHaveClass(/album-date-sheet__heat-3/);
  await expect(sheet.locator(".rdp-month_caption")).toBeHidden();
  await expect(sheet.getByRole("button", { name: /previous month/i })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /next month/i })).toHaveCount(0);
  const bounds = (await calendar.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let offset = 20; offset <= 100; offset += 20) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + offset, y }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(calendar).toHaveAttribute("aria-label", "October 2026");
  await touch.detach();
});

for (const width of [390, 1280]) {
  const responsiveTest = test.extend({ hasTouch: width === 390 });
  responsiveTest(`album list shows two covers for the selected local date at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 520 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);

    const album = (id: string, name: string, createdAt: string) => ({
      id, name, owner, createdAt, previewMediaId: id, mediaCount: 1, caption: "", isPublic: false,
    });
    const items = [
      album("today-a", "Mountain weekend", "2026-11-21T03:00:00Z"),
      { ...album("today-b", "The coast", "2026-11-20T19:00:00Z"), owner: { ...owner, username: "Jamie" } },
      album("today-c", "Third album", "2026-11-20T18:00:00Z"),
      album("yesterday", "City mornings", "2026-11-20T09:00:00Z"),
      album("yesterday-b", "Riverside", "2026-11-20T08:00:00Z"),
      album("single", "Solo album", "2026-11-19T08:00:00Z"),
      album("future-day", "Future album", "2026-11-22T04:00:00Z"),
      album("previous-month", "October album", "2026-10-31T04:00:00Z"),
      album("next-month", "December album", "2026-12-01T04:00:00Z"),
    ];
    let feedRequests = 0;
    let releaseOlderPage!: () => void;
    const olderPageReady = new Promise<void>((resolve) => { releaseOlderPage = resolve; });
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/library/album/page") {
        feedRequests++;
        if (new URL(route.request().url()).searchParams.has("cursor")) {
          if (width === 390) await olderPageReady;
          return route.fulfill({ json: {
            items: Array.from({ length: 5 }, (_, index) =>
              album(`older-${index}`, "February album", "2024-02-14T04:00:00Z")),
            hasMore: false, nextCursor: null,
          } });
        }
        return route.fulfill({ json: { items, hasMore: true, nextCursor: "more" } });
      }

      if (path === "/api/library/album/today-a") return route.fulfill({ json: items[0] });
      if (path === "/api/library/album/today-a/media") return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
      if (path === "/api/library/album/yesterday-b") return route.fulfill({ json: items[4] });
      if (path === "/api/library/album/yesterday-b/media") return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
      if (path.endsWith("/file")) {
        return route.fulfill({ contentType: "image/png", body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64",
        ) });
      }
      return route.fulfill({ json: [] });
    });

    await page.goto("/album");
    const bar = page.getByRole("group", { name: "Album dates" });
    const monthTrigger = bar.getByRole("button", { name: "November 2026" });
    const featured = page.getByRole("link", { name: "Open album Mountain weekend" });
    const compact = page.locator("button.album-date-card--compact:not([inert] *)");
    const today = bar.getByRole("button", { name: "Saturday, November 21, 2026" });
    await expect(today).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
    await expect(today).toHaveAttribute("data-has-albums", "true");
    const mobileApp = await page.locator(".mobile-albums-page").count() > 0;
    if (!mobileApp && width === 390) {
      await monthTrigger.tap();
      const sheet = page.getByRole("dialog", { name: "Select date" });
      const panel = sheet.locator("section");
      await expect(sheet.getByRole("grid")).toBeVisible();
      await expect(panel).toHaveCSS("transform", "none");
      const restingBounds = await panel.boundingBox();
      await expect(sheet.getByRole("button", { name: "Done" })).toBeDisabled();
      releaseOlderPage();
      await expect(sheet.getByRole("button", { name: "Done" })).toBeEnabled();
      expect(await panel.boundingBox()).toEqual(restingBounds);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }
    await expect(featured).toBeVisible();
    await expect(compact).toHaveAttribute("aria-label", "Next album: The coast");
    const pressPreview = compact.locator(".album-date-card__preview");
    await compact.hover();
    await page.mouse.down();
    await expect.poll(() => pressPreview.evaluate((element) => Number(getComputedStyle(element).scale))).toBeCloseTo(1.03, 3);
    await expect(compact).toHaveCSS("scale", /^(1|none)$/);
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect.poll(() => pressPreview.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
    await compact.focus();
    await page.keyboard.down("Space");
    await expect.poll(() => pressPreview.evaluate((element) => Number(getComputedStyle(element).scale))).toBeCloseTo(1.03, 3);
    await compact.evaluate((element) => (element as HTMLElement).blur());
    await page.keyboard.up("Space");
    if (width === 390) {
      const bounds = (await compact.boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }] });
      await expect.poll(() => pressPreview.evaluate((element) => Number(getComputedStyle(element).scale))).toBeCloseTo(1.03, 3);
      await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      await expect.poll(() => pressPreview.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
      await touch.detach();
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await compact.focus();
    await page.keyboard.down("Space");
    expect(await pressPreview.evaluate((element) => element.getAnimations().length)).toBe(0);
    await compact.evaluate((element) => (element as HTMLElement).blur());
    await page.keyboard.up("Space");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator(".gallery-page__actions")).toHaveCount(0);
    const title = page.getByRole("heading", { name: "Mountain weekend" });
    const featuredOwner = page.locator(".album-date-card--featured .album-date-card__owner");
    const frame = page.getByRole("article").filter({ has: title });
    await expect(frame).toHaveCSS("padding-inline-start", "12px");
    const metadataLine = mobileApp ? frame.locator(".album-date-card__byline") : featuredOwner;
    await expect(metadataLine).toHaveText(mobileApp ? "Hanoi, Vietnam" : "Alex");
    await expect(frame.getByRole("link", { name: "Open album Mountain weekend" })).toBeVisible();
    await title.hover();
    await expect(title).toHaveCSS("text-decoration-line", "none");
    await title.click();
    await expect(page).toHaveURL(/\/album$/);
    await expect(featured.locator("svg.lucide-send-horizontal")).toHaveCount(1);
    await expect(compact).toBeVisible();
    await expect(page.getByRole("heading", { name: "Discover" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Third album" })).toHaveCount(0);
    const rail = bar.locator(".album-date-view__days");
    const bounds = (await rail.boundingBox())!;
    const gallery = (await page.getByRole("main", { name: "Album" }).boundingBox())!;
    expect(bounds.x).toBeCloseTo(gallery.x);
    expect(bounds.width).toBeCloseTo(gallery.width);
    if (width === 390) {
      expect(bounds.x).toBe(0);
      expect(bounds.width).toBe(width);
    }
    await expect(bar.locator(".album-date-view__month")).toHaveText("November 2026");
    const days = rail.getByRole("button");
    await expect(days).toHaveCount(21);
    await expect(days.first()).toHaveAttribute("data-date", "2026-11-01");
    await expect(days.last()).toHaveAttribute("data-date", "2026-11-21");
    const hasClippedEdges = await rail.evaluate((railElement) => {
      const frame = railElement.getBoundingClientRect();
      const days = Array.from(railElement.querySelectorAll("button"), (button) => button.getBoundingClientRect());
      return days.some((day) => day.left < frame.left && day.right > frame.left)
        || days.some((day) => day.left < frame.right && day.right > frame.right);
    });
    expect(hasClippedEdges).toBe(true);

    const initialLeft = await rail.evaluate((element) => element.scrollLeft);
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2 + 85, bounds.y + bounds.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeLessThan(initialLeft - 50);
    await expect(today).toHaveAttribute("aria-pressed", "true");

    if (width === 390) {
      const touchLeft = await rail.evaluate((element) => element.scrollLeft);
      const touch = await page.context().newCDPSession(page);
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let offset = 20; offset <= 100; offset += 20)
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - offset, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeGreaterThan(touchLeft + 40);
      await expect(today).toHaveAttribute("aria-pressed", "true");
      await touch.detach();
    }

    if (mobileApp) {
      const monthLabel = bar.getByText("November 2026", { exact: true });
      await expect(monthLabel).toBeVisible();
      await expect(monthTrigger).toHaveCount(0);
      await monthLabel.click();
      await expect(page.getByRole("dialog", { name: "Select date" })).toHaveCount(0);
    } else {
      await monthTrigger.click();
      const picker = page.getByRole("dialog", { name: "Select date" });
      const done = picker.getByRole("button", { name: "Done" });
      const singleAlbumDay = picker.getByRole("button", { name: /November 19th, 2026.*1 album/ });
      const occupiedDay = picker.getByRole("button", { name: /November 20th, 2026.*2 albums/ });
      const selectedDay = picker.getByRole("button", { name: /November 21st, 2026, selected/ });
      const calendar = picker.getByRole("grid");
      const outlineStyle = (day: Locator, property: string) => day.evaluate((element, name) =>
        getComputedStyle(element, "::after").getPropertyValue(name), property);
      await expect(picker.getByRole("combobox")).toHaveCount(0);
      await expect(calendar).toHaveAttribute("aria-label", "November 2026");
      await expect(picker.getByRole("button", { name: /November 22nd, 2026/ })).toBeDisabled();
      await expect(done).toHaveClass(/btn--primary/);
      await expect(done).toHaveCSS("border-top-width", "0px");
      const footer = picker.locator("footer");
      await expect(footer).toHaveCSS("border-top-width", "0px");
      await expect(footer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(footer).toHaveCSS("box-shadow", "none");
      await expect(singleAlbumDay).toHaveCSS("background-color", "rgb(54, 36, 23)");
      await expect(occupiedDay.locator("..")).toHaveClass(/album-date-sheet__heat-2/);
      await expect(occupiedDay).toHaveCSS("background-color", "rgb(111, 94, 84)");
      await expect(occupiedDay).toHaveCSS("color", "rgb(255, 255, 255)");
      await expect(singleAlbumDay).toHaveCSS("box-shadow", "none");
      await expect(picker.getByRole("grid")).toHaveCSS("border-spacing", "8px");
      await expect(selectedDay).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(selectedDay).toHaveCSS("color", "rgb(34, 34, 34)");
      expect(await outlineStyle(selectedDay, "border-top-color")).toBe("rgb(255, 255, 255)");
      expect(await outlineStyle(selectedDay, "background-image")).toBe("none");
      await expect(selectedDay.locator("..")).toHaveClass(/album-date-sheet__heat-3/);
      if (width === 1280) {
        await expect(occupiedDay).toHaveCSS("transition-property", "background-color, color");
        await occupiedDay.hover();
        await expect(occupiedDay).toHaveCSS("background-color", /color\(srgb 0\.503/);
        await expect(occupiedDay).toHaveCSS("color", "rgb(255, 255, 255)");
        await page.mouse.move(1, 1);
        await occupiedDay.focus();
        await expect(occupiedDay).toHaveCSS("background-color", "rgb(111, 94, 84)");
        await occupiedDay.click();
        await expect(occupiedDay.locator("..")).toHaveAttribute("aria-selected", "true");
        await expect(picker.getByRole("button", { name: /Today.*November 21st, 2026/ }))
          .toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
        await expect(occupiedDay).toHaveCSS("background-color", /color\(srgb 0\.503/);
        expect(await outlineStyle(occupiedDay, "border-top-color")).toBe("rgb(255, 255, 255)");
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(occupiedDay).toHaveCSS("transition-duration", "0s");
        expect(await outlineStyle(occupiedDay, "animation-name")).toBe("none");
        expect(await outlineStyle(occupiedDay, "background-image")).toBe("none");
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }
      await picker.getByRole("button", { name: /November 19th, 2026, 1 album/ }).click();
      await expect(picker.getByRole("gridcell", { selected: true })).toHaveCount(1);
      await expect(bar.locator(".album-date-view__month-trigger")).toHaveText("November 2026");
      await done.click();
      await expect(picker).toBeHidden();
      await expect(bar.getByRole("button", { name: "November 2026" })).toBeFocused();
      await expect(page.getByRole("link", { name: "Open album Solo album" })).toBeVisible();
      await bar.getByRole("button", { name: "November 2026" }).click();
      await picker.getByRole("button", { name: /November 21st, 2026, 3 albums/ }).click();
      await done.click();
      await expect(today).toHaveAttribute("aria-pressed", "true");
      await monthTrigger.click();
      await picker.locator(".album-date-sheet__scrim").click({ position: { x: 4, y: 4 } });
      await expect(picker).toBeHidden();
      if (width === 390) {
        await monthTrigger.click();
        const header = picker.locator("header");
        await expect(picker.locator("section")).toHaveCSS("transform", "none");
        const box = (await header.boundingBox())!;
        const touch = await page.context().newCDPSession(page);
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let offset = 20; offset <= 100; offset += 20) {
          await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + offset }] });
        }
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await expect(picker).toBeHidden();
        await touch.detach();
      }
    }
    const loadedRequests = feedRequests;

    const positionAtGutter = (date: string, side: "left" | "right", beyond: number) =>
      rail.evaluate((element, { date, side, beyond }) => {
        const tile = element.querySelector(`[data-date="${date}"]`)!;
        const frame = element.getBoundingClientRect();
        const gutter = parseFloat(getComputedStyle(element).scrollPaddingInlineStart);
        const bounds = tile.getBoundingClientRect();
        element.scrollLeft += side === "left"
          ? bounds.left - (frame.left + gutter - beyond)
          : bounds.right - (frame.right - gutter + beyond);
      }, { date, side, beyond });

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
    for (const [date, side] of [["2026-11-03", "left"], ["2026-11-20", "right"]] as const) {
      const tile = rail.locator(`[data-date="${date}"] .album-date-view__day-tile`);
      await positionAtGutter(date, side, -2);
      await expect(tile).toHaveCSS("scale", "1");
      await positionAtGutter(date, side, 10);
      const readScale = () => tile.evaluate((element) => Number(getComputedStyle(element).scale));
      await expect.poll(readScale).toBeLessThan(1);
      const edgeScale = await readScale();
      await positionAtGutter(date, side, 25);
      await expect.poll(readScale).toBeLessThan(edgeScale);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(tile).toHaveCSS("scale", "none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
    await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
    await expect(rail.locator(".album-date-view__day-tile").last()).toHaveCSS("scale", "none");

    const viewport = page.locator(".album-date-view__viewport");
    const barTop = (await bar.boundingBox())!.y;
    await viewport.evaluate((element) => { element.scrollTop = 100; });
    expect(await viewport.evaluate((element) => element.scrollTop)).toBe(0);
    expect((await bar.boundingBox())!.y).toBe(barTop);

    const mainSlot = page.locator("article.album-date-card--featured:not([inert] *)");
    const secondarySlot = compact;
    const queue = page.locator(".album-date-view__queue");
    const cover = mainSlot.locator("img");
    const compactCover = secondarySlot.locator("img");
    await expect(secondarySlot.locator(".album-date-card__name")).toHaveCSS("font-size", "14px");
    await expect(secondarySlot.locator(mobileApp ? ".album-date-card__byline" : ".album-date-card__owner"))
      .toHaveCSS("font-size", "11px");
    await secondarySlot.hover();
    await expect(secondarySlot.locator(".album-date-card__text")).toHaveCSS("text-decoration-line", "none");
    const preview = mainSlot.locator(".album-date-card__preview");
    const compactPreview = secondarySlot.locator(".album-date-card__preview");
    const coverBounds = (await cover.boundingBox())!;
    const compactCoverBounds = (await compactCover.boundingBox())!;
    expect(compactCoverBounds.width / compactCoverBounds.height).toBeCloseTo(4 / 3);
    const restingShadow = await frame.evaluate((element) => getComputedStyle(element).boxShadow);
    expect(restingShadow).not.toBe("none");
    await expect(preview).toHaveCSS("box-shadow", "none");
    await expect(compactPreview).toHaveCSS("box-shadow", "none");
    await expect(secondarySlot.locator(".album-date-card__preview-slot")).toHaveCSS("box-shadow", "none");
    await expect(page.locator(".album-date-view__advance")).toHaveCount(0);
    const queueTitle = queue.getByRole("heading", { name: "Next Album", exact: true });
    await expect(queueTitle).toBeVisible();
    await expect(queue).toHaveCSS("border-top-width", "0px");
    const galleryBackground = page.getByRole("main", { name: "Album" });
    const raisedFill = await frame.evaluate((element) => getComputedStyle(element).backgroundColor);
    const todaySurface = today.locator(".album-date-view__day-tile");
    const idleDay = days.nth(19);
    const idleTile = idleDay.locator(".album-date-view__day-tile");
    const dateShadow = await idleTile.evaluate((tile) => getComputedStyle(tile).boxShadow);
    expect(dateShadow).not.toMatch(/inset|none/);
    const selectedShadow = await todaySurface.evaluate((tile) => getComputedStyle(tile).boxShadow);
    expect(selectedShadow).not.toMatch(/inset|none/);
    expect(selectedShadow).not.toBe(dateShadow);
    await expect(idleTile).toHaveCSS("border-top-color", raisedFill);
    await cover.click();
    await expect(page).toHaveURL(/\/album$/);
    await expect(secondarySlot).toHaveAttribute("aria-label", "Next album: The coast");
    const navigation = page.locator(".mobile-menu-bar");
    if (await navigation.count()) {
      const root = page.locator("html");
      await expect(root).toHaveAttribute("data-mobile-theme", "light");
      await expect(featured).toHaveCSS("background-color", "rgb(34, 34, 34)");
      await expect(featured).toHaveCSS("color", "rgb(245, 245, 245)");
      await expect(todaySurface).toHaveCSS("background-color", "rgb(34, 34, 34)");
      await expect(todaySurface).toHaveCSS("color", "rgb(245, 245, 245)");
      await expect(todaySurface).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.11\).*rgba\(0, 0, 0, 0\.28\)/);
      await expect(galleryBackground).not.toHaveCSS("background-color", raisedFill);
      const lightNavShadow = await navigation.evaluate((nav) => getComputedStyle(nav).boxShadow);
      expect(restingShadow).not.toBe(lightNavShadow);
      await page.emulateMedia({ colorScheme: "dark" });
      await expect(root).toHaveAttribute("data-mobile-theme", "dark");
      const darkNavShadow = await navigation.evaluate((nav) => getComputedStyle(nav).boxShadow);
      await expect(frame).toHaveCSS("box-shadow", darkNavShadow);
      await expect(frame).toHaveCSS("background-color", "rgb(48, 48, 48)");
      await expect(featured).toHaveCSS("background-color", "rgb(245, 245, 245)");
      await expect(featured).toHaveCSS("color", "rgb(34, 34, 34)");
      await expect(galleryBackground).toHaveCSS("background-color", "rgb(28, 28, 28)");
      await expect(idleTile).toHaveCSS("background-color", "rgb(48, 48, 48)");
      await expect(todaySurface).toHaveCSS("background-color", "rgb(245, 245, 245)");
      await expect(todaySurface).toHaveCSS("color", "rgb(34, 34, 34)");
      await expect(idleTile).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.12\).*rgba\(0, 0, 0, 0\.24\)/);
      await expect(todaySurface).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.24\).*rgba\(0, 0, 0, 0\.55\)/);
      await page.emulateMedia({ colorScheme: "light" });
      await expect(frame).toHaveCSS("box-shadow", restingShadow);
    } else {
      await expect(todaySurface).toHaveCSS("background-color", "rgb(245, 245, 245)");
      await expect(todaySurface).toHaveCSS("color", "rgb(34, 34, 34)");
      await expect(featured).toHaveCSS("background-color", "rgb(245, 245, 245)");
      await expect(featured).toHaveCSS("color", "rgb(34, 34, 34)");
      await expect(galleryBackground).toHaveCSS("background-color", "rgb(28, 28, 28)");
      await expect(frame).toHaveCSS("background-color", "rgb(48, 48, 48)");
      await expect(frame).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.12\).*rgba\(0, 0, 0, 0\.24\)/);
    }
    await today.click();
    await page.mouse.move(coverBounds.x, coverBounds.y);
    const dayTile = today.locator(".album-date-view__day-tile");
    const restingBorder = await dayTile.evaluate((tile) => getComputedStyle(tile).borderTopColor);
    if (width === 1280) {
      await idleDay.hover();
      await expect(idleTile).not.toHaveCSS("background-color", raisedFill);
      await expect(idleTile).not.toHaveCSS("border-top-color", raisedFill);
      await today.hover();
      await expect(dayTile).not.toHaveCSS("border-top-color", restingBorder);
    } else {
      await today.hover();
    }
    await page.mouse.down();
    const tileText = await dayTile.evaluate((tile) => getComputedStyle(tile).color);
    await expect(dayTile).toHaveCSS("border-top-color", tileText);
    await expect(dayTile).toHaveCSS("box-shadow", selectedShadow);
    await page.mouse.up();
    await idleDay.hover();
    await page.mouse.down();
    await expect(idleTile).toHaveCSS("box-shadow", dateShadow);
    await expect(idleTile).not.toHaveCSS("border-top-color", raisedFill);
    await page.mouse.move(coverBounds.x, coverBounds.y);
    await page.mouse.up();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
    if (width === 1280) {
      await featured.hover();
      await expect.poll(() => featured.locator(".icon-button__icon").evaluate((icon) =>
        parseFloat(getComputedStyle(icon).translate))).toBe(4);
    }
    const motionOverlay = page.locator(".album-date-view__motion");
    const motionPreviews = motionOverlay.locator(".album-date-card__preview");
    const mainBounds = (await mainSlot.boundingBox())!;
    const queueBounds = (await secondarySlot.boundingBox())!;
    expect(queueBounds.y + queueBounds.height).toBeLessThanOrEqual(520);
    if (await navigation.count()) expect(queueBounds.y + queueBounds.height).toBeLessThanOrEqual((await navigation.boundingBox())!.y);
    await page.mouse.move(coverBounds.x + 40, coverBounds.y + 20);
    await page.mouse.down();
    await page.mouse.move(coverBounds.x + (mobileApp ? -20 : 100), coverBounds.y + 20, { steps: 5 });
    await page.mouse.up();
    await expect(page).toHaveURL(/\/album$/);
    await expect(mainSlot.getByRole("heading", { name: "Mountain weekend" })).toBeVisible();
    await compactCover.click();
    await expect(motionPreviews).toHaveCount(2);
    await expect(motionOverlay.locator(".album-date-card__text")).toHaveCount(mobileApp ? 0 : 2);
    if (mobileApp) {
      for (const card of [mainSlot, secondarySlot]) {
        const title = card.locator(".album-date-card__name");
        await expect(title.locator('[data-slot="swapping-text-out"]').first()).toBeVisible();
        await expect(title.locator('[data-slot="swapping-text-in"]').first()).toBeVisible();
        await expect(card.locator(".album-date-card__text")).toHaveCSS("opacity", "1");
      }
    }
    const transition = await motionOverlay.evaluate((overlay) => {
      const outgoing = overlay.querySelector<HTMLElement>(".album-date-card__preview")!;
      const incoming = overlay.parentElement!.querySelector<HTMLElement>(".album-date-card--featured .album-date-card__preview")!;
      const exit = outgoing.getAnimations()[0];
      const enter = incoming.getAnimations().find((animation) =>
        animation.effect instanceof KeyframeEffect && animation.effect.getKeyframes().some((keyframe) => "opacity" in keyframe))!;
      const sample = (time: number) => {
        exit.currentTime = time;
        enter.currentTime = time;
        const { x, y, width, height } = outgoing.getBoundingClientRect();
        return { x, y, width, height, outgoing: Number(getComputedStyle(outgoing).opacity), incoming: Number(getComputedStyle(incoming).opacity) };
      };
      return [sample(0), sample(190), sample(360)];
    });
    const [start, middle, end] = transition;
    expect([middle.x, middle.y, middle.width, middle.height]).toEqual([start.x, start.y, start.width, start.height]);
    expect([end.x, end.y, end.width, end.height]).toEqual([start.x, start.y, start.width, start.height]);
    expect([start.outgoing, start.incoming, end.outgoing, end.incoming]).toEqual([1, 0, 0, 1]);
    expect(middle.outgoing).toBeGreaterThan(0);
    expect(middle.outgoing).toBeLessThan(1);
    expect(middle.incoming).toBeGreaterThan(0);
    expect(middle.incoming).toBeLessThan(1);
    await expect(mainSlot.getByRole("heading", { name: "The coast" })).toBeVisible();
    await expect(metadataLine).toHaveText(mobileApp ? "Hanoi, Vietnam" : "Jamie");
    await expect(secondarySlot).toHaveAttribute("aria-label", "Next album: Third album");
    await expect(motionPreviews).toHaveCount(0);
    expect(await mainSlot.boundingBox()).toEqual(mainBounds);

    const swipeAlbum = async (dy: number) => {
      const x = mainBounds.x + mainBounds.width / 2;
      const y = mainBounds.y + mainBounds.height / 2;
      if (width === 390) {
        const touch = await page.context().newCDPSession(page);
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy }] });
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await touch.detach();
      } else {
        await page.keyboard.press(dy < 0 ? "ArrowUp" : "ArrowDown");
      }
    };
    await swipeAlbum(-65);
    await expect(mainSlot.getByRole("heading", { name: "Third album" })).toBeVisible();
    await expect(page.locator(".album-date-view__advance")).toHaveCount(0);
    await expect(queueTitle).toHaveCount(0);
    await expect(motionOverlay.locator(".album-date-view__queue-title")).toHaveCount(mobileApp ? 0 : 1);
    await expect(motionOverlay.locator(".album-date-card__text")).toHaveCount(mobileApp ? 0 : 2);
    await expect(motionPreviews).toHaveCount(0);
    await expect(secondarySlot).toHaveCount(0);
    await expect(queue.locator(".album-date-view__sub-frame")).toHaveCount(0);
    expect(await mainSlot.boundingBox()).toEqual(mainBounds);
    await swipeAlbum(65);
    await expect(mainSlot.getByRole("heading", { name: "The coast" })).toBeVisible();
    await expect(motionPreviews).toHaveCount(0);
    await expect(queueTitle).toBeVisible();
    await compact.locator(".album-date-card__text").click();
    await expect(mainSlot.getByRole("heading", { name: "Third album" })).toBeVisible();
    expect(await mainSlot.boundingBox()).toEqual(mainBounds);
    if (mobileApp) {
      await today.click();
      await expect(mainSlot.getByRole("heading", { name: "Mountain weekend" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Move up" })).toHaveCount(0);
      const x = mainBounds.x + mainBounds.width / 2;
      const y = mainBounds.y + mainBounds.height / 2;
      for (const [dx, name] of [[65, "City mornings"], [-65, "Mountain weekend"]] as const) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y, { steps: 5 });
        await page.mouse.up();
        await expect(mainSlot.getByRole("heading", { name })).toBeVisible();
      }
      if (width === 390) {
        const touch = await page.context().newCDPSession(page);
        const subBounds = (await secondarySlot.boundingBox())!;
        const x = subBounds.x + subBounds.width / 2;
        const y = subBounds.y + subBounds.height / 2;
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let dx = 20; dx <= 80; dx += 20) {
          await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y }] });
        }
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await expect(mainSlot.getByRole("heading", { name: "City mornings" })).toBeVisible();
        await touch.detach();
      }
    }

    const yesterday = bar.getByRole("button", { name: "Friday, November 20, 2026" });
    await yesterday.click();
    await expect(page.getByRole("link", { name: "Open album City mornings" })).toBeVisible();
    await expect(compact).toHaveAttribute("aria-label", "Next album: Riverside");

    await bar.getByRole("button", { name: "Thursday, November 19, 2026" }).click();
    await expect(mainSlot.getByRole("heading", { name: "Solo album" })).toBeVisible();
    await expect(secondarySlot).toHaveCount(0);
    await expect(queue).toBeVisible();
    expect(await mainSlot.boundingBox()).toEqual(mainBounds);

    const empty = bar.getByRole("button", { name: "Wednesday, November 18, 2026" });
    await expect(empty).not.toHaveAttribute("data-has-albums");
    await empty.click();
    await expect(empty).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("No albums yet")).toBeVisible();
    const emptyState = page.locator(".album-date-view__body > .empty-state");
    const emptyFrameHeight = (await emptyState.boundingBox())!.height;
    const stageHeight = (await page.locator(".album-date-view__body").boundingBox())!.height;
    expect(emptyFrameHeight).toBeLessThan(stageHeight);

    await days.first().click();
    await expect(days.first()).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBe(0);
    const gutter = await rail.evaluate((element) => parseFloat(getComputedStyle(element).paddingInlineStart));
    expect(Math.abs((await days.first().boundingBox())!.x - bounds.x - gutter)).toBeLessThan(1);
    await expect(days.first().locator(".album-date-view__day-tile")).toHaveCSS("scale", "1");
    await days.last().click();
    await expect(days.last()).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => rail.evaluate((element) =>
      Math.abs(element.scrollWidth - element.clientWidth - element.scrollLeft))).toBeLessThanOrEqual(1);
    const lastBounds = (await days.last().boundingBox())!;
    expect(Math.abs(bounds.x + bounds.width - lastBounds.x - lastBounds.width - gutter)).toBeLessThan(1);
    await expect(days.last().locator(".album-date-view__day-tile")).toHaveCSS("scale", "1");
    expect(feedRequests).toBe(loadedRequests);

    await yesterday.click();
    await compact.click();
    await mainSlot.getByRole("link", { name: "Open album Riverside" }).press("Enter");
    await expect(page).toHaveURL(/\/album\/yesterday-b$/);
    if (await navigation.count()) {
      await expect(page.getByRole("button", { name: "Add media", exact: true })).toBeVisible();
      await page.getByRole("banner").getByRole("button", { name: "Back", exact: true }).click();
    } else {
      await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
      await page.goBack();
    }
    await expect(page).toHaveURL(/\/album$/);
    await expect(yesterday).toHaveAttribute("aria-pressed", "true");
    await expect(mainSlot.getByRole("heading", { name: "Riverside" })).toBeVisible();

    await today.click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 390 });
    await compact.click();
    await expect(mainSlot.getByRole("heading", { name: "The coast" })).toBeVisible();
    await expect(motionPreviews).toHaveCount(0);
    await expect(mainSlot.locator('[data-slot="swapping-text"]')).toHaveCount(0);
    const resizedMain = (await preview.boundingBox())!;
    expect(resizedMain.height).toBeGreaterThan(16);
    const resizedQueue = (await secondarySlot.boundingBox())!;
    expect(resizedQueue.y).toBeGreaterThan(resizedMain.y + resizedMain.height);
    expect(resizedQueue.y + resizedQueue.height).toBeLessThanOrEqual(390);

    await page.setViewportSize({ width, height: 800 });
    const tallFrame = (await mainSlot.boundingBox())!;
    const tallPreview = (await preview.boundingBox())!;
    expect(tallFrame.y + tallFrame.height - tallPreview.y - tallPreview.height).toBeCloseTo(12, 0);
  });
}

async function loadAlbumContributors(page: Page, includeNextAlbum = false, nextAlbumName = "The coast",
  nextContributors: { id: string; username: string }[] = []) {
  const createdAt = "2026-11-21T04:00:00Z";
  await page.clock.setFixedTime(new Date(createdAt));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt, avatarSeed: "alex" };
  const contributor = { ...owner, id: "jamie", username: "Jamie Alexander", avatarSeed: null };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route("https://api.dicebear.com/**", (route) => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/riverside-cover/file")) {
      return route.fulfill({ contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3">
          <rect width="4" height="3" fill="black"/>
          <rect y="1.5" width="1.9" height="1.5" fill="white"/>
        </svg>` });
    }
    if (path === "/api/library/album/page") {
      return route.fulfill({ json: { items: [
        { id: "one", name: "Riverside", owner, contributors: [contributor], createdAt, isPublic: true,
          previewMediaId: "riverside-cover", imageCount: 0, videoCount: 0 },
        ...(includeNextAlbum ? [
          { id: "two", name: nextAlbumName, owner, contributors: nextContributors.map((user) => ({ ...contributor, ...user })),
            createdAt: "2026-11-21T03:59:00Z", isPublic: true, imageCount: 3, videoCount: 2 },
          { id: "previous", name: "The hills", owner, createdAt, albumDate: "2026-11-20", isPublic: true, imageCount: 10, videoCount: 20 },
        ] : []),
      ], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/album");
  const card = page.locator("article.album-date-card--featured");
  const openApp = page.getByRole("button", { name: "Open app" });
  await expect(card.or(openApp)).toBeVisible();
  if (await openApp.isVisible()) {
    await openApp.click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Album" }).click();
  }
  await expect(card.getByRole("heading", { name: "Riverside" })).toBeVisible();
  return { card, owner, contributor };
}

test("album and settings screens use the shared item typography", async ({ page }, testInfo) => {
  const mobile = testInfo.config.configFile?.endsWith("playwright.mobile.config.ts");
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "owner", username: "Sam", role: "user", status: "active" };
  const album = { id: "first", name: "Atreus 2", albumDate: "2026-11-29",
    createdAt: "2026-11-29T12:00:00Z", owner, isPublic: false, previewMediaId: null, mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (path === "/api/library/album/first") return route.fulfill({ json: album });
    return route.fulfill({ json: [] });
  });
  await page.goto(mobile ? "/album?date=2026-11-29" : "/album");
  const card = page.locator(mobile ? ".mobile-album-date-heading" : "article.album-date-card--featured");
  await expect(card.getByRole("heading", { name: "Atreus 2" })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("body")).toHaveCSS("font-size", "18px");
  await expect(card.locator(".album-date-card__name")).toHaveCSS("font-size", "15.75px");
  await expect(card.locator(".album-date-card__name")).toHaveCSS("font-weight", "700");
  await expect(card.locator(mobile ? ".album-date-card__byline" : ".album-date-card__owner"))
    .toHaveCSS("font-size", "12.375px");
  if (mobile) {
    const spacing = await card.evaluate((element) => {
      const bounds = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
      const pill = bounds(".album-date-card__heading");
      const title = bounds(".album-date-card__name");
      const byline = bounds(".album-date-card__byline");
      return { rows: byline.top - title.bottom, edges: Math.min(title.top - pill.top, pill.bottom - byline.bottom) };
    });
    expect(spacing.rows).toBeGreaterThanOrEqual(0);
    expect(spacing.rows).toBeLessThan(spacing.edges);
  }
  const dateTile = page.locator('.album-date-view__day[aria-pressed="true"]');
  await expect(dateTile.getByText("29", { exact: true })).toHaveCSS("font-size", "15.75px");
  await expect(dateTile.getByText("Sun", { exact: true })).toHaveCSS("font-size", "12.375px");
  if (mobile) {
    const header = page.locator(".mobile-shell-header");
    await expect(header.getByText("29, Nov 2026", { exact: true })).toHaveCSS("font-size", "15.75px");
    await expect(header.getByText("Sam", { exact: true })).toHaveCSS("font-size", "12.375px");
    await expect(page.getByRole("heading", { name: "Description", level: 3 })).toHaveCSS("font-size", "15.75px");
    await expect(page.getByRole("region", { name: "Description" })).toHaveCSS("font-size", "12.375px");
    await page.goto("/album/first");
    await expect(page.getByRole("heading", { name: "Atreus 2", level: 1 })).toHaveCSS("font-size", "15.75px");
    await expect(page.locator(".mobile-album-detail__byline")).toHaveCSS("font-size", "12.375px");
    await page.goto("/album");
    const overviewTitle = header.getByRole("heading", { name: "Album", level: 1, exact: true });
    await expect(overviewTitle).toHaveCSS("font-size", "15.75px");
    await expect(overviewTitle).toHaveCSS("font-weight", "700");
  }
  await page.goto("/setting");
  const settings = page.getByRole("main");
  await expect(settings.getByRole("heading", { name: "Preferences" })).toHaveCSS("font-size", "15.75px");
  await expect(settings.getByText("Sound effects", { exact: true })).toHaveCSS("font-size", "15.75px");
  await expect(settings.getByText("Play subtle sounds for buttons and toast notifications.")).toHaveCSS("font-size", "12.375px");
});

test("mobile featured album has separate islands and a 2:1 preview", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { card } = await loadAlbumContributors(page, true);
  const heading = card.locator(".album-date-card__heading");
  const title = heading.locator(".album-date-card__name");
  const byline = heading.locator(".album-date-card__byline");
  const preview = card.locator(".album-date-card__preview");
  await expect(card.locator(".album-date-card__media-counts")).toHaveCount(0);
  await expect(heading.locator(".album-date-card__avatar-group")).toHaveCount(0);
  for (const { width, height } of [{ width: 320, height: 390 }, { width: 390, height: 800 }, { width: 600, height: 650 }]) {
    await page.setViewportSize({ width, height });
    const frameBox = (await card.boundingBox())!;
    const headingBox = (await heading.boundingBox())!;
    const titleBox = (await title.boundingBox())!;
    const bylineBox = (await byline.boundingBox())!;
    const previewBox = (await preview.boundingBox())!;
    expect(headingBox.x).toBeCloseTo(frameBox.x);
    expect(previewBox.x).toBeCloseTo(frameBox.x);
    expect(previewBox.x + previewBox.width).toBeCloseTo(frameBox.x + frameBox.width);
    expect(previewBox.width / previewBox.height).toBeCloseTo(2, 2);
    expect(bylineBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    expect(previewBox.y).toBeGreaterThanOrEqual(bylineBox.y + bylineBox.height);
    const next = page.getByRole("button", { name: "Next album: The coast" });
    await next.scrollIntoViewIfNeeded();
    const visible = await next.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const viewport = element.closest(".album-date-view__viewport")!.getBoundingClientRect();
      return bounds.bottom <= viewport.bottom && bounds.bottom <= window.innerHeight;
    });
    expect(visible, `${width}x${height} queue visibility`).toBe(true);
  }
  await page.getByRole("button", { name: "Next album: The coast" }).click();
  await expect(card.getByRole("heading", { name: "The coast" })).toBeVisible();
  await expect(card.locator(".album-date-card__media-counts")).toHaveCount(0);
  await expect(card.getByText("No cover available")).toBeVisible();
  await expect(card).toHaveCSS("box-shadow", "none");
  await expect(card).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    await expect.poll(() => heading.evaluate((element) => getComputedStyle(element).backgroundColor))
      .toBe(await preview.evaluate((element) => getComputedStyle(element).backgroundColor));
  }
});

test("mobile featured album omits contributor avatars", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { card } = await loadAlbumContributors(page);
  const preview = card.locator(".album-date-card__preview");
  await expect.poll(() => preview.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(4);
  await expect(card.locator(".album-date-card__avatar-group")).toHaveCount(0);
  await preview.click();
  await expect(card.locator(".album-date-card__avatar-group")).toHaveCount(0);
});

test("mobile featured album omits contributor avatars when the next album has no cover", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { card } = await loadAlbumContributors(page, true);
  const avatars = card.locator(".album-date-card__avatar-group");
  await expect(avatars).toHaveCount(0);
  await page.getByRole("button", { name: "Next album: The coast" }).click();
  await expect(card.getByText("No cover available")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(avatars).toHaveCount(0);
});

test("featured album data stays visible as the index changes", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  const { card } = await loadAlbumContributors(page, true);
  const nextAlbum = page.getByRole("button", { name: "Next album: The coast" });
  const byline = nextAlbum.locator(".album-date-card__byline");
  await expect(byline).toHaveText("Hanoi, Vietnam");
  const titleBounds = (await nextAlbum.locator(".album-date-card__name").boundingBox())!;
  const locationBounds = (await byline.locator(".album-date-card__location").boundingBox())!;
  expect(locationBounds.x).toBeCloseTo(titleBounds.x);
  expect(locationBounds.y).toBeGreaterThanOrEqual(titleBounds.y + titleBounds.height);
  await expect(card.locator(".album-date-card__media-counts")).toHaveCount(0);
  await expect(card.locator(".album-date-card__avatar-group")).toHaveCount(0);
  await nextAlbum.click();
  await expect(card.getByRole("heading", { name: "The coast" })).toBeVisible();
  await expect(card.locator(".album-date-card__media-counts")).toHaveCount(0);
  await expect(card.locator(".album-date-card__avatar-group")).toHaveCount(0);

  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowDown");
  await expect(card.getByRole("heading", { name: "Riverside" })).toBeVisible();
  await expect(card.locator(".album-date-card__avatar-group")).toHaveCount(0);
});

test("retained contributor moves smoothly when the avatar group changes width", async ({ page }) => {
  test.skip(test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Desktop overlay only");
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { card, owner } = await loadAlbumContributors(page, true);
  const avatar = card.getByRole("button", { name: owner.username, exact: true });
  const startX = (await avatar.boundingBox())!.x;
  await page.getByRole("button", { name: "Next album: The coast" }).click();
  await expect(card.getByRole("heading", { name: "The coast" })).toBeVisible();
  const forward = await avatar.evaluate((button) => {
    const trigger = button.closest<HTMLElement>('[data-slot="tooltip-trigger"]')!;
    const animation = trigger.getAnimations().find((item) => item.effect instanceof KeyframeEffect
      && item.effect.getKeyframes().some((frame) => "transform" in frame))!;
    animation.pause();
    animation.currentTime = 0;
    const start = button.getBoundingClientRect().x;
    animation.currentTime = 360;
    const end = button.getBoundingClientRect().x;
    animation.currentTime = 80;
    return { start, end, interrupted: button.getBoundingClientRect().x };
  });
  expect(forward.start).toBeCloseTo(startX, 0);
  expect(forward.end).toBeGreaterThan(forward.start);
  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowDown");
  await expect(card.getByRole("heading", { name: "Riverside" })).toBeVisible();
  const reverseStart = await avatar.evaluate((button) => {
    const trigger = button.closest<HTMLElement>('[data-slot="tooltip-trigger"]')!;
    const animation = trigger.getAnimations().find((item) => item.effect instanceof KeyframeEffect
      && item.effect.getKeyframes().some((frame) => "transform" in frame))!;
    animation.pause();
    animation.currentTime = 0;
    const x = button.getBoundingClientRect().x;
    animation.play();
    return x;
  });
  expect(reverseStart).toBeCloseTo(forward.interrupted, 0);
  await page.waitForTimeout(450);
  await expect(card.locator(".album-date-card__avatar-group [inert]")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Next album: The coast" }).click();
  await expect(card.getByRole("heading", { name: "The coast" })).toBeVisible();
  expect(await avatar.evaluate((button) => button.closest('[data-slot="tooltip-trigger"]')!.getAnimations().length)).toBe(0);
});

test("album cover fades and contributor changes preserve featured details", async ({ page }) => {
  test.skip(test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Desktop overlay only");
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const createdAt = "2026-11-21T04:00:00Z";
  await page.clock.setFixedTime(new Date(createdAt));
  const user = (id: string) => ({ id, username: id, role: "user", status: "active", createdAt, avatarSeed: id });
  const [a, b, c, d, e] = ["A", "B", "C", "D", "E"].map(user);
  const users = [[a, b], [a], [a, c], [a, d], [d, e], [d, e], [d, e], [d, e]];
  await page.addInitScript((owner) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: owner, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, a);
  await page.route("https://api.dicebear.com/**", (route) => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  const albumResponse = Promise.withResolvers<void>();
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/cover/file")) return route.fulfill({
      contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="magenta"/></svg>',
    });
    if (path === "/api/library/album/page") {
      await albumResponse.promise;
      return route.fulfill({ json: {
        items: users.map(([owner, ...contributors], index) => ({
          id: `album-${index}`, name: `Album ${index}`, owner, contributors, createdAt, isPublic: true,
          previewMediaId: index === 5 ? "cover" : null, imageCount: index, videoCount: index,
        })),
        hasMore: false,
      } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  try {
    const coverHolder = page.locator(".album-date-card--featured.album-date-card--placeholder .album-date-card__preview");
    await expect(coverHolder).toBeVisible();
    await expect(coverHolder).toHaveCSS("animation-name", "loading-holder-fill");
  } finally {
    albumResponse.resolve();
  }
  const card = page.locator(".album-date-card--featured");
  await expect(card.getByRole("heading", { name: "Album 0" })).toBeVisible();
  await expect(card.locator(".album-date-card__preview")).toHaveCSS("animation-name", "none");
  const advance = async (index: number) => {
    await page.getByRole("button", { name: `Next album: Album ${index}` }).click();
    await expect(card.getByRole("heading", { name: `Album ${index}` })).toBeVisible();
  };
  const motion = () => card.locator(".album-date-card__avatar-group").evaluate((group) =>
    Array.from(group.children, (element) => ({
      id: element.querySelector<HTMLElement>("[data-contributor-id]")?.dataset.contributorId,
      exit: element.hasAttribute("inert"),
      frames: element.getAnimations().flatMap((animation) =>
        animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : []),
    })),
  );
  const finish = () => page.waitForTimeout(450);

  await advance(1);
  await expect(page.locator(".album-date-view__motion .album-date-card__preview")).toHaveCount(0);
  let avatars = await motion();
  expect(avatars.find((avatar) => avatar.id === "A")?.frames[0]).toHaveProperty("transform");
  expect(avatars.find((avatar) => avatar.id === "B" && avatar.exit)?.frames[1]).toHaveProperty("transform");
  await finish();

  await advance(2);
  avatars = await motion();
  expect(avatars.find((avatar) => avatar.id === "C")?.frames[0]).toHaveProperty("transform");
  await finish();

  await advance(3);
  avatars = await motion();
  expect(avatars.find((avatar) => avatar.id === "A")?.frames).toHaveLength(0);
  expect(avatars.find((avatar) => avatar.id === "D" && !avatar.exit)?.frames[0]).toHaveProperty("transform");
  await finish();

  await advance(4);
  avatars = await motion();
  expect(avatars.find((avatar) => avatar.id === "D" && !avatar.exit)?.frames[0]).toHaveProperty("transform");
  expect(avatars.find((avatar) => avatar.id === "E" && !avatar.exit)?.frames[0]).toHaveProperty("transform");
  await finish();

  await advance(5);
  const overlay = page.locator(".album-date-view__motion");
  await expect(overlay.locator(".album-date-card__preview")).toHaveCount(2);
  const coverMotion = await overlay.evaluate((element) => {
    const covers = Array.from(element.querySelectorAll<HTMLElement>(".album-date-card__preview"));
    return covers.map((cover) => {
      const animation = cover.getAnimations()[0];
      animation.pause();
      const sample = (time: number) => {
        animation.currentTime = time;
        const { x, y, width, height } = cover.getBoundingClientRect();
        return { x, y, width, height, opacity: Number(getComputedStyle(cover).opacity) };
      };
      const samples = [sample(0), sample(180), sample(359)];
      animation.currentTime = 180;
      return samples;
    });
  });
  for (const [start, middle, end] of coverMotion) {
    expect([middle.x, middle.y, middle.width, middle.height]).toEqual([start.x, start.y, start.width, start.height]);
    expect([end.x, end.y, end.width, end.height]).toEqual([start.x, start.y, start.width, start.height]);
    expect(start.opacity).toBe(1);
    expect(end.opacity).toBeLessThan(0.01);
    expect(middle.opacity).toBeGreaterThan(0);
    expect(middle.opacity).toBeLessThan(1);
  }
  const incomingMotion = await page.locator(".album-date-card--featured .album-date-card__preview").evaluate((cover) => {
    const animation = cover.getAnimations().find((item) => item.effect instanceof KeyframeEffect
      && item.effect.getKeyframes().some((frame) => "opacity" in frame))!;
    animation.pause();
    const sample = (time: number) => {
      animation.currentTime = time;
      const { x, y, width, height } = cover.getBoundingClientRect();
      return { x, y, width, height, opacity: Number(getComputedStyle(cover).opacity) };
    };
    const samples = [sample(0), sample(180), sample(359)];
    animation.currentTime = 180;
    return samples;
  });
  const [incomingStart, incomingMiddle, incomingEnd] = incomingMotion;
  expect([incomingMiddle.x, incomingMiddle.y, incomingMiddle.width, incomingMiddle.height])
    .toEqual([incomingStart.x, incomingStart.y, incomingStart.width, incomingStart.height]);
  expect([incomingEnd.x, incomingEnd.y, incomingEnd.width, incomingEnd.height])
    .toEqual([incomingStart.x, incomingStart.y, incomingStart.width, incomingStart.height]);
  expect(incomingStart.opacity).toBe(0);
  expect(incomingMiddle.opacity).toBeGreaterThan(0);
  expect(incomingMiddle.opacity).toBeLessThan(1);
  expect(incomingEnd.opacity).toBeGreaterThan(0.99);
  await expect(card.locator(".album-date-card__media-counts")).toBeVisible();
  await expect(card.getByRole("button", { name: "D", exact: true })).toBeVisible();
  await page.evaluate(() => {
    document.getAnimations().forEach((animation) => {
      animation.pause();
      if (animation.effect instanceof KeyframeEffect && animation.effect.target instanceof Element
        && animation.effect.target.closest(".album-date-view__motion")) animation.currentTime = 180;
    });
  });
  for (const detail of [card.getByRole("button", { name: "D", exact: true })]) {
    const bounds = (await detail.boundingBox())!;
    const visible = await page.screenshot({ clip: bounds });
    await overlay.evaluate((element: HTMLElement) => { element.style.visibility = "hidden"; });
    const withoutOverlay = await page.screenshot({ clip: bounds });
    const difference = await page.evaluate(async ([first, second]) => {
      const pixels = async (data: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const [a, b] = await Promise.all([pixels(first), pixels(second)]);
      const differences = a.map((value, index) => Math.abs(value - b[index]));
      return {
        max: differences.reduce((max, value) => Math.max(max, value), 0),
        mean: differences.reduce((sum, value) => sum + value, 0) / differences.length,
      };
    }, [visible.toString("base64"), withoutOverlay.toString("base64")]);
    // Chromium can vary antialiased edge pixels slightly when a composited layer is hidden.
    expect(difference.max).toBeLessThanOrEqual(8);
    expect(difference.mean).toBeLessThan(0.1);
    await overlay.evaluate((element: HTMLElement) => { element.style.removeProperty("visibility"); });
  }
  await page.evaluate(() => {
    document.getAnimations().forEach((animation) => animation.play());
  });
  await finish();
  await advance(6);
  await expect(overlay.locator(".album-date-card__preview")).toHaveCount(2);
  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowDown");
  await expect(card.getByRole("heading", { name: "Album 5" })).toBeVisible();
  const reverseMotion = await overlay.locator(".album-date-card__preview").first().evaluate((cover) => {
    const animation = cover.getAnimations()[0];
    animation.pause();
    animation.currentTime = 0;
    const start = cover.getBoundingClientRect();
    animation.currentTime = 180;
    const middle = cover.getBoundingClientRect();
    return {
      start: [start.x, start.y, start.width, start.height],
      middle: [middle.x, middle.y, middle.width, middle.height],
      opacity: Number(getComputedStyle(cover).opacity),
    };
  });
  expect(reverseMotion.middle).toEqual(reverseMotion.start);
  expect(reverseMotion.opacity).toBeGreaterThan(0);
  expect(reverseMotion.opacity).toBeLessThan(1);
  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowDown");
  await expect(card.getByRole("heading", { name: "Album 4" })).toBeVisible();
  await finish();
  await expect(overlay).toHaveCSS("clip-path", "none");
  expect((await motion()).every((avatar) => !avatar.exit)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowDown");
  await expect(card.getByRole("heading", { name: "Album 3" })).toBeVisible();
  await expect(overlay.locator(".album-date-card__preview")).toHaveCount(0);
  expect((await motion()).every((avatar) => !avatar.exit && avatar.frames.length === 0)).toBe(true);
});

test("long featured album titles fit after the text swap", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 670 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const name = "Cuối tuần ở Hà Nội cùng gia đình và bạn bè từ khắp nơi";
  const { card } = await loadAlbumContributors(page, true, name);
  const swap = observeTitleSwap(card);
  await page.getByRole("button", { name: `Next album: ${name}` }).click();
  expect(await swap).toBe(true);

  const heading = card.getByRole("heading", { name });
  await expect(heading.locator('[data-slot="swapping-text-slot"]')).toHaveCount(0);
  const visibleText = heading.locator('[data-slot="swapping-text"] > [aria-hidden="true"]');
  await expect(visibleText).toHaveText(name);
  expect(await visibleText.evaluate((element) => {
    const bounds = element.closest("h2")!.getBoundingClientRect();
    return Array.from(element.children).every((letter) => {
      const { top, right, bottom, left } = letter.getBoundingClientRect();
      return top >= bounds.top - 1 && right <= bounds.right + 1 && bottom <= bounds.bottom + 1 && left >= bounds.left - 1;
    });
  })).toBe(true);
});

test("mobile featured albums omit contributor avatars across dates", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  const { card } = await loadAlbumContributors(page, true);
  const day = (date: string) => page.locator(`.album-date-view__day[data-date="${date}"]`);
  const avatars = card.locator(".album-date-card__avatar-group");
  await expect(avatars).toHaveCount(0);
  await day("2026-11-20").click();
  await expect(card.getByRole("heading", { name: "The hills" })).toBeVisible();
  await expect(avatars).toHaveCount(0);

  await day("2026-11-21").click();
  await expect(avatars).toHaveCount(0);

  await day("2026-11-19").click();
  await expect(page.getByText("No albums yet")).toBeVisible();
  await day("2026-11-21").click();
  await expect(avatars).toHaveCount(0);
});

test("mobile featured albums omit contributor avatars with reduced motion", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { card } = await loadAlbumContributors(page, true);
  const avatars = card.locator(".album-date-card__avatar-group");
  await expect(avatars).toHaveCount(0);

  await card.getByRole("button", { name: "Add to favorites" }).press("ArrowUp");
  await expect(card.getByRole("heading", { name: "The coast" })).toBeVisible();
  await expect(avatars).toHaveCount(0);
});

test.describe("mobile album detail preview", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 670 } });

  test("restores the top handle and swipes down to the album date", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Uses Chromium touch input");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const date = "2026-11-21";
    const dateUrl = `/album?date=${date}`;
    const createdAt = `${date}T04:00:00Z`;
    await page.clock.setFixedTime(new Date(createdAt));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
    const album = { id: "owned", name: "Owned album", albumDate: date, owner, createdAt,
      caption: "", isPublic: true, mediaCount: 12, previewMediaId: null };
    const photos = Array.from({ length: album.mediaCount }, (_, index) => ({
      id: `photo-${index}`, mediaKind: "image", originalFilename: `photo-${index}.png`, createdAt,
    }));
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
      if (path === "/api/library/album/date-count") return route.fulfill({ json: { count: 1 } });
      if (path === "/api/library/album/owned") return route.fulfill({ json: album });
      if (path === "/api/library/album/owned/media") return route.fulfill({
        json: { items: photos, offset: 0, total: photos.length },
      });
      if (path.endsWith("/file")) return route.fulfill({
        contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
      });
      return route.fulfill({ json: [] });
    });

    await page.goto(dateUrl);
    await expect(page.locator(".mobile-albums-page")).toBeVisible();
    await page.locator(".mobile-albums-page").evaluate((element) => {
      (window as unknown as { savedAlbumList: Element }).savedAlbumList = element;
    });
    const searchBounds = (await page.locator(".mobile-album-overview__search").boundingBox())!;
    const searchBefore = await page.screenshot({ clip: searchBounds });
    await page.getByRole("link", { name: "Open album Owned album" }).tap();
    const background = page.locator(".gallery-layout__list");
    await expect(background).toHaveAttribute("inert", "");
    await expect(background).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".mobile-header__date-button")).toHaveCount(0);
    expect(await background.locator(".mobile-albums-page").evaluate((element) =>
      element === (window as unknown as { savedAlbumList: Element }).savedAlbumList)).toBe(true);
    const handle = page.getByRole("button", { name: "Back to Albums" });
    const divider = handle.locator(".sheet-handle");
    await expect(divider).toBeVisible();
    await expect(handle).toHaveCSS("min-height", "48px");
    const card = await page.locator(".mobile-album-detail__card").boundingBox();
    expect(await page.evaluate(() => {
      const search = document.querySelector(".mobile-album-overview__search")!.getBoundingClientRect();
      return Boolean(document.elementFromPoint(search.x + search.width / 2, search.y + search.height / 2)
        ?.closest(".mobile-album-detail__card"));
    })).toBe(true);
    const bar = await divider.boundingBox();
    expect(bar!.y - card!.y).toBeCloseTo(12, 0);
    expect(bar!.x + bar!.width / 2).toBeCloseTo(card!.x + card!.width / 2, 0);

    const touch = await page.context().newCDPSession(page);
    async function swipe(from: Locator, dx: number, dy: number) {
      const bounds = (await from.boundingBox())!;
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + Math.min(20, bounds.height / 2));
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x: x + dx / 50, y: y + dy / 50 }],
      });
      await page.waitForTimeout(20);
      for (let step = 1; step <= 4; step++) {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: x + dx * step / 4, y: y + dy * step / 4 }],
        });
        await page.waitForTimeout(20);
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    const panel = page.getByRole("tabpanel", { name: "Gallery" });
    await expect.poll(() => panel.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeGreaterThan(180);
    await panel.evaluate((element) => { element.scrollTop = 200; });
    await swipe(panel, 0, 100);
    await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeLessThan(180);
    await expect(page).toHaveURL("/album/owned");
    await swipe(handle, 100, 0);
    await swipe(handle, 0, 24);
    await expect(page).toHaveURL("/album/owned");

    const sheet = page.locator(".mobile-album-detail__card");
    const mouseDrag = async (distance: number, hold: boolean) => {
      const bounds = (await handle.boundingBox())!;
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + 20;
      await page.mouse.move(x, y);
      await page.mouse.down();
      if (hold) await page.waitForTimeout(250);
      await page.mouse.move(x, y + distance, { steps: 4 });
      await page.mouse.up();
    };
    await mouseDrag(card!.height * 0.49, true);
    await expect(page).toHaveURL("/album/owned");
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(card!.y, 0);
    let comparedBackground = false;
    const dragHandle = async (fraction: number, cancel = false) => {
      const bounds = (await handle.boundingBox())!;
      const sheetBounds = (await sheet.boundingBox())!;
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + 20);
      const distance = Math.round(sheetBounds.height * fraction);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await page.waitForTimeout(250);
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance }] });
      await expect.poll(async () => (await sheet.boundingBox())!.y - sheetBounds.y).toBeCloseTo(distance, 0);
      await expect(page).toHaveURL("/album/owned");
      const listBounds = (await background.boundingBox())!;
      expect(listBounds.y).toBeLessThan((await sheet.boundingBox())!.y);
      await expect(background.locator(".mobile-albums-page")).toBeVisible();
      if (fraction === 0.49 && !cancel && !comparedBackground) {
        const searchDuring = await page.screenshot({ clip: searchBounds });
        const matchingPixels = await page.evaluate(async (images) => {
          const bitmaps = await Promise.all(images.map(async (data) =>
            createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())));
          const canvas = document.createElement("canvas");
          canvas.width = bitmaps[0].width;
          canvas.height = bitmaps[0].height;
          const context = canvas.getContext("2d")!;
          const pixels = bitmaps.map((bitmap) => {
            context.drawImage(bitmap, 0, 0);
            bitmap.close();
            return context.getImageData(0, 0, canvas.width, canvas.height).data;
          });
          let matching = 0;
          for (let index = 0; index < pixels[0].length; index += 4) {
            if ([0, 1, 2].every((channel) => Math.abs(pixels[0][index + channel] - pixels[1][index + channel]) <= 20)) matching++;
          }
          return matching / (canvas.width * canvas.height);
        }, [searchBefore.toString("base64"), searchDuring.toString("base64")]);
        expect(matchingPixels).toBeGreaterThan(0.9);
        comparedBackground = true;
      }
      await touch.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
    };

    await dragHandle(0.49);
    await expect(page).toHaveURL("/album/owned");
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(card!.y, 0);
    await dragHandle(0.7, true);
    await expect(page).toHaveURL("/album/owned");
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(card!.y, 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
    await page.waitForTimeout(350);
    await dragHandle(0.49);
    await expect.poll(() => sheet.evaluate((element) => element.getAnimations()
      .some((animation) => animation instanceof CSSTransition && animation.transitionProperty === "transform"))).toBe(true);
    await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(card!.y, 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await dragHandle(0.51);
    await expect(page).toHaveURL(dateUrl);
    await expect(background).not.toHaveAttribute("inert", "");
    await expect(page.locator(".mobile-header__date-button")).toHaveCount(1);
    expect(await background.locator(".mobile-albums-page").evaluate((element) =>
      element === (window as unknown as { savedAlbumList: Element }).savedAlbumList)).toBe(true);

    await page.goto("/album/owned");
    await swipe(handle, 0, 100);
    await expect(page).toHaveURL(dateUrl);
    await page.goto("/album/owned");
    await panel.evaluate((element) => { element.scrollTop = 0; });
    await swipe(panel, 0, 100);
    await expect(page).toHaveURL(dateUrl);

    await page.goto("/album/owned");
    await handle.focus();
    await handle.press("Enter");
    await expect(page).toHaveURL(dateUrl);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const exit of ["touch swipe", "pointer swipe", "header Back", "keyboard", "held drag"]) {
      await page.goto(dateUrl);
      await page.getByRole("link", { name: "Open album Owned album" }).tap();
      await expect(divider).toBeVisible();
      await page.waitForTimeout(350);
      const initialCard = (await sheet.boundingBox())!;
      const footer = page.locator(".mobile-album-detail__footer");
      const initialFooter = (await footer.boundingBox())!;
      const initialHeader = (await page.locator(".mobile-shell-header").boundingBox())!;
      await sheet.evaluate((element) => {
        const observer = new MutationObserver(() => {
          if (!element.hasAttribute("data-closing")) return;
          const animation = element.getAnimations().find((animation) =>
            !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition));
          if (!animation) return;
          animation.pause();
          animation.currentTime = 100;
          observer.disconnect();
        });
        observer.observe(element, { attributes: true, attributeFilter: ["data-closing"] });
      });
      if (exit === "touch swipe") await swipe(handle, 0, 100);
      else if (exit === "pointer swipe") await mouseDrag(100, false);
      else if (exit === "header Back") await page.getByRole("button", { name: "Back", exact: true }).click();
      else if (exit === "keyboard") await handle.press("Enter");
      else await mouseDrag(initialCard.height * 0.6, true);

      await expect(page).toHaveURL("/album/owned");
      const midpoint = (await sheet.boundingBox())!;
      expect(midpoint.y).toBeGreaterThan(initialCard.y + 50);
      expect(midpoint.y).toBeLessThan(initialCard.y + initialCard.height);
      const footerMidpoint = (await footer.boundingBox())!;
      expect(footerMidpoint.y).toBeCloseTo(initialFooter.y, 0);
      expect((await page.locator(".mobile-shell-header").boundingBox())!.y).toBe(initialHeader.y);
      await sheet.evaluate((element) => {
        const animation = element.getAnimations().find((animation) =>
          !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition))!;
        animation.currentTime = 199;
      });
      expect((await sheet.boundingBox())!.y).toBeGreaterThan(initialCard.y + initialCard.height * 0.98);
      await expect(page).toHaveURL("/album/owned");
      await sheet.evaluate((element) => {
        element.getAnimations().find((animation) =>
          !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition))!.finish();
      });
      await expect(page).toHaveURL(dateUrl);
    }
    await touch.detach();
  });

  test("owner footer retains surfaces and provides Add media and Edit", async ({ page }) => {
    const createdAt = "2026-11-21T04:00:00Z";
    await page.clock.setFixedTime(new Date(createdAt));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
    const album = { id: "owned", name: "Owned album", owner, createdAt, caption: "Caption",
      isPublic: true, mediaCount: 0, previewMediaId: null };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
      if (path === "/api/library/album/owned") return route.fulfill({ json: album });
      return route.fulfill({ json: [] });
    });
    await page.goto("/album?date=2026-11-21");
    const open = page.getByRole("link", { name: "Open album Owned album" });
    await expect(open).toBeVisible();
    const heading = page.locator(".mobile-album-date-heading");
    expect(await heading.evaluate((element) => getComputedStyle(element, "::before").visibility)).toBe("visible");
    const add = page.locator(".mobile-menu-bar__add");
    const ring = add.locator(".mobile-menu-bar__album-ring");
    await expect(ring).toHaveCSS("opacity", "1");
    const circle = (await add.boundingBox())!;
    await open.click();
    const action = page.getByRole("button", { name: "Add media" });
    await expect(action).toBeVisible();
    await expect(action).toHaveCSS("font-size", "15.75px");
    await expect(action).toHaveCSS("font-weight", "700");
    const addIcon = action.locator(".mobile-album-detail__add-label[data-gallery] svg");
    await expect.poll(async () => (await addIcon.boundingBox())?.width).toBe(20);
    await expect(action).toHaveCSS("border-radius", "999px");
    await expect(page.locator(".mobile-album-date-heading .album-date-card__heading")).not.toHaveCSS("box-shadow", "none");
    expect(await page.locator(".mobile-bottom-slot").evaluate((slot) => getComputedStyle(slot, "::after").boxShadow)).not.toBe("none");

    const edit = page.getByRole("button", { name: "Edit album" });
    const mediaBounds = (await action.boundingBox())!;
    const editBounds = (await edit.boundingBox())!;
    expect(mediaBounds.height).toBe(circle.height);
    expect(editBounds.width).toBe(circle.width);
    expect(editBounds.height).toBe(circle.height);
    expect(editBounds.x - mediaBounds.x - mediaBounds.width).toBe(24);

    const label = page.locator(".mobile-album-detail__add-label");
    await page.getByRole("tab", { name: "Location" }).click();
    const locationAction = page.getByRole("button", { name: "Add location" });
    await expect(locationAction).toBeEnabled();
    await expect.poll(async () => (await locationAction.boundingBox())!.width).toBeGreaterThan(mediaBounds.width);
    await expect(edit).toHaveCount(0);
    await expect(label.getByText("Add location")).toHaveCSS("transition-duration", "0.16s");
    await expect(label.getByText("Add location")).toHaveCSS("opacity", "1");
    await expect(label.getByText("Add media")).toHaveCSS("opacity", "0");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("tab", { name: "Gallery" }).click();
    expect(await action.boundingBox()).toEqual(mediaBounds);
    expect(await edit.boundingBox()).toEqual(editBounds);

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
      expect(await heading.evaluate((element) => getComputedStyle(element, "::before").visibility)).toBe("hidden");
      await expect(action).toHaveCSS("color", colorScheme === "light" ? "rgb(34, 34, 34)" : "rgb(8, 8, 8)");
      await expect(edit).toHaveCSS("color", colorScheme === "light" ? "rgb(234, 231, 227)" : "rgb(8, 8, 8)");
      for (const surface of [page.locator(".mobile-album-date-heading .album-date-card__heading"), add]) {
        await expect(surface).toHaveCSS("background-color", colorScheme === "light" ? "rgb(34, 34, 34)" : "rgb(245, 245, 245)");
      }
    }
    await expect(label.getByText("Add media")).toHaveCSS("transition-duration", "0s");
    await expect(label.getByText("Add media")).toHaveCSS("opacity", "1");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album?date=2026-11-21");
    await expect.poll(() => heading.evaluate((element) =>
      getComputedStyle(element, "::before").visibility)).toBe("visible");
  });

  test("album tab side action slides out and back while the primary action resizes", async ({ page }) => {
    const createdAt = "2026-11-21T04:00:00Z";
    await page.clock.setFixedTime(new Date(createdAt));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
    const album = { id: "owned", name: "Owned album", owner, createdAt, albumDate: "2026-11-21",
      isPublic: true, mediaCount: 0, previewMediaId: null };
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
      if (path === "/api/library/album/owned") return route.fulfill({ json: album });
      return route.fulfill({ json: [] });
    });
    await page.goto("/album?date=2026-11-21");
    await page.getByRole("link", { name: "Open album Owned album" }).click();
    await expect(page.getByRole("button", { name: "Edit album" })).toBeVisible();
    await page.waitForTimeout(800);

    for (const hidden of [true, false]) {
      const samples = page.evaluate((hidden) => new Promise<Array<{
        elapsed: number; x: number; surfaceX: number; opacity: number; width: number; surfaceWidth: number;
      }>>((resolve) => {
        const frames: Array<{ elapsed: number; x: number; surfaceX: number; opacity: number; width: number; surfaceWidth: number }> = [];
        const deadline = performance.now() + 4000;
        let started: number | undefined;
        const sample = () => {
          const edit = document.querySelector<HTMLElement>(".mobile-album-detail__edit");
          const side = document.querySelector<HTMLElement>(".mobile-menu-bar__add");
          const primary = document.querySelector<HTMLElement>(".mobile-album-detail__add");
          const surface = document.querySelector<HTMLElement>(".mobile-album-date-heading .album-date-card__heading");
          if (edit && side && primary && surface && edit.hasAttribute("data-hidden") === hidden) {
            started ??= performance.now();
            frames.push({ elapsed: performance.now() - started, x: edit.getBoundingClientRect().x,
              surfaceX: side.getBoundingClientRect().x, opacity: Number(getComputedStyle(edit).opacity),
              width: primary.getBoundingClientRect().width, surfaceWidth: surface.getBoundingClientRect().width });
          }
          if ((started !== undefined && performance.now() - started >= 750) || performance.now() >= deadline) resolve(frames);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }), hidden);
      await page.getByRole("tab", { name: hidden ? "Location" : "Gallery" }).click();
      const frames = await samples;
      expect(frames.length).toBeGreaterThan(5);
      expect(frames.some((frame) => frame.elapsed > 300 && frame.elapsed < 500 && frame.opacity > 0.05 && frame.opacity < 0.95),
        JSON.stringify(frames)).toBe(true);
      expect(hidden ? frames.at(-1)!.x > frames[0].x : frames.at(-1)!.x < frames[0].x).toBe(true);
      expect(hidden ? frames.at(-1)!.width > frames[0].width : frames.at(-1)!.width < frames[0].width).toBe(true);
      for (const frame of frames) {
        expect(Math.abs(frame.x - frame.surfaceX), JSON.stringify(frame)).toBeLessThan(3);
        expect(Math.abs(frame.width - frame.surfaceWidth), JSON.stringify(frame)).toBeLessThan(3);
      }
      if (hidden) await expect(page.getByRole("button", { name: "Edit album" })).toHaveCount(0);
    }

    await page.getByRole("tab", { name: "Location" }).click();
    await page.waitForTimeout(100);
    await page.getByRole("tab", { name: "Gallery" }).click();
    await expect(page.getByRole("button", { name: "Edit album" })).toBeVisible();
    await expect.poll(async () => page.locator(".mobile-album-detail__edit").evaluate((element) =>
      Number(getComputedStyle(element).opacity))).toBe(1);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("tab", { name: "Location" }).click();
    await expect(page.locator(".mobile-album-detail__edit")).toHaveCSS("visibility", "hidden");
    await expect(page.locator(".mobile-album-detail__edit")).toHaveCSS("transition-duration", "0s");

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/album/owned");
    const directEdit = page.locator(".mobile-album-detail__edit");
    await expect(directEdit).toBeVisible();
    await page.waitForTimeout(700);
    const directStart = (await directEdit.boundingBox())!.x;
    await page.getByRole("tab", { name: "Location" }).click();
    await page.waitForTimeout(250);
    const directMotion = await directEdit.evaluate((element) => ({
      x: element.getBoundingClientRect().x,
      opacity: Number(getComputedStyle(element).opacity),
    }));
    expect(directMotion.x).toBeGreaterThan(directStart);
    expect(directMotion.opacity).toBeGreaterThan(0);
    expect(directMotion.opacity).toBeLessThan(1);
  });

  test("album footer slides for the full mobile motion duration", async ({ page }) => {
    const viewer = { id: "viewer", username: "Jamie", role: "user", status: "active" };
    const album = { id: "footer-motion", name: "Footer motion", owner: { id: "owner", username: "Alex" },
      caption: "Caption", isPublic: false, mediaCount: 0, previewMediaId: null };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, viewer);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/library/album/footer-motion") return route.fulfill({ json: album });
      return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
    });

    await page.goto("/album/footer-motion");
    const footer = page.locator(".mobile-album-detail__footer");
    await expect(footer).toHaveAttribute("aria-hidden", "true");
    await page.getByRole("tab", { name: "Location" }).tap();
    await expect(footer.getByRole("button", { name: "Request", exact: true })).toBeEnabled();
    await expect(footer).toHaveCSS("transition-duration", "0.6s");
    await expect.poll(() => footer.evaluate((element) => getComputedStyle(element).transform))
      .toBe("matrix(1, 0, 0, 1, 0, 0)");
    const visibleY = (await footer.boundingBox())!.y;
    await page.getByRole("tab", { name: "Gallery" }).tap();
    await expect(footer).toHaveAttribute("aria-hidden", "true");
    const motion = await footer.evaluate((element) => {
      const transition = element.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === "transform");
      if (!transition) return null;
      transition.pause();
      transition.currentTime = 300;
      const button = element.querySelector("button")!.getBoundingClientRect();
      const card = element.closest(".mobile-album-detail__card")!.getBoundingClientRect();
      return {
        duration: transition.effect?.getTiming().duration,
        midpoint: element.getBoundingClientRect().y,
        height: element.getBoundingClientRect().height,
        visibleButtonHeight: Math.max(0, Math.min(button.bottom, card.bottom) - Math.max(button.top, card.top)),
      };
    });
    expect(motion?.duration).toBe(600);
    expect(motion!.midpoint).toBeGreaterThan(visibleY);
    expect(motion!.midpoint).toBeLessThan(visibleY + motion!.height);
    expect(motion!.visibleButtonHeight).toBeGreaterThan(10);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("tab", { name: "Location" }).tap();
    await expect(footer).toHaveCSS("transition-duration", "0s");
  });

  test("expands Add media and opens album images in a full-screen viewer", async ({ page }) => {
    const createdAt = "2026-11-21T04:00:00Z";
    await page.clock.setFixedTime(new Date(createdAt));
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
    const contributor = { ...owner, id: "contributor", username: "Jamie" };
    const album = { id: "riverside", name: "Riverside", owner, createdAt, isPublic: true,
      previewMediaId: "custom-cover", caption: "Riverside caption", imageCount: 24, videoCount: 1, mediaCount: 25 };
    const photos = Array.from({ length: 24 }, (_, index) => {
      const id = index === 0 ? "river" : index === 1 ? "bridge" : `photo-${index + 1}`;
      return { id, mediaKind: "image", originalFilename: id + ".png", createdAt };
    });
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, contributor);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/library/album/riverside/media/file/") && route.request().method() === "PUT") {
        return route.fulfill({ json: { mediaId: url.pathname.split("/").at(-1) } });
      }
      if (url.pathname === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
      if (url.pathname === "/api/library/album/riverside") return route.fulfill({ json: album });
      if (url.pathname === "/api/library/album/riverside/media") {
        if (url.searchParams.get("mediaKind") === "video") return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
        const offset = Number(url.searchParams.get("offset"));
        return route.fulfill({ json: { items: photos.slice(offset, offset + 20), offset, total: photos.length } });
      }
      if (url.pathname.endsWith("/file")) return route.fulfill({ contentType: "image/png", body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64",
      ) });
      return route.fulfill({ json: [] });
    });

    await page.goto("/album?date=" + createdAt.slice(0, 10));
    const menu = page.locator(".mobile-menu-bar");
    const open = page.getByRole("link", { name: "Open album Riverside" });
    await open.waitFor();
    test.skip(await menu.count() === 0, "Mobile app only");
    const listAdd = page.locator(".mobile-menu-bar__add");
    const collapsed = (await listAdd.boundingBox())!;
    const collapsedBorder = await listAdd.evaluate((element) => getComputedStyle(element).borderTopColor);
    const footer = page.locator(".mobile-album-detail__footer");
    await open.click();
    await expect(page.getByRole("heading", { name: "Riverside", exact: true })).toBeVisible();
    await expect(page.locator(".mobile-album-detail__byline")).toHaveText("Hanoi, Vietnam");
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(footer).toHaveAttribute("data-visible", "true");
    await expect(page.getByRole("button", { name: "Add comment", exact: true })).toHaveCount(0);
    await expect(listAdd).toBeHidden();

    await expect(page.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true");
    const picker = page.waitForEvent("filechooser");
    await footer.getByRole("button", { name: "Add media", exact: true }).click();
    const files = await picker;
    expect(files.isMultiple()).toBe(true);
    const contribution = page.waitForRequest((request) =>
      new URL(request.url()).pathname.startsWith("/api/library/album/riverside/media/file/") && request.method() === "PUT");
    await files.setFiles({ name: "contribution.png", mimeType: "image/png", buffer: Buffer.from("test image") });
    expect((await contribution).postData()).toContain('filename="contribution.png"');
    await expect(page.getByRole("tab", { name: "About" })).toHaveCount(0);
    await expect(page.locator(".album-page__grid")).toHaveCount(0);
    await expect(menu).toHaveAttribute("inert", "");
    const menuOffscreen = () => menu.evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      return bounds.right <= 0 || bounds.left >= innerWidth || bounds.top >= innerHeight;
    });
    await expect.poll(menuOffscreen).toBe(true);
    await page.mouse.move(195, 220);
    await page.mouse.wheel(0, 600);
    await expect(menu).toHaveAttribute("inert", "");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect.poll(menuOffscreen).toBe(true);
    const aboveAdd = async () => {
      const panel = (await page.getByRole("tabpanel").boundingBox())!;
      return panel.y + panel.height <= (await footer.boundingBox())!.y;
    };
    await expect.poll(aboveAdd).toBe(true);
    await page.getByRole("tab", { name: "Location" }).click();
    await expect(page.getByRole("tabpanel", { name: "Location" })).toBeEmpty();
    await page.getByRole("tab", { name: "Gallery" }).click();
    const gallery = page.getByRole("tabpanel", { name: "Gallery" });
    await expect(gallery.getByRole("group", { name: "Filter by media type" })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 420 });
    await expect.poll(aboveAdd).toBe(true);
    await page.setViewportSize({ width: 390, height: 670 });
    const first = gallery.getByRole("button", { name: "river.png" });
    await expect(first).toBeVisible();
    await page.evaluate(() => {
      document.addEventListener("animationstart", (event) => {
        if (!(event.target instanceof HTMLDialogElement) || !event.animationName.startsWith("mobile-viewer-")) return;
        const root = document.documentElement;
        root.dataset.viewerFades = [root.dataset.viewerFades, event.animationName].filter(Boolean).join(" ");
      });
    });
    await first.tap();
    const viewer = page.getByRole("dialog", { name: "Media viewer" });
    await expect(viewer).toBeVisible();
    await expect(viewer).toHaveCSS("background-color", "rgb(0, 0, 0)");
    expect(await viewer.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 670 });
    const closeViewer = viewer.getByRole("button", { name: "Close image preview" });
    const viewerFades = page.locator("html");
    await expect(viewerFades).toHaveAttribute("data-viewer-fades", "mobile-viewer-enter");
    await expect(closeViewer).toBeInViewport();
    expect(await closeViewer.boundingBox()).toEqual({ x: 342, y: 8, width: 40, height: 40 });
    await expect(closeViewer.locator("svg")).toHaveCSS("stroke", "rgb(255, 255, 255)");
    await expect(closeViewer).toHaveCSS("background-color", "rgb(48, 48, 48)");
    await closeViewer.hover();
    await expect(closeViewer).toHaveCSS("background-color", "rgb(48, 48, 48)");
    await expect(closeViewer).not.toHaveAttribute("title", /./);
    await expect(viewer.getByRole("tooltip")).toHaveCount(0);
    const photoStage = viewer.locator('[data-active="true"]');
    const activePhoto = photoStage.locator("img").first();
    await expect(activePhoto).toHaveAttribute("alt", "river.png");
    const scale = () => activePhoto.evaluate((image) => {
      const transform = getComputedStyle(image).transform;
      return transform === "none" ? 1 : new DOMMatrixReadOnly(transform).a;
    });
    await photoStage.dblclick();
    await expect.poll(scale).toBe(2.5);
    await photoStage.dblclick();
    await expect.poll(scale).toBe(1);

    const touch = await page.context().newCDPSession(page);
    const pinchPoints = (radius: number) => [{ x: 195 - radius, y: 335, id: 1 }, { x: 195 + radius, y: 335, id: 2 }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pinchPoints(40) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pinchPoints(100) });
    await expect.poll(scale).toBeCloseTo(2.5);
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pinchPoints(40) });
    await expect.poll(scale).toBe(1);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await photoStage.tap();
    await photoStage.tap();
    await expect.poll(scale).toBe(2.5);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: 335 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 255, y: 335 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => activePhoto.evaluate((image) => new DOMMatrixReadOnly(getComputedStyle(image).transform).e))
      .toBeGreaterThan(40);

    await page.keyboard.press("ArrowRight");
    await expect(activePhoto).toHaveAttribute("alt", "bridge.png");
    await expect.poll(scale).toBe(1);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 65, y: 330 }] });
    for (const x of [100, 155, 210, 285, 330]) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 330 }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(viewer.locator('[data-active="true"] img').first()).toHaveAttribute("alt", "river.png");
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(viewerFades).toHaveAttribute("data-viewer-fades", "mobile-viewer-enter mobile-viewer-exit");
    await first.click();
    await expect(viewerFades).toHaveAttribute("data-viewer-fades", "mobile-viewer-enter mobile-viewer-exit mobile-viewer-enter");
    await closeViewer.click();
    await expect(viewer).toHaveCount(0);
    const completedFades = "mobile-viewer-enter mobile-viewer-exit mobile-viewer-enter mobile-viewer-exit";
    await expect(viewerFades).toHaveAttribute("data-viewer-fades", completedFades);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await first.click();
    await expect(viewer).toHaveCSS("animation-name", "none");
    await viewer.dispatchEvent("cancel", { cancelable: true });
    await expect(viewer).toHaveCount(0);
    await expect(viewerFades).toHaveAttribute("data-viewer-fades", completedFades);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await touch.detach();
    await expect(gallery.getByRole("button", { name: "Load more" })).toHaveCount(0);
    const lateTile = gallery.getByRole("button", { name: "photo-24.png" });
    await expect(lateTile).toHaveCount(0);
    const footerPosition = await footer.boundingBox();
    await gallery.evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
    await expect(lateTile).toBeAttached();
    expect(await footer.boundingBox()).toEqual(footerPosition);
    await expect.poll(aboveAdd).toBe(true);
    await page.emulateMedia({ colorScheme: null, reducedMotion: "no-preference" });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(open).toBeVisible();
    await expect(menu).toHaveAttribute("inert", "");
    await expect.poll(() => listAdd.boundingBox()).toEqual(collapsed);
    await expect(listAdd).toHaveCSS("border-top-color", collapsedBorder);
  });
});

test("mobile album add ring preserves solid fill in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page" ? { items: [], hasMore: false } : [] });
  });
  await page.goto("/album");
  await page.locator(".mobile-albums-page").waitFor();
  const action = page.locator(".mobile-menu-bar__add");
  await expect(action).toBeVisible();
  await expect(action.locator(".mobile-menu-bar__album-ring")).toHaveCSS("opacity", "0");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    await expect(action).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(255, 255, 255)");
  }
});

test("mobile album ring follows the top visible preview while scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page" ? {
      items: ["First", "Second", "Third", "Fourth"].map((name, index) => ({
        id: name, name, owner, createdAt: `2026-11-21T0${4 - index}:00:00Z`, mediaCount: 0, isPublic: false,
      })),
      hasMore: false,
    } : [] });
  });
  await page.goto("/album?date=2026-11-21");
  const action = page.locator(".mobile-menu-bar__add");
  const viewport = page.locator(".album-date-view__viewport");
  const cards = viewport.locator("[data-album-exit-item]");
  const progress = action.locator(".mobile-menu-bar__album-progress");
  await expect(cards).toHaveCount(4);
  await expect(action).toHaveAccessibleDescription(/Album 1 of 4/);
  await viewport.evaluate((element) => {
    const first = element.querySelector<HTMLElement>("[data-album-exit-item]")!;
    element.scrollTop += first.getBoundingClientRect().bottom - element.getBoundingClientRect().top - 10;
  });
  await expect(action).toHaveAccessibleDescription(/Album 1 of 4/);
  await expect(action).toHaveAccessibleName("Add album");
  await expect(action).toHaveAccessibleDescription(/Album 1 of 4/);
  await viewport.evaluate((element) => {
    const second = element.querySelectorAll<HTMLElement>("[data-album-exit-item]")[1];
    element.scrollTop += second.getBoundingClientRect().top - element.getBoundingClientRect().top + 10;
  });
  await expect(action).toHaveAccessibleDescription(/Album 2 of 4/);
  await expect(progress).toHaveAttribute("stroke-dashoffset", "0.5");
  await viewport.evaluate((element) => {
    const third = element.querySelectorAll<HTMLElement>("[data-album-exit-item]")[2];
    element.scrollTop += third.getBoundingClientRect().top - element.getBoundingClientRect().top + 10;
  });
  await expect(action).toHaveAccessibleDescription(/Album 3 of 4/);
  for (const height of [800, 1000]) {
    await page.setViewportSize({ width: 390, height });
    await expect.poll(() => viewport.evaluate((element) => {
      const last = element.querySelectorAll<HTMLElement>("[data-album-exit-item]")[3];
      element.scrollTop += last.getBoundingClientRect().top - element.getBoundingClientRect().top;
      return Math.abs(last.getBoundingClientRect().top - element.getBoundingClientRect().top);
    })).toBeLessThan(1);
    await expect(action).toHaveAccessibleDescription(/Album 4 of 4/);
    await expect(progress).toHaveAttribute("stroke-dashoffset", "0");
  }
  await viewport.evaluate((element) => {
    const second = element.querySelectorAll<HTMLElement>("[data-album-exit-item]")[1];
    element.scrollTop += second.getBoundingClientRect().top - element.getBoundingClientRect().top + 10;
  });
  await expect(action).toHaveAccessibleDescription(/Album 2 of 4/);
  await action.focus();
  await action.press("ArrowUp");
  await action.press("Enter");
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(action).toHaveAccessibleDescription(/Album 1 of 4/);
  await expect(progress).toHaveAttribute("stroke-dashoffset", "0.75");
  const dates = page.getByRole("group", { name: "Album dates" });
  await dates.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  await expect(action).not.toHaveAttribute("data-album-ring");
  await dates.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(action).toHaveAccessibleDescription(/Album 1 of 4/);
});

test("mobile album ring draws on entry and retracts when returning to the overview", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === "/api/library/album/page" ? { items: [
      { id: "first", name: "First", owner, createdAt: "2026-11-21T03:00:00Z", mediaCount: 0, isPublic: false },
      { id: "second", name: "Second", owner, createdAt: "2026-11-21T02:00:00Z", mediaCount: 0, isPublic: false },
    ], hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-21");
  const action = page.locator(".mobile-menu-bar__add");
  const reveal = action.locator(".mobile-menu-bar__album-reveal");
  await expect(action).toHaveAttribute("data-album-ring", "true");
  const offsets = await reveal.evaluate((circle) => {
    const animation = circle.getAnimations().find((item) => item instanceof CSSTransition && item.transitionProperty === "stroke-dashoffset");
    if (!animation) return null;
    animation.pause();
    return [0, 250].map((time) => {
      animation.currentTime = time;
      return Number.parseFloat(getComputedStyle(circle).strokeDashoffset);
    });
  });
  expect(offsets).not.toBeNull();
  expect(offsets![0]).toBeCloseTo(1);
  expect(offsets![1]).toBeGreaterThan(0);
  expect(offsets![1]).toBeLessThan(1);
  await expect(action.locator(".mobile-menu-bar__album-ring")).toHaveCSS("opacity", "1");
  const halfway = await action.screenshot();
  await reveal.evaluate((circle) => {
    circle.getAnimations().forEach((animation) => animation.finish());
  });
  const full = await action.screenshot();
  expect(halfway.equals(full)).toBe(false);
  await expect(reveal).toHaveCSS("stroke-dashoffset", "0px");
  await page.locator(".album-date-view__viewport").evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(action).toHaveAccessibleDescription(/Album 2 of 2/);
  await expect(action.locator(".mobile-menu-bar__album-progress")).toHaveAttribute("stroke-dashoffset", "0");
  expect(await reveal.evaluate((circle) => circle.getAnimations().length)).toBe(0);

  const dates = page.getByRole("group", { name: "Album dates" });
  await dates.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  await expect(action).not.toHaveAttribute("data-album-ring");
  await expect(reveal).toHaveCSS("stroke-dashoffset", "1px");
  await dates.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(action).toHaveAttribute("data-album-ring", "true");
  await expect(reveal).toHaveCSS("stroke-dashoffset", "0px");

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/album$/);
  await expect(action).not.toHaveAttribute("data-album-ring");
  const retraction = await reveal.evaluate((circle) => {
    const animation = circle.getAnimations().find((item) => item instanceof CSSTransition && item.transitionProperty === "stroke-dashoffset");
    if (!animation) return null;
    const opacity = getComputedStyle(circle.closest("svg")!).opacity;
    const offsets = [0, 125, 250, 375].map((time) => {
      animation.currentTime = time;
      return Number.parseFloat(getComputedStyle(circle).strokeDashoffset);
    });
    return { offsets, opacity };
  });
  expect(retraction).not.toBeNull();
  for (const [index, offset] of retraction!.offsets.entries()) {
    expect(offset).toBeCloseTo(index / 4, 2);
  }
  expect(retraction!.opacity).toBe("1");
  await expect(reveal).toHaveCSS("stroke-dashoffset", "1px");
  await expect(action.locator(".mobile-menu-bar__album-ring")).toHaveCSS("opacity", "0");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/album?date=2026-11-21");
  await expect(action).toHaveAttribute("data-album-ring", "true");
  await expect(reveal).toHaveCSS("transition-duration", "0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
  await expect(reveal).toHaveCSS("transition-duration", "0s");
});

test("album position ring uses solid color and dims unviewed segments", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") {
      return route.fulfill({ json: { items: [
        { id: "first", name: "First", owner, createdAt: "2026-11-21T03:00:00Z", mediaCount: 0, isPublic: false },
        { id: "second", name: "Second", owner, createdAt: "2026-11-21T02:00:00Z", mediaCount: 0, isPublic: false },
        { id: "third", name: "Third", owner, createdAt: "2026-11-21T01:00:00Z", mediaCount: 0, isPublic: false },
      ], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album?date=2026-11-21");
  await page.locator(".mobile-albums-page").waitFor();
  const ring = page.locator(".mobile-menu-bar__album-ring");
  const track = ring.locator(".mobile-menu-bar__album-track");
  const progress = ring.locator(".mobile-menu-bar__album-progress");
  await expect(ring).toHaveCSS("opacity", "1");
  await expect(track).toHaveCSS("opacity", "0.25");
  await expect(progress).toHaveCSS("opacity", "1");
  expect(await track.getAttribute("stroke")).toBe("#ff5e00");
  expect(await progress.getAttribute("stroke")).toBe("#ff5e00");
  await expect(ring.locator("linearGradient")).toHaveCount(0);
});

test("mobile album center Add button preserves the queue and Move up returns to the first album", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-21T04:00:00Z"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") {
      return route.fulfill({ json: { items: [
        { id: "first", name: "First", owner, createdAt: "2026-11-21T03:00:00Z", mediaCount: 0, isPublic: false },
        { id: "second", name: "Second", owner, createdAt: "2026-11-21T02:00:00Z", mediaCount: 0, isPublic: false },
        { id: "third", name: "Third", owner, createdAt: "2026-11-21T01:00:00Z", mediaCount: 0, isPublic: false },
      ], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  await page.locator(".mobile-albums-page, .album-page").waitFor();
  const mobile = page.locator(".mobile-albums-page");
  test.skip(await mobile.count() === 0, "Mobile presentation only");
  const create = page.getByRole("button", { name: "Add album", exact: true });
  const pageTitle = page.getByRole("banner").getByRole("heading", { name: "Album" }).locator(".mobile-page-title");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(create).toHaveCount(1);
  const action = page.locator(".mobile-menu-bar__add");
  const arrow = action.locator(".mobile-menu-bar__move-up");
  const progress = action.locator(".mobile-menu-bar__album-progress");
  const first = page.getByRole("heading", { name: "First", exact: true });
  await expect(create).toBeVisible();
  await expect(create.locator(".mobile-menu-bar__plus svg")).toHaveCSS("width", "20px");
  await expect(create.locator("svg line")).toHaveCount(2);
  await expect(pageTitle).toHaveCSS("background-image", "none");
  await expect(create).toHaveCSS("background-image", "none");
  const plusLine = create.locator("svg line").last();
  const transform = () => plusLine.evaluate((line) => getComputedStyle(line).transform);
  const initialTransform = await transform();
  await create.hover({ position: { x: 6, y: 28 } });
  await expect.poll(transform).not.toBe(initialTransform);
  await expect(create).toHaveCSS("animation-name", "none");
  await page.mouse.move(1, 1);
  await expect.poll(transform).toBe(initialTransform);
  await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
  await expect(create).toHaveCSS("transition-duration", "0s");
  await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
  await expect(progress).toBeVisible();
  expect(Number(await progress.getAttribute("r")) + 1.25).toBe(28);
  expect(await action.locator(".mobile-menu-bar__album-ring").boundingBox()).toEqual(await action.boundingBox());
  await expect(action).toHaveAccessibleDescription(/Album 1 of 3/);
  await expect(arrow).toHaveCSS("opacity", "0");
  const button = (await create.boundingBox())!;
  const queue = (await page.locator(".album-date-view__queue").boundingBox())!;
  const nav = (await navigation.boundingBox())!;
  expect(button.x - (nav.x + nav.width)).toBeCloseTo(8, 0);
  expect(nav.height).toBe(40);
  expect(button.width).toBe(40);
  expect(button.height).toBe(40);
  expect(button.y + button.height / 2).toBeCloseTo(nav.y + nav.height / 2, 0);
  await expect(create).toHaveText("");
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    const foreground = colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)";
    const label = colorScheme === "dark" ? "rgb(28, 28, 28)" : "rgb(234, 231, 227)";
    await expect(pageTitle).toHaveCSS("color", foreground);
    await expect(create).toHaveCSS("background-color", foreground);
    await expect(create).toHaveCSS("color", label);
    await expect(create).toHaveCSS("border-radius", "50%");
    await expect(create).not.toHaveCSS("box-shadow", /inset/);
  }
  await page.getByRole("button", { name: "Next album: Second" }).click();
  await expect(action).toHaveAccessibleDescription(/Album 2 of 3/);
  expect(Number(await progress.getAttribute("stroke-dashoffset"))).toBeCloseTo(1 / 3);
  await expect(progress).toHaveCSS("transition-property", "stroke-dashoffset");
  await expect(action.locator(".mobile-menu-bar__album-track")).toHaveCSS("opacity", "0.25");
  await expect(progress).toHaveCSS("opacity", "1");
  expect(await action.locator(".mobile-menu-bar__album-track").getAttribute("stroke")).toBe("#ff5e00");
  expect(await progress.getAttribute("stroke")).toBe("#ff5e00");
  const [segment, gap] = (await action.locator(".mobile-menu-bar__album-segments").getAttribute("stroke-dasharray"))!.split(" ").map(Number);
  expect(gap).toBeGreaterThan(0);
  expect(segment + gap).toBeCloseTo(1 / 3);
  await expect(action.locator("linearGradient")).toHaveCount(0);
  await page.getByRole("button", { name: "Next album: Third" }).click();
  await expect(action).toHaveAccessibleDescription(/Album 3 of 3/);
  await expect(progress).toHaveAttribute("stroke-dashoffset", "0");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(progress).toBeVisible();
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 390 });
  await mobile.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(action).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(pageTitle).toHaveCSS("animation-name", "none");
  await expect(create).toHaveCSS("animation-name", "none");
  await create.hover({ position: { x: 6, y: 28 } });
  await expect.poll(transform).toBe(initialTransform);
  await expect(progress).toHaveCSS("transition-duration", "0s");
  await expect(arrow).toHaveCSS("transition-duration", "0s");
  await action.focus();
  await action.press("ArrowUp");
  await action.press("Enter");
  await expect(first).toBeVisible();
  await expect(action).toHaveAccessibleName("Add album");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await page.locator(".album-date-view__queue").boundingBox()).toEqual(queue);
  for (const height of [520, 390]) {
    await page.setViewportSize({ width: 390, height });
    const preview = (await page.locator(".album-date-card--featured .album-date-card__preview").boundingBox())!;
    expect(preview.height, `preview height at ${height}px`).toBeGreaterThan(16);
    const beforeScroll = await create.boundingBox();
    await mobile.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    expect(await create.boundingBox()).toEqual(beforeScroll);
    await expect(create).toBeInViewport();
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await create.hover();
  await page.mouse.down();
  await expect(create).toHaveCSS("animation-name", "none");
  await expect.poll(() => create.evaluate((element) =>
    element.getAnimations().some((animation) => animation.effect instanceof KeyframeEffect && animation.effect.getKeyframes().some((frame) => Number(frame.scale) === 0.97)))).toBe(true);
  await expect.poll(() => create.evaluate((element) => getComputedStyle(element).scale)).toBe("0.97");
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect.poll(() => create.evaluate((element) =>
    element.getAnimations().some((animation) => animation.playbackRate < 0))).toBe(true);
  await expect.poll(() => create.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
  await create.click();
  const dialog = page.getByRole("dialog", { name: "New album" });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/album$/);
  await expect(create).toBeFocused();
  await create.click();
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Wednesday, November 18, 2026" }).click();
  await expect(create).toHaveCount(1);
  await page.route("**/api/library/album/page**", (route) => route.fulfill({ json: { items: [
    { id: "first", name: "First", owner, createdAt: "2026-11-21T03:00:00Z", mediaCount: 0, isPublic: false },
  ], hasMore: false } }));
  await page.reload();
  await page.getByRole("button", { name: "Saturday, November 21, 2026", exact: true }).click();
  await expect(action).toHaveAccessibleDescription(/Album 1 of 1/);
  await expect(action.locator(".mobile-menu-bar__album-ring")).toHaveCSS("opacity", "1");
  await expect(action.locator(".mobile-menu-bar__album-segments")).not.toHaveAttribute("stroke-dasharray");
  await expect(action.locator(".mobile-menu-bar__album-segments")).toHaveAttribute("stroke-dashoffset", "0");
  await expect(progress).toHaveAttribute("stroke-dashoffset", "0");
});

test("mobile album covers and text leave their placeholders independently", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  const albums = ["first", "second"].map((id) => ({
    id, name: id, owner, createdAt: new Date().toISOString(), previewMediaId: id, mediaCount: 1, isPublic: false,
  }));
  let releaseFeatured!: () => void;
  let releaseNext!: () => void;
  const featuredResponse = new Promise<void>((resolve) => { releaseFeatured = resolve; });
  const nextResponse = new Promise<void>((resolve) => { releaseNext = resolve; });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: albums, hasMore: false } });
    if (path.endsWith("/first/file")) {
      await featuredResponse;
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64"),
      });
    }
    if (path.endsWith("/second/file")) {
      await nextResponse;
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/album", { waitUntil: "domcontentloaded" });
  const mobile = page.locator(".mobile-albums-page");
  await page.locator(".mobile-albums-page, .album-page").waitFor();
  test.skip(await mobile.count() === 0, "Mobile presentation only");
  const featured = mobile.locator("article.album-date-card--featured");
  const next = mobile.locator("button.album-date-card--compact");
  try {
    for (const card of [featured, next]) {
      await expect(card.locator(".album-date-card__text-placeholder")).toBeVisible();
      await expect(card.locator(".album-date-card__preview[data-cover-loading] .album-date-card__cover-icon")).toBeVisible();
      await expect(card.locator(".album-date-card__name")).toHaveCSS("opacity", "0");
      await expect(card.locator(".album-date-card__byline")).toHaveCSS("opacity", "0");
      await expect(card.locator("img")).toHaveCSS("opacity", "0");
    }
    releaseFeatured();
    await expect(featured.locator(".album-date-card__text-placeholder")).toHaveCount(0);
    await expect(featured.locator("img")).toHaveCSS("opacity", "1");
    await expect(featured.locator(".album-date-card__name")).toHaveCSS("opacity", "1");
    await expect(next.locator(".album-date-card__text-placeholder")).toBeVisible();
    releaseNext();
    await expect(next.locator(".album-date-card__text-placeholder")).toHaveCount(0);
    await expect(next.locator(".album-date-card__byline")).toHaveCSS("opacity", "1");
    await expect(next.locator(".album-date-card__preview[data-empty] .album-date-card__cover-icon")).toBeVisible();
  } finally {
    releaseFeatured();
    releaseNext();
  }
});

test("mobile album frames enter in sequence and respect reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-21T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  let releaseResponse = () => {};
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    if (new URL(route.request().url()).pathname === "/api/library/album/page") {
      await new Promise<void>((resolve) => { releaseResponse = resolve; });
      return route.fulfill({ json: { items: ["One", "Two"].map((name, index) => ({
        id: name, name, owner, createdAt: `2026-11-21T0${3 - index}:00:00Z`, mediaCount: 0, isPublic: false,
      })), hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.emulateMedia({ reducedMotion });
    await page.goto("/album");
    const mobile = page.locator(".mobile-albums-page");
    await expect(mobile.locator(".album-date-card--placeholder")).toHaveCount(2);
    const entrance = mobile.evaluate((root) => new Promise<{ staggered: boolean; initial: number[]; placeholders: number[]; aligned: boolean }>((resolve) => {
      const deadline = performance.now() + 2000;
      let initial: number[] = [];
      function sample() {
        const frames = Array.from(root.querySelectorAll<HTMLElement>(
          ".album-date-view__main-frame:not([inert]), .album-date-view__sub-frame:not([inert])",
        )).filter((frame) => frame.querySelector(".album-date-card:not(.album-date-card--placeholder)"));
        if (frames.length === 2) {
          const opacity = frames.map((frame) => Number(getComputedStyle(frame).opacity));
          if (!initial.length) initial = opacity;
          if (opacity[0] >= 0.7 && opacity[0] < 1 && opacity[1] === 0) {
            const holders = Array.from(root.querySelectorAll<HTMLElement>("[data-entrance-placeholder]"));
            const placeholders = holders.map((frame) => Number(getComputedStyle(frame).opacity));
            const body = root.querySelector<HTMLElement>(".album-date-view__body")!;
            const bodyStyle = getComputedStyle(body);
            const innerWidth = body.getBoundingClientRect().width
              - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight);
            const aligned = Math.abs(frames[0].getBoundingClientRect().width - innerWidth) < 1
              && holders.length === 1 && holders[0].classList.contains("album-date-view__sub-frame") && holders.every((holder) => {
              const skeleton = holder.getBoundingClientRect();
              const card = frames[1].getBoundingClientRect();
              return Math.abs(skeleton.left - card.left) < 1 && Math.abs(skeleton.top - card.top) < 1
                && Math.abs(skeleton.width - card.width) < 1 && Math.abs(skeleton.height - card.height) < 1;
            });
            return resolve({ staggered: true, initial, placeholders, aligned });
          }
        }
        if (performance.now() >= deadline) return resolve({ staggered: false, initial, placeholders: [], aligned: false });
        requestAnimationFrame(sample);
      }
      sample();
    }));
    releaseResponse();
    const result = await entrance;
    expect(result.initial).toHaveLength(2);
    if (reducedMotion === "no-preference") {
      expect(result.staggered).toBe(true);
      expect(result.placeholders).toEqual([1]);
      expect(result.aligned).toBe(true);
      await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home" }).click();
      await expect(page).toHaveURL("/");
      await page.setViewportSize({ width: 320, height: 800 });
      const cachedEntrance = page.evaluate(() => new Promise<boolean>((resolve) => {
        const deadline = performance.now() + 2000;
        function sample() {
          const frames = Array.from(document.querySelectorAll<HTMLElement>(
            ".mobile-albums-page .album-date-view__main-frame:not([inert]), .mobile-albums-page .album-date-view__sub-frame:not([inert])",
          ));
          if (frames.length === 2) {
            const opacity = frames.map((frame) => Number(getComputedStyle(frame).opacity));
            if (opacity[0] >= 0.7 && opacity[0] < 1 && opacity[1] === 0) {
              const placeholders = Array.from(document.querySelectorAll<HTMLElement>(
                ".mobile-albums-page [data-entrance-placeholder]",
              ));
              const body = document.querySelector<HTMLElement>(".mobile-albums-page .album-date-view__body")!;
              const bodyStyle = getComputedStyle(body);
              const innerWidth = body.getBoundingClientRect().width
                - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight);
              return resolve(Math.abs(frames[0].getBoundingClientRect().width - innerWidth) < 1
                && placeholders.length === 1 && placeholders[0].classList.contains("album-date-view__sub-frame")
                && Number(getComputedStyle(placeholders[0]).opacity) === 1
                && placeholders.every((placeholder) => {
                  const skeleton = placeholder.getBoundingClientRect();
                  const card = frames[1].getBoundingClientRect();
                  return Math.abs(skeleton.left - card.left) < 1 && Math.abs(skeleton.top - card.top) < 1
                    && Math.abs(skeleton.width - card.width) < 1 && Math.abs(skeleton.height - card.height) < 1;
                }));
            }
          }
          if (performance.now() >= deadline) return resolve(false);
          requestAnimationFrame(sample);
        }
        sample();
      }));
      await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Album" }).click();
      expect(await cachedEntrance).toBe(true);
    } else {
      expect(result.staggered).toBe(false);
      expect(result.initial).toEqual([1, 1]);
    }
  }
});

test("both mobile album placeholders fade out on an empty result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt: "" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  let releaseResponse!: () => void;
  const responseReady = new Promise<void>((resolve) => { releaseResponse = resolve; });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/library/album/page") {
      await responseReady;
      return route.fulfill({ json: { items: [], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/album");
  const mobile = page.locator(".mobile-albums-page");
  const placeholders = mobile.locator(".album-date-card--placeholder");
  await expect(placeholders).toHaveCount(2);
  for (const placeholder of await placeholders.all()) {
    await expect(placeholder.locator(".album-date-card__cover-icon")).toBeVisible();
  }
  const fade = mobile.evaluate((element) => new Promise<number>((resolve) => {
    const deadline = performance.now() + 1_500;
    function sample() {
      const fading = Array.from(element.querySelectorAll("[inert] > .album-date-card--placeholder"))
        .filter((placeholder) => {
          const opacity = Number(getComputedStyle(placeholder.parentElement!).opacity);
          return opacity > 0 && opacity < 1;
        });
      if (fading.length === 2 || performance.now() >= deadline) resolve(fading.length);
      else requestAnimationFrame(sample);
    }
    sample();
  }));
  releaseResponse();
  expect(await fade).toBe(2);
  await expect(placeholders).toHaveCount(0);
  await expect(mobile.locator(".empty-state")).toBeVisible();
  await expect(mobile.locator(".empty-state__action")).toHaveCount(0);
  const create = page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Add album" });
  await expect(create).toBeVisible();
  await expect(create).toHaveText("");
  await create.click();
  await expect(page.getByRole("dialog", { name: "New album" })).toBeVisible();
});

test("shared button variants keep their labels plain on hover", async ({ page }) => {
  await page.goto("/login");
  await page.locator("button").first().waitFor();
  const variants = ["btn--primary", "btn--secondary", "btn--ghost", "dialog-action"];
  await page.evaluate((classes) => {
    const controls = document.createElement("div");
    controls.style.cssText = "position:fixed;z-index:200000;inset:10px auto auto 10px;display:grid;gap:4px";
    classes.forEach((variant) => {
      const button = document.createElement("button");
      button.className = `btn ${variant}`;
      button.textContent = variant;
      controls.append(button);
    });
    document.body.append(controls);
  }, variants);
  for (const name of variants) {
    const button = page.getByRole("button", { name, exact: true });
    await button.hover();
    await expect(button).toHaveCSS("text-decoration-line", "none");
  }
});

test("shared button press feedback respects input and motion settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/login");
  await expect(page.locator("button").first()).toBeVisible();
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "Motion test";
    button.style.cssText = "position:fixed;top:10px;left:10px;z-index:200000;scale:.8;transition:opacity 320ms ease";
    document.body.append(button);
    const disabled = document.createElement("button");
    disabled.textContent = "Disabled motion test";
    disabled.disabled = true;
    disabled.style.cssText = "position:fixed;top:60px;left:10px;z-index:200000";
    document.body.append(disabled);
    const roleButton = document.createElement("div");
    roleButton.setAttribute("role", "button");
    roleButton.tabIndex = 0;
    roleButton.textContent = "Role motion test";
    roleButton.style.cssText = "position:fixed;top:110px;left:10px;z-index:200000";
    document.body.append(roleButton);
  });
  const button = page.getByRole("button", { name: "Motion test", exact: true });
  const disabled = page.getByRole("button", { name: "Disabled motion test" });
  const scale = () => button.evaluate((element) => Number(getComputedStyle(element).scale));
  await expect(button).toHaveCSS("transition-property", "opacity");
  await button.hover();
  await page.mouse.down();
  await expect.poll(scale).toBeCloseTo(.8 * .97, 3);
  await page.mouse.move(350, 10);
  await page.mouse.up();
  await expect.poll(scale).toBeCloseTo(.8, 3);
  await button.focus();
  await page.keyboard.down("Space");
  await expect.poll(scale).toBeCloseTo(.8 * .97, 3);
  await page.keyboard.up("Space");
  await expect.poll(scale).toBeCloseTo(.8, 3);
  const roleButton = page.getByRole("button", { name: "Role motion test" });
  await roleButton.focus();
  await page.keyboard.down("Enter");
  await expect.poll(() => roleButton.evaluate((element) => Number(getComputedStyle(element).scale))).toBeCloseTo(.97, 3);
  await page.keyboard.up("Enter");
  await expect.poll(() => roleButton.evaluate((element) => getComputedStyle(element).scale)).toMatch(/^(1|none)$/);
  const disabledBounds = (await disabled.boundingBox())!;
  await page.mouse.move(disabledBounds.x + 5, disabledBounds.y + 5);
  await page.mouse.down();
  expect(await disabled.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.mouse.up();
  await button.hover();
  await page.mouse.down();
  await expect.poll(scale).toBeLessThan(.8);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(scale).toBeCloseTo(.8, 3);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
  await page.mouse.down();
  expect(await button.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.mouse.up();
});

test("mobile album search covers the entire feed from overview and date carousel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
  })), owner);
  const first = { id: "forest", name: "Forest Walk", albumDate: "2026-11-29", createdAt: "2026-11-29T12:00:00Z", owner, isPublic: true, previewMediaId: null };
  const second = { ...first, id: "summer", name: "Summer Trip", albumDate: "2026-11-07" };
  const sameDate = { ...second, id: "same-date", name: "Another album" };
  const october = { ...first, id: "october", name: "October Trip", albumDate: "2026-10-31" };
  const previousYear = { ...first, id: "previous-year", name: "Previous Trip", albumDate: "2025-11-07" };
  const legacy = { ...first, id: "legacy", name: "Legacy Trip", albumDate: null, createdAt: "2026-11-15T12:00:00Z" };
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") {
      return route.fulfill({ json: url.searchParams.has("cursor")
        ? { items: [sameDate, second, previousYear, legacy], hasMore: false }
        : { items: [first, october], nextCursor: "next", hasMore: true } });
    }
    if (url.pathname === "/api/library/album/october") return route.fulfill({ json: october });
    if (url.pathname === "/api/library/album/october/media") return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  const overviewSearch = page.getByRole("searchbox", { name: "Search albums" });
  const menuBar = page.locator(".mobile-menu-bar");
  await expect(overviewSearch).toBeVisible();
  const searchField = page.locator(".mobile-header-search .mobile-search__field");
  const searchIsAligned = () => searchField.evaluate((field) => {
    const bounds = field.getBoundingClientRect();
    const header = field.closest(".mobile-shell-header")!;
    const identity = header.querySelector(".mobile-shell-header__leading")!.getBoundingClientRect();
    const trigger = header.querySelector("#mobile-header-search-action button")!.getBoundingClientRect();
    return Math.abs(bounds.left - identity.left) < 1 && Math.abs(bounds.right - trigger.right) < 1;
  });
  await expect.poll(searchIsAligned).toBe(true);
  const overviewSearchBounds = await searchField.boundingBox();
  await expect(menuBar).toBeVisible();
  await overviewSearch.fill("trip");
  await expect(menuBar).toBeHidden();
  const overviewResults = page.locator(".mobile-album-overview__results");
  await expect(overviewResults.getByRole("button", { name: "Summer Trip Alex" })).toBeVisible();
  await expect(overviewResults.getByRole("button", { name: "October Trip Alex" })).toBeVisible();
  await expect(overviewResults.getByRole("button", { name: "Previous Trip Alex" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(menuBar).toBeVisible();
  const albumDay = page.getByRole("button", { name: /Sunday, November 29, 2026/ });
  await expect(albumDay).toHaveAttribute("data-has-albums", "true");
  await expect(albumDay).toHaveCSS("min-height", "48px");
  const dot = await albumDay.evaluate((element) => {
    const circle = getComputedStyle(element, "::before");
    const marker = getComputedStyle(element, "::after");
    return { radius: circle.borderRadius, dot: marker.backgroundColor, content: marker.content };
  });
  expect(dot.radius).toBe("50%");
  expect(["rgb(0, 0, 0)", "rgb(245, 245, 245)", "rgb(255, 255, 255)"]).toContain(dot.dot);
  expect(dot.content).toBe('""');
  await expect(page.getByRole("button", { name: /Saturday, November 28, 2026/ })).not.toHaveAttribute("data-has-albums");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    const color = await albumDay.evaluate((element) => getComputedStyle(element, "::after").backgroundColor);
    expect(color).toBe(colorScheme === "light" ? "rgb(0, 0, 0)" : "rgb(245, 245, 245)");
  }
  await page.getByRole("button", { name: /Sunday, November 29, 2026/ }).click();
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search albums" });
  await expect(search).toBeVisible();
  await expect(page.locator(".mobile-header-search label")).toHaveCount(0);
  await expect(searchField).toHaveCSS("height", "45px");
  await expect(page.getByRole("group", { name: "Album dates" })).toBeVisible();
  await expect.poll(() => searchField.boundingBox()).toEqual(overviewSearchBounds);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(searchIsAligned).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const searchBounds = (await search.boundingBox())!;
  const carouselBounds = (await page.locator(".album-date-view__viewport").boundingBox())!;
  expect(searchBounds.y + searchBounds.height).toBeLessThanOrEqual(carouselBounds.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await search.fill("tRiP");
  const results = page.locator(".mobile-album-overview__results");
  await expect(results.getByRole("button", { name: "Summer Trip Alex" })).toBeVisible();
  await expect(results.getByRole("button", { name: "Legacy Trip Alex" })).toBeVisible();
  await expect(results.getByRole("button", { name: "October Trip Alex" })).toBeVisible();
  await expect(results.getByRole("button", { name: "Previous Trip Alex" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeHidden();
  const ownerLine = results.getByRole("button", { name: "Summer Trip Alex" }).locator(".mobile-album-overview__result-owner");
  await expect(ownerLine).toHaveText("Alex\u00b707, Nov 2026");
  const dotSpacing = await ownerLine.locator(".mobile-album-overview__result-dot").evaluate((element) => {
    const style = getComputedStyle(element);
    return { start: style.marginInlineStart, end: style.marginInlineEnd };
  });
  expect(dotSpacing).toEqual({ start: "6px", end: "6px" });
  await expect(ownerLine.locator("time")).toHaveAttribute("datetime", "2026-11-07");
  await expect(results.getByRole("button", { name: "Legacy Trip Alex" }).locator("time"))
    .toHaveText("15, Nov 2026");
  await expect(results.getByRole("button", { name: "October Trip Alex" }).locator("time"))
    .toHaveText("31, Oct 2026");
  const titleBounds = (await results.getByRole("button", { name: "Summer Trip Alex" })
    .locator(".mobile-album-overview__result-name").boundingBox())!;
  expect((await ownerLine.boundingBox())!.y).toBeGreaterThanOrEqual(titleBounds.y + titleBounds.height);
  await results.getByRole("button", { name: "Summer Trip Alex" }).click();
  const searchTrigger = page.getByRole("button", { name: "Search albums", exact: true });
  await expect(searchTrigger).toBeVisible();
  await expect(page).toHaveURL(/\/album\?date=2026-11-29$/);
  await expect(page.locator(".mobile-album-date-heading")).toContainText("Summer Trip");
  await expect(page.getByRole("link", { name: "Open album Summer Trip" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeVisible();
  await searchTrigger.click();
  await expect(search).toHaveValue("");
  await search.fill("trip");
  await expect(page.getByRole("group", { name: "Album dates" })).toHaveCount(0);
  await search.fill("missing");
  await expect(page.getByRole("status")).toHaveText("No matching albums.");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("button", { name: "Saturday, November 7, 2026" })).toHaveAttribute("aria-pressed", "true");
  await search.fill("trip");
  await search.blur();
  await expect(searchTrigger).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "November 7, 2026", exact: true }).click();
  const picker = page.locator("dialog.album-date-sheet");
  const calendar = picker.getByRole("grid");
  const bounds = (await calendar.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let offset = 20; offset <= 100; offset += 20) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + offset, y }] });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(calendar).toHaveAttribute("aria-label", "October 2026");
  await touch.detach();
  await picker.getByRole("button", { name: /October 31st, 2026/ }).click();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "October 31, 2026", exact: true })).toBeVisible();
  await searchTrigger.click();
  await search.fill("trip");
  await expect(results.getByRole("button", { name: "October Trip Alex" })).toBeVisible();
  await expect(results.getByRole("button", { name: "Summer Trip Alex" })).toBeVisible();
  await results.getByRole("button", { name: "October Trip Alex" }).click();
  await expect(searchTrigger).toBeVisible();
  await expect(page.locator(".mobile-album-date-heading")).toContainText("October Trip");
  await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open album October Trip" }).click();
  await expect(page).toHaveURL(/\/album\/october$/);
  const highlight = page.locator(".mobile-album-detail__tab-highlight");
  await expect(highlight).toBeVisible();
  const gallery = page.getByRole("tab", { name: "Gallery" });
  const location = page.getByRole("tab", { name: "Location" });
  await expect(gallery).toHaveAttribute("aria-selected", "true");
  await location.click();
  await expect(location).toHaveAttribute("aria-selected", "true");
  await expect.poll(async () => {
    const indicator = await highlight.boundingBox();
    const tab = await location.boundingBox();
    return indicator && tab ? Math.abs(indicator.x - tab.x) : Infinity;
  }).toBeLessThan(2);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
    const colors = await location.evaluate((element) => ({
      text: getComputedStyle(element).color,
      fill: getComputedStyle(document.querySelector(".mobile-album-detail__tab-highlight")!).backgroundColor,
      track: getComputedStyle(document.querySelector(".mobile-album-detail__tab-list")!).backgroundColor,
      border: getComputedStyle(document.querySelector(".mobile-album-detail__tab-list")!).borderTopWidth,
      radius: getComputedStyle(document.querySelector(".mobile-album-detail__tab-list")!).borderRadius,
      inset: getComputedStyle(document.querySelector(".mobile-album-detail__tab-list")!).padding,
    }));
    expect(colors.text).toBe("rgb(0, 0, 0)");
    expect(colors.fill).toBe(colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(245, 245, 245)");
    expect(colors.fill).not.toBe(colors.track);
    expect(colors.border).toBe("1px");
    expect(colors.radius).toBe("999px");
    expect(colors.inset).toBe("3px");
  }
  const tabLayout = await location.evaluate((element) => {
    const track = element.closest(".mobile-album-detail__tab-list")!.getBoundingClientRect();
    const parent = element.closest(".mobile-album-detail__tabs")!.getBoundingClientRect();
    const indicator = document.querySelector(".mobile-album-detail__tab-highlight")!.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { width: track.width, height: track.height, parentWidth: parent.width,
      parentPadding: parseFloat(getComputedStyle(element.closest(".mobile-album-detail__tabs")!).paddingLeft),
      top: indicator.top - track.top, bottom: track.bottom - indicator.bottom,
      fontSize: style.fontSize, targetInset: getComputedStyle(element, "::before").top };
  });
  expect(tabLayout.width).toBeCloseTo(tabLayout.parentWidth - 2 * tabLayout.parentPadding);
  expect(tabLayout.height).toBe(40);
  expect(Math.abs(tabLayout.top - tabLayout.bottom)).toBeLessThan(1);
  expect(tabLayout.fontSize).toBe("14px");
  expect(tabLayout.targetInset).toBe("-8px");
  await gallery.focus();
  await page.keyboard.press("Enter");
  await expect(gallery).toHaveAttribute("aria-selected", "true");
  await page.goto("/album");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search albums" }).fill("summer");
  await page.getByRole("button", { name: "Summer Trip Alex" }).click();
  await expect(page).toHaveURL(/\/album\?date=2026-11-07$/);
  await expect(page.getByRole("button", { name: "Search albums", exact: true })).toBeVisible();
  await expect(page.locator(".mobile-album-date-heading")).toContainText("Summer Trip");
  await expect(page.getByRole("link", { name: "Open album Summer Trip" })).toBeInViewport();
});

test("mobile album search debounces typing and clears immediately", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  const items = ["Trip", "Forest"].map((name) => ({
    id: name, name, owner, albumDate: "2026-11-07", createdAt: "2026-11-07T12:00:00Z", previewMediaId: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items, hasMore: false } : [],
  }));
  await page.goto("/album");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search albums" });
  await expect(search).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  const results = page.locator(".mobile-album-overview__results");
  await search.fill("t");
  await expect(search).toHaveValue("t");
  await page.clock.runFor(200);
  await expect(results).toHaveCount(0);
  await search.fill("trip");
  await page.clock.runFor(299);
  await expect(results).toHaveCount(0);
  await expect(page.getByText("No matching albums.", { exact: true })).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(results.getByRole("button", { name: "Trip Alex" })).toBeVisible();
  await search.fill("forest");
  await expect(results).toHaveAttribute("aria-busy", "true");
  await page.clock.runFor(299);
  await expect(results.getByRole("button", { name: "Trip Alex" })).toBeVisible();
  await page.clock.runFor(1);
  await expect(results.getByRole("button", { name: "Forest Alex" })).toBeVisible();
  await expect(results.getByRole("button", { name: "Trip Alex" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(results).toHaveCount(0);
  await expect(page.locator(".mobile-album-overview")).toBeVisible();
});

test("mobile album search fades results in order and respects motion preferences", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  const items = Array.from({ length: 8 }, (_, index) => ({
    id: `trip-${index}`, name: `Trip ${index}`, owner, albumDate: "2026-11-07",
    createdAt: "2026-11-07T12:00:00Z", previewMediaId: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page"
      ? { items, hasMore: false } : [],
  }));
  await page.goto("/album");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search albums" });
  await search.fill("trip");
  const rows = page.locator(".mobile-album-overview__results > li");
  await expect(rows).toHaveCount(8);
  const sample = await rows.evaluateAll((elements) => {
    const animations = elements.map((element) => element.getAnimations()[0]);
    animations.forEach((animation) => { animation.pause(); animation.currentTime = 100; });
    const opacity = elements.map((element) => Number(getComputedStyle(element).opacity));
    animations.forEach((animation) => { animation.currentTime = 560; });
    return { opacity, finished: elements.map((element) => getComputedStyle(element).opacity) };
  });
  expect(sample.opacity[0]).toBeGreaterThan(sample.opacity[1]);
  expect(sample.opacity[1]).toBeGreaterThan(sample.opacity[2]);
  expect(sample.opacity[2]).toBe(0);
  expect(sample.finished.every((opacity) => opacity === "1")).toBe(true);
  await rows.last().evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.currentTime = 0;
  });
  await rows.last().getByRole("button").focus();
  await expect(rows.last()).toHaveCSS("opacity", "1");
  await search.fill("trip ");
  await search.fill("tri");
  await expect(rows).toHaveCount(8);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await rows.evaluateAll((elements) =>
    elements.every((element) => getComputedStyle(element).opacity === "1" && element.getAnimations().length === 0))).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => { document.documentElement.dataset.motion = "off"; });
  expect(await rows.evaluateAll((elements) =>
    elements.every((element) => getComputedStyle(element).opacity === "1" && element.getAnimations().length === 0))).toBe(true);
});

test("mobile album overview delays loading status until feed request persists", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  let releaseFeed!: () => void;
  let signalRequest!: () => void;
  const feedGate = new Promise<void>((resolve) => { releaseFeed = resolve; });
  const requestStarted = new Promise<void>((resolve) => { signalRequest = resolve; });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    if (new URL(route.request().url()).pathname === "/api/library/album/page") {
      signalRequest();
      await feedGate;
      return route.fulfill({ json: { items: [], hasMore: false } });
    }
    return route.fulfill({ json: [] });
  });

  try {
    await page.goto("/user");
    await expect(page.getByRole("button", { name: "Search users" })).toBeVisible();
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Album" }).click();
    await expect(page).toHaveURL(/\/album$/);
    await requestStarted;
    const status = page.locator(".mobile-album-overview__intro > [role='status']");
    await expect(status).toHaveCount(0);
    await page.clock.runFor(199);
    await expect(status).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(status).toHaveText("Loading albums...");
    releaseFeed();
    await page.clock.runFor(1);
    await expect(page.getByText("No albums yet", { exact: true })).toBeVisible();
    await expect(status).toHaveCount(0);
  } finally {
    releaseFeed();
  }
});

test("shared mobile user search clears inline without a joined-date filter", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: [] }));
  await page.goto("/user");
  await page.getByRole("button", { name: "Search users" }).click();
  const search = page.getByRole("searchbox", { name: "Search users" });
  await expect(search).toBeVisible();
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  const field = page.getByRole("search").locator(".mobile-search__field");
  const width = (await field.boundingBox())!.width;
  await search.fill("alex");
  expect((await field.boundingBox())!.width).toBe(width);
  await field.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  expect((await field.boundingBox())!.width).toBe(width);
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Joined date", includeHidden: true })).toHaveCount(0);
});

test("album search matches the Place placeholder and Users search field", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" }, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path === "/api/place/home-location" ? null
      : path.endsWith("/page") ? { items: [], hasMore: false, page: 1, total: 0, limit: 30 }
        : [];
    return route.fulfill({ json });
  });
  const placeholderStyle = async () => {
    const placeholder = page.locator(".mobile-search__placeholder");
    await expect(placeholder).toBeVisible();
    return placeholder.evaluate((element) => {
      const style = getComputedStyle(element);
      return { text: element.textContent, children: element.childElementCount, font: style.font, fontSize: style.fontSize,
        variation: style.fontVariationSettings, color: style.color };
    });
  };
  await page.goto("/location/saved");
  await page.getByRole("button", { name: "Search saved places" }).click();
  const placePlaceholder = await placeholderStyle();
  expect(placePlaceholder).toMatchObject({ text: "Search...", children: 0, fontSize: "14px" });
  await page.goto("/album?date=2026-11-29");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  expect(await placeholderStyle()).toEqual(placePlaceholder);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const fieldStyle = () => page.locator(".mobile-search__field").evaluate((field) => {
    const style = getComputedStyle(field);
    const icon = field.querySelector("svg")!.getBoundingClientRect();
    return { height: style.height, background: style.backgroundColor, border: style.borderColor,
      radius: style.borderRadius, shadow: style.boxShadow, iconWidth: icon.width, iconHeight: icon.height };
  });
  for (const theme of ["light", "dark"]) {
    await page.goto("/user");
    await page.evaluate((value) => { document.documentElement.dataset.mobileTheme = value; }, theme);
    await page.getByRole("button", { name: "Search users" }).click();
    const userFocused = await fieldStyle();
    expect(userFocused).toMatchObject({ height: "45px", iconWidth: 22.5, iconHeight: 22.5 });

    await page.goto("/album?date=2026-11-29");
    await page.evaluate((value) => { document.documentElement.dataset.mobileTheme = value; }, theme);
    await page.getByRole("button", { name: "Search albums", exact: true }).click();
    const album = page.getByRole("searchbox", { name: "Search albums" });
    await expect(album).toBeFocused();
    expect(await fieldStyle()).toEqual(userFocused);
    await album.blur();
    await expect(page.getByRole("button", { name: "Search albums" })).toBeVisible();
  }
});

test("mobile album holders skip known-empty dates and respect shared delay", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
  }, owner);
  const albums = ["2026-11-07", "2026-11-10"].map((date) => ({
    id: date, name: date, albumDate: date, createdAt: `${date}T12:00:00Z`, owner, isPublic: false, mediaCount: 0,
  }));
  const releaseCounts = new Map<string, () => void>();
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/date-count") {
      const date = url.searchParams.get("date") ?? "";
      if (date === "2026-11-08" || date === "2026-11-09")
        await new Promise<void>((resolve) => { releaseCounts.set(date, resolve); });
      return route.fulfill({ json: { count: date === "2026-11-07" ? 1 : date === "2026-11-10" ? 2 : 0 } });
    }
    return route.fulfill({ json: url.pathname === "/api/library/album/page" ? { items: albums, hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-07");
  await expect(page.getByRole("link", { name: "Open album 2026-11-07" })).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const holders = page.locator(".album-date-view__queue:not([inert]) [data-loading-holder]");

  await page.getByRole("button", { name: "Sunday, November 8, 2026" }).click();
  await expect.poll(() => releaseCounts.has("2026-11-08")).toBe(true);
  await page.clock.runFor(199);
  await expect(holders).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(holders).toHaveCount(0);
  await expect(page.locator(".album-date-view__viewport")).not.toHaveAttribute("data-frame-loading");

  await page.getByRole("button", { name: "Monday, November 9, 2026" }).click();
  await expect.poll(() => releaseCounts.has("2026-11-09")).toBe(true);
  await expect(holders).toHaveCount(0);
  const fastCount = page.waitForResponse((response) =>
    response.url().includes("/api/library/album/date-count") && response.url().includes("2026-11-09"));
  releaseCounts.get("2026-11-09")?.();
  await fastCount;
  await page.clock.runFor(1);
  await expect(page.locator(".album-date-view__viewport")).not.toHaveAttribute("aria-busy", "true");
  await page.clock.runFor(250);
  await expect(holders).toHaveCount(0);
  releaseCounts.get("2026-11-08")?.();

  const partialCount = page.waitForResponse((response) =>
    response.url().includes("/api/library/album/date-count") && response.url().includes("2026-11-10"));
  await page.getByRole("button", { name: "Tuesday, November 10, 2026" }).click();
  await partialCount;
  await page.clock.runFor(1);
  await expect(page.getByRole("link", { name: "Open album 2026-11-10" })).toBeVisible();
  await expect(page.locator(".album-date-view__viewport")).not.toHaveAttribute("aria-busy", "true");
  await page.clock.runFor(180);
  await expect(holders).toHaveCount(0);
  await page.clock.runFor(20);
  await expect(holders).toHaveCount(1);
});

test("mobile date list replaces count-based holders with sequential previews", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const albums = [
    { id: "first", name: "First", albumDate: "2026-11-07", createdAt: "2026-11-07T12:00:00Z", owner, isPublic: false, mediaCount: 0 },
    { id: "second", name: "Second", albumDate: "2026-11-07", createdAt: "2026-11-07T11:00:00Z", owner, isPublic: false, mediaCount: 0 },
    { id: "third", name: "Third", albumDate: "2026-11-07", createdAt: "2026-11-07T10:00:00Z", owner, isPublic: false, mediaCount: 0 },
    { id: "fourth", name: "Fourth", albumDate: "2026-11-08", createdAt: "2026-11-08T12:00:00Z", owner, isPublic: false, mediaCount: 0 },
    { id: "fifth", name: "Fifth", albumDate: "2026-11-08", createdAt: "2026-11-08T11:00:00Z", owner, isPublic: false, mediaCount: 0 },
  ];
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  let releasePage = () => {};
  let pageRequestStarted = false;
  const releaseCounts = new Map<string, () => void>();
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") {
      await new Promise<void>((resolve) => {
        pageRequestStarted = true;
        releasePage = resolve;
      });
      return route.fulfill({ json: { items: albums, hasMore: false } });
    }
    if (url.pathname === "/api/library/album/date-count") {
      const date = url.searchParams.get("date") ?? "";
      await new Promise<void>((resolve) => { releaseCounts.set(date, resolve); });
      return route.fulfill({ json: { count: date === "2026-11-07" ? 3 : 2 } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/album?date=2026-11-07");
  const holders = page.locator(".mobile-albums-page [data-loading-holder]");
  await expect(holders).toHaveCount(2);
  await expect.poll(() => releaseCounts.has("2026-11-07")).toBe(true);
  releaseCounts.get("2026-11-07")?.();
  await expect(holders).toHaveCount(3);
  const fills = await holders.first().evaluate((holder) => {
    const parts = holder.querySelectorAll(
      ".album-date-card__preview, .album-date-card__placeholder-name, .album-date-card__placeholder-owner",
    );
    return Array.from(parts, (part) => {
      const animation = part.getAnimations()[0];
      if (!animation) return null;
      animation.pause();
      const duration = animation.effect?.getComputedTiming().duration;
      if (typeof duration !== "number") return null;
      return [0.25, 0.75].map((progress) => {
        animation.currentTime = duration * progress;
        const { backgroundSize, backgroundPositionX } = getComputedStyle(part);
        return { width: backgroundSize, left: backgroundPositionX };
      });
    });
  });
  expect(fills).toEqual(Array.from({ length: 3 }, () => [{ width: "25% 100%", left: "0%" }, { width: "75% 100%", left: "0%" }]));
  const cover = holders.first().locator(".album-date-card__preview");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(cover).toBeVisible();
  await expect(holders.first().locator(".album-date-card__placeholder-name")).toBeVisible();
  await expect(cover).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => pageRequestStarted).toBe(true);
  await page.evaluate(() => {
    const sample = () => {
      const cards = document.querySelectorAll<HTMLElement>(".album-date-view__queue:not([inert]) [data-album-enter-item]");
      if (cards.length === 2 || cards.length === 3) {
        const opacity = Array.from(cards, (card) => Number(getComputedStyle(card).opacity));
        if (opacity[0] > 0.8 && opacity.slice(1).every((value) => value < 0.05))
          document.documentElement.dataset[`albumEntrance${cards.length}`] = "sequential";
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  releasePage();

  const cards = page.locator(".mobile-albums-page [data-album-enter-item]");
  await expect(cards).toHaveCount(3);
  await expect(holders).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-album-entrance3", "sequential", { timeout: 3000 });

  await page.getByRole("button", { name: "Sunday, November 8, 2026" }).click();
  await expect(page.locator(".album-date-view__queue:not([inert]) [data-album-enter-item]")).toHaveCount(2);
  await expect(page.locator(".album-date-view__queue:not([inert]) [data-loading-holder]")).toHaveCount(0);
  await expect.poll(() => releaseCounts.has("2026-11-08")).toBe(true);
  releaseCounts.get("2026-11-08")?.();
  await expect(cards).toHaveCount(2);
  await expect(holders).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-album-entrance2", "sequential", { timeout: 3000 });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Saturday, November 7, 2026" }).click();
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) await expect(card).toHaveCSS("opacity", "1");
});

test("mobile date changes do not flash saved contributor avatars", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", avatarSeed: "alex" };
  const contributor = { id: "friend", username: "Sam", avatarSeed: "sam" };
  const album = { id: "first", name: "First", albumDate: "2026-11-07", createdAt: "2026-11-07T12:00:00Z",
    owner, contributors: [contributor], isPublic: false, mediaCount: 0 };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  let releaseAvatars!: () => void;
  const avatarsReady = new Promise<void>((resolve) => { releaseAvatars = resolve; });
  await page.route("https://api.dicebear.com/**", async (route) => {
    await avatarsReady;
    await route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>' });
  });
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/date-count")
      return route.fulfill({ json: { count: url.searchParams.get("date") === "2026-11-07" ? 1 : 0 } });
    return route.fulfill({ json: url.pathname === "/api/library/album/page" ? { items: [album], hasMore: false } : [] });
  });
  await page.goto("/album?date=2026-11-08");
  await page.getByRole("button", { name: "Saturday, November 7, 2026" }).click();
  const card = page.locator(".album-date-view__queue:not([inert]) [data-album-index='0']");
  const avatars = card.getByRole("group", { name: "Contributors" }).locator(".user-avatar__image");
  const ownerAvatar = page.locator(".mobile-album-date-heading__owner-avatar .user-avatar__image");
  await expect(avatars).toHaveCount(2);
  await expect(card).toHaveCSS("opacity", "1");
  for (const avatar of [...await avatars.all(), ownerAvatar]) {
    await expect(avatar).toHaveAttribute("data-image-state", "loading");
    await expect(avatar).toHaveCSS("animation-name", "loading-holder-fill");
  }
  releaseAvatars();
  for (const avatar of [...await avatars.all(), ownerAvatar]) {
    await expect(avatar).toHaveAttribute("data-image-state", "loaded");
    await expect(avatar).toHaveCSS("animation-name", "none");
    await expect(avatar).toHaveCSS("opacity", "1");
  }
  await page.getByRole("button", { name: "Sunday, November 8, 2026" }).click();
  await page.getByRole("button", { name: "Saturday, November 7, 2026" }).click();
  for (const avatar of await avatars.all()) {
    await expect(avatar).toHaveAttribute("data-image-state", "loaded");
    await expect(avatar).toHaveCSS("animation-name", "none");
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Sunday, November 8, 2026" }).click();
  await page.getByRole("button", { name: "Saturday, November 7, 2026" }).click();
  await expect(card).toHaveCSS("opacity", "1");
  for (const avatar of await avatars.all()) await expect(avatar).toHaveCSS("animation-name", "none");
});

test("mobile overview preview selects its date and album", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00"));
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
  const album = {
    id: "atreus-2", name: "Atreus 2", albumDate: "2026-11-22",
    createdAt: "2026-11-07T04:00:00Z", owner, isPublic: false, mediaCount: 0, previewMediaId: "cover",
  };
  let releaseCover!: () => void;
  const coverResponse = new Promise<void>((resolve) => { releaseCover = resolve; });
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
    }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
    if (url.pathname === "/api/library/album/date-count") return route.fulfill({ json: { count: 1 } });
    if (url.pathname === "/api/library/album/media/cover/file") {
      await coverResponse;
      return route.fulfill({ status: 200, contentType: "image/png",
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64") });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/album");
  const preview = page.getByRole("button", { name: /Atreus 2/ });
  await expect(preview).toBeVisible();
  const cover = preview.locator("img");
  try {
    await expect(cover).toHaveAttribute("data-image-state", "loading");
    await expect(cover).toHaveCSS("animation-name", "none");
    releaseCover();
    await expect(cover).toHaveAttribute("data-image-state", "loaded");
    await expect(cover).toHaveCSS("animation-name", "none");
  } finally {
    releaseCover();
  }
  const bounds = (await preview.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();

  await expect(page).toHaveURL(/\/album\?date=2026-11-22$/);
  await expect(page.locator(".mobile-album-date-heading")).toContainText("Atreus 2");
  await expect(page.getByRole("button", { name: "Sunday, November 22, 2026" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: "Open album Atreus 2" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Gallery" })).toHaveCount(0);
});
