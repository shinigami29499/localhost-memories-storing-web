import { expect, test } from "@playwright/test";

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

test("shared search stays mounted between Places and Users", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  const place = { id: "p1", name: "Coffee shop", address: "", rating: 4, markerIcon: "P",
    markerColor: "#168bd0", owner: { id: "u1", username: "viewer" }, mediaIds: [] };
  await page.route("**/api/place/saved/page?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const search = params.get("search");
    const minimumRating = Number(params.get("minimumRating") ?? 0);
    const items = (!search || place.name.toLowerCase().includes(search.toLowerCase())) && place.rating >= minimumRating ? [place] : [];
    return route.fulfill({ json: { items, page: 1, limit: 30, total: items.length } });
  });
  await page.route("**/api/user", (route) => route.fulfill({ json: [
    { id: "u2", username: "Alice", role: "user", status: "active", createdAt: "2026-01-01" },
    { id: "u3", username: "Bob", role: "user", status: "active", createdAt: "2026-01-01" },
  ] }));

  await page.goto("/location");
  const search = page.getByRole("search");
  const input = page.getByRole("searchbox", { name: "Search saved places" });
  await expect(input).toBeVisible();
  await search.evaluate((element) => { element.dataset.testShared = "same"; });
  await expect(page.getByRole("heading", { name: "Saved places" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open map" })).toHaveCount(0);
  await expect(page.getByText("Coffee shop")).toBeVisible();
  await expect(page.getByText("Showing 1 places")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "4+ stars" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  const filterButton = page.getByRole("button", { name: "Filter saved places" });
  await expect(filterButton).toBeVisible();
  await expect(filterButton.locator("svg line")).toHaveCount(9);
  await expect(search.locator(".mobile-users__action-slot")).toHaveCSS("width", "48px");
  const filterBox = await filterButton.boundingBox();
  await filterButton.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("combobox", { name: "Minimum rating" }).click();
  await page.getByRole("option", { name: "5 stars or higher" }).click();
  const ratingRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("minimumRating") === "5");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await ratingRequest;
  await expect(page.getByText("No saved places match your filters.")).toBeVisible();
  await filterButton.click();
  await page.getByRole("button", { name: "Clear rating filter" }).click();
  await expect(page.getByText("Coffee shop")).toBeVisible();

  const searchRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get("search") === "pizza");
  await input.fill("pizza");
  await expect(page.getByRole("button", { name: "Clear search" })).toBeVisible();
  await expect(filterButton).toBeVisible();
  expect((await filterButton.boundingBox())!.x).toBeCloseTo(filterBox!.x, 0);
  await filterButton.click();
  await expect(page.getByRole("dialog", { name: "Filter saved places" })).toBeVisible();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await searchRequest;
  await expect(page.getByText("Coffee shop")).toHaveCount(0);
  await expect(page.getByText("No saved places match your search.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.getByText("Coffee shop")).toBeVisible();

  const captureTransition = async (target: "user" | "place") => {
    await page.evaluate((item) => {
      const link = document.querySelector<HTMLElement>(`[data-menu-item="${item}"]`)!;
      link.addEventListener("click", () => {
        const search = document.querySelector<HTMLElement>(".mobile-search")!;
        const samples: number[] = [];
        let iconSwap = false;
        let swapping = false;
        const start = performance.now();
        const sample = () => {
          const button = search.querySelector<HTMLElement>(".mobile-users__search-action");
          if (button) samples.push(button.getBoundingClientRect().x);
          iconSwap ||= search.querySelectorAll(".mobile-search__action-icon").length > 1;
          swapping ||= !!search.querySelector('[data-slot="swapping-text-in"]');
          if (performance.now() - start < 1000) requestAnimationFrame(sample);
          else search.dataset.testMotion = JSON.stringify({ samples, swapping, iconSwap });
        };
        requestAnimationFrame(sample);
      }, { once: true });
    }, target);
  };
  await captureTransition("user");
  await page.getByRole("link", { name: "User", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search users" })).toBeVisible();
  await expect(search).toHaveAttribute("data-test-shared", "same");
  await expect(page.getByRole("button", { name: "Joined date" })).toBeVisible();
  const calendar = page.getByRole("button", { name: "Joined date" });
  expect((await calendar.boundingBox())!.x).toBeCloseTo(filterBox!.x, 0);
  await expect(calendar).toHaveCSS("width", "44px");
  await expect(calendar).toHaveCSS("height", "44px");
  await expect(search.locator(".mobile-users__action-slot")).toHaveCSS("width", "48px");
  await expect(search.locator(".mobile-users__action-slot")).toHaveCSS("height", "48px");
  await expect(calendar).toHaveCSS("border-radius", "50%");
  await expect(calendar.locator("svg")).toHaveCSS("width", "18px");
  await expect(calendar.locator("svg")).toHaveCSS("height", "18px");
  expect(await calendar.evaluate((element) => {
    const target = getComputedStyle(element, "::after");
    return { width: target.width, height: target.height };
  })).toEqual({ width: "48px", height: "48px" });
  await expect(search).toHaveAttribute("data-test-motion", /samples/);
  const entering = JSON.parse((await search.getAttribute("data-test-motion"))!) as { samples: number[]; swapping: boolean; iconSwap: boolean };
  expect(entering.swapping).toBe(true);
  expect(entering.iconSwap).toBe(true);
  expect(Math.max(...entering.samples) - Math.min(...entering.samples)).toBeLessThan(1);
  await search.evaluate((element) => { delete element.dataset.testMotion; });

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
  await usersInput.fill("Al");
  await expect(rows).toHaveCount(2);
  await usersInput.fill("Ali");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Joined date" }).click();
  await expect(page.getByRole("dialog", { name: "Joined date" })).toBeVisible();
  await page.getByRole("dialog", { name: "Joined date" }).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Joined date" })).toBeFocused();
  await captureTransition("place");
  await page.getByRole("link", { name: "Place", exact: true }).click();
  await expect(input).toBeVisible();
  await expect(search).toHaveAttribute("data-test-shared", "same");
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
  await expect(search).toHaveAttribute("data-test-motion", /samples/);
  const exiting = JSON.parse((await search.getAttribute("data-test-motion"))!) as { samples: number[]; swapping: boolean; iconSwap: boolean };
  expect(exiting.swapping).toBe(true);
  expect(exiting.iconSwap).toBe(true);
  expect(Math.max(...exiting.samples) - Math.min(...exiting.samples)).toBeLessThan(1);

  await page.goto("/location/map");
  await expect(page.getByRole("region", { name: "Places map" }).locator(".maplibregl-canvas")).toBeVisible();
});

test("shared search updates immediately with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/location");
  const search = page.getByRole("search");
  await search.evaluate((element) => { element.dataset.testShared = "same"; });
  await page.getByRole("link", { name: "User", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search users" })).toBeVisible();
  await expect(search).toHaveAttribute("data-test-shared", "same");
  await expect(search.locator('[data-slot="swapping-text"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Joined date" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search users" }).fill("Alice");
  await expect(page.getByRole("button", { name: "Clear search" })).toBeVisible();
  await expect(search.locator(".mobile-search__action-icon")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("button", { name: "Joined date" })).toBeVisible();
  await page.getByRole("link", { name: "Place", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search saved places" })).toBeVisible();
  await expect(search).toHaveAttribute("data-test-shared", "same");
  await expect(search.locator('[data-slot="swapping-text"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Joined date" })).toHaveCount(0);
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
