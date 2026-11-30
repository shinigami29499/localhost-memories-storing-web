import { expect, test, type Locator } from "@playwright/test";

async function expectSearchGeometry(search: Locator) {
  await expect.poll(() => search.evaluate((form) => {
    const field = form.querySelector(".mobile-search__field")!.getBoundingClientRect();
    const header = form.closest(".mobile-shell-header")!;
    const leading = header.querySelector(".mobile-shell-header__leading")!.getBoundingClientRect();
    const trigger = header.querySelector("#mobile-header-search-action button")!.getBoundingClientRect();
    return Math.max(Math.abs(field.left - leading.left), Math.abs(field.right - trigger.right));
  })).toBeLessThan(1);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user: { id: "u1", username: "viewer", role: "admin", status: "active", createdAt: "2026-01-01" },
      accessToken: "test", refreshToken: "test",
    }, version: 0 }));
    localStorage.setItem("shinigacim.animations-enabled", "true");
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path === "/api/place/home-location" ? null
      : path.includes("/batch") ? []
        : path.endsWith("/page") || path === "/api/place/travel/map" || path.startsWith("/api/library/album/media")
          ? { page: 1, offset: 0, total: 0, limit: 30, items: [], hasMore: false }
          : [];
    return route.fulfill({ json });
  });
  await page.route("**/hubs/**", (route) => route.abort());
  await page.route(/https:\/\/api\.tomtom\.com\/maps\/orbis\/assets\/styles\//, (route) => route.fulfill({
    json: route.request().url().includes("/assets/styles/") ? { version: 8, sources: {}, layers: [] } : {},
  }));
});

test("Places and Users share the compact header search", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  const place = { id: "p1", name: "Coffee shop", address: "", rating: 4, markerIcon: "P",
    markerColor: "#168bd0", owner: { id: "u1", username: "viewer" }, mediaIds: [] };
  await page.route("**/api/place/saved/page?*", (route) => {
    const search = new URL(route.request().url()).searchParams.get("search");
    const items = !search || place.name.toLowerCase().includes(search.toLowerCase()) ? [place] : [];
    return route.fulfill({ json: { items, page: 1, limit: 30, total: items.length } });
  });
  await page.route("**/api/user", (route) => route.fulfill({ json: [
    { id: "u2", username: "Alice", role: "user", status: "active", createdAt: "2026-01-01" },
    { id: "u3", username: "Bob", role: "user", status: "active", createdAt: "2026-01-01" },
  ] }));

  await page.goto("/location");
  const search = page.getByRole("search");
  const input = page.getByRole("searchbox", { name: "Search saved places" });
  const placeTrigger = page.getByRole("button", { name: "Search saved places" });
  const userTrigger = page.getByRole("button", { name: "Search users" });
  await expect(input).toBeHidden();
  await placeTrigger.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("font-size", "14px");
  await expect(search.locator(".mobile-search__placeholder")).toHaveCSS("font-size", "14px");
  await expect(input).toHaveAttribute("placeholder", "Search...");
  await expect(search.locator(".mobile-search__placeholder")).toHaveText("Search...");
  await expect(page.getByRole("heading", { name: "Saved places" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open map" })).toHaveCount(0);
  await expect(page.getByText("Coffee shop")).toBeVisible();
  await expect(page.getByText("Showing 1 places")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "4+ stars" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  const filterButton = page.getByRole("button", { name: "Filter saved places" });
  await expect(filterButton).toHaveCount(0);
  await expectSearchGeometry(search);

  const searchRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("search") === "pizza");
  await input.fill("pizza");
  await expect(page.getByRole("button", { name: "Clear search" })).toBeVisible();
  await searchRequest;
  await expect(page.getByText("Coffee shop")).toHaveCount(0);
  await expect(page.getByText("No saved places match your search.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Filter saved places" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.getByText("Coffee shop")).toBeVisible();

  await page.getByRole("link", { name: "User", exact: true }).click();
  await userTrigger.click();
  await expect(search.locator(".mobile-users__action-slot")).toHaveCount(0);
  await expect(search.locator(".mobile-search__placeholder")).toHaveText("Search...");

  const usersInput = page.getByRole("searchbox", { name: "Search users" });
  const rows = page.locator(".mobile-users__item");
  await expect(rows).toHaveCount(2);
  const firstRow = (await rows.first().boundingBox())!;
  const searchBox = (await search.boundingBox())!;
  expect(firstRow.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height);
  expect(await page.locator(".mobile-users").evaluate((element) => getComputedStyle(element, "::before").content)).toBe("none");
  await expect(rows.first().getByRole("button", { name: "Alice", exact: true }).last()).toBeVisible();
  await usersInput.fill("Ali");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: /^Notifications/ }).focus();
  await expect(userTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(rows).toHaveCount(2);
  await userTrigger.click();
  await expect(usersInput).toHaveValue("");
  await usersInput.fill("Ali");
  await expect(rows).toHaveCount(1);
  await usersInput.fill("Al");
  await expect(rows).toHaveCount(2);
  await usersInput.fill("Ali");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(rows).toHaveCount(2);
  await expect(usersInput).toBeFocused();
  await page.getByRole("link", { name: "Place", exact: true }).click();
  await placeTrigger.click();
  await expect(input).toBeVisible();
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  await expect(search.locator(".mobile-search__placeholder")).toHaveText("Search...");
  await expect(filterButton).toHaveCount(0);
  await expectSearchGeometry(search);

  await page.goto("/location/map");
  await expect(placeTrigger).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Places map" }).locator(".maplibregl-canvas")).toBeVisible();
});

test("shared search updates immediately with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/location");
  const search = page.getByRole("search");
  await page.getByRole("link", { name: "User", exact: true }).click();
  await page.getByRole("button", { name: "Search users" }).click();
  await expect(page.getByRole("searchbox", { name: "Search users" })).toBeVisible();
  await expect(search.locator('[data-slot="swapping-text"]')).toHaveCount(0);
  await expect(search.locator(".mobile-users__action-slot")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search users" }).fill("Alice");
  await expect(page.getByRole("button", { name: "Clear search" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("button", { name: "Clear search" })).toHaveCount(0);
  await page.getByRole("link", { name: "Place", exact: true }).click();
  await page.getByRole("button", { name: "Search saved places" }).click();
  await expect(page.getByRole("searchbox", { name: "Search saved places" })).toBeVisible();
  await expect(search.locator('[data-slot="swapping-text"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  await expectSearchGeometry(search);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [320, 390, 640, 767]) {
  test(`mobile Places keeps just the map and tabs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const unwantedRequests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path === "/api/place/home-location" || path.startsWith("/api/place/travel/map")) unwantedRequests.push(path);
    });
    await page.goto("/location");

    const views = page.getByRole("navigation", { name: "Place view" });
    const map = page.getByRole("region", { name: "Places map" });
    const menuAdd = page.locator(".mobile-menu-bar__add");
    await expect(views.getByRole("button")).toHaveText(["Map", "Saved", "History"]);
    await expect(map.locator(".maplibregl-canvas")).toBeVisible();
    await expect(menuAdd).toHaveAccessibleName("Add place");
    await expect(menuAdd).toBeEnabled();
    await expect(map.getByRole("button")).toHaveCount(0);
    await expect(map.getByRole("searchbox")).toHaveCount(0);
    await expect(page.locator(".map-action__toolbar, .place__action-bar")).toHaveCount(0);

    await views.getByRole("button", { name: "Saved" }).click();
    await expect(page).toHaveURL(/\/location\/saved$/);
    await expect(page.getByText("No saved places yet")).toBeVisible();
    await expect(menuAdd).toBeDisabled();
    await expect(page.getByRole("searchbox", { name: "Search saved places" })).toBeVisible();

    await views.getByRole("button", { name: "History" }).click();
    await expect(page).toHaveURL(/\/location\/history$/);
    await expect(page.getByText("No visits yet")).toBeVisible();
    await expect(menuAdd).toBeDisabled();
    await expect(page.getByRole("searchbox")).toHaveCount(0);

    await views.getByRole("button", { name: "Map", exact: true }).click();
    await expect(menuAdd).toHaveAccessibleName("Add place");
    await expect(menuAdd).toBeEnabled();
    await expect(page.locator("[data-location-view-exit], .map-action__toolbar, .place__action-bar")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(unwantedRequests).toEqual([]);
  });
}

test("menu Add opens the editor at the current location", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.0278, longitude: 105.8342 });
  await page.goto("/location");
  await page.getByRole("button", { name: "Add place", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "New place" });
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole("button", { name: "Add place", exact: true })).toBeEnabled();
});

test("menu Add falls back to picking a point when GPS is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, error) => {
      error?.({ code: 1, message: "Permission denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    };
  });
  await page.goto("/location");
  const map = page.getByRole("region", { name: "Places map" });
  await map.locator(".maplibregl-canvas").click();
  await expect(page.getByRole("group", { name: "Map selection" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add place", exact: true }).click();
  await expect(map.getByText("Click the map or a place label to drop the marker for this place.")).toBeVisible();
  await map.locator(".maplibregl-canvas").click();
  await page.getByRole("group", { name: "Map selection" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("dialog", { name: "New place" })).toBeVisible();
});

test("mobile place marker opens its removal confirmation on a long press", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const place = { id: "p1", name: "Test place", address: "", note: "", rating: 0, latitude: 21.0278, longitude: 105.8342,
    markerIcon: "P", markerColor: "#168bd0", owner: { id: "u1", username: "viewer" }, mediaIds: [] };
  await page.route("**/api/place/map/page?**", (route) => route.fulfill({ json: { items: [place], page: 1, limit: 100, total: 1 } }));
  await page.route("**/api/place/p1", (route) => route.fulfill({ json: place }));
  await page.goto("/location");
  const pin = page.getByRole("button", { name: "Test place", exact: true }).first();
  await expect(pin).toBeVisible();
  const box = (await pin.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  const dialog = page.getByRole("alertdialog", { name: "Delete this place?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});
