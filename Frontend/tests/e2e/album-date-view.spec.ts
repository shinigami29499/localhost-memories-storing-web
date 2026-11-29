import { expect, test, type Locator, type Page } from "@playwright/test";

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
  await expect(page.locator(".mobile-menu-bar")).toHaveCSS("transition-duration", "0.5s, 0.5s");
  const contentGap = () => page.locator(".mobile-albums-page").evaluate((content) => {
    const menu = document.querySelector(".mobile-menu-bar__add")!;
    return menu.getBoundingClientRect().top - content.getBoundingClientRect().bottom;
  });
  await expect.poll(contentGap).toBeCloseTo(12, 0);
  await expect(page.getByLabel("Year")).toHaveValue("2026");
  await expect(page.getByRole("button", { name: "December", exact: true })).toBeDisabled();
  await page.getByLabel("Year").selectOption("2025");
  await expect(page.getByRole("button", { name: /November 5, 2025, 0 albums/ })).toBeVisible();
  await page.getByRole("button", { name: "November", exact: true }).click();
  await expect(page).toHaveURL(/date=2025-11-30/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByLabel("Year").selectOption("2026");
  const november = page.getByRole("group", { name: "November", exact: true });
  await expect(november.getByRole("button", { name: /November 19, 2026, 1 album/ })).toHaveAttribute("data-level", "1");
  await expect(page.locator(".mobile-album-overview__cover")).toContainText("First");
  await page.clock.fastForward(5000);
  await expect(page.locator(".mobile-album-overview__cover")).toContainText("Latest");
  await page.getByRole("button", { name: "November", exact: true }).click();
  await expect(page).toHaveURL(/date=2026-11-19/);
  await expect.poll(contentGap).toBeCloseTo(12, 0);
  await expect(page.locator(".mobile-menu-bar")).toHaveAttribute("inert", "");
  await expect.poll(() => page.locator(".mobile-menu-bar").evaluate((element) => element.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await expect(page.locator(".mobile-menu-bar__add")).toHaveAttribute("data-album-ring", "true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("group", { name: "November", exact: true }).getByRole("button", { name: /November 5, 2026/ }).click();
  await expect(page).toHaveURL(/date=2026-11-05/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Add album" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Today");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect.poll(() => createdDate).toBe("2026-11-21");
});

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
  await expect(page.locator(".mobile-album-overview__cover")).toContainText("First");
  await page.clock.fastForward(10000);
  await expect(page.locator(".mobile-album-overview__cover")).toContainText("First");
  await page.getByRole("button", { name: "Next album" }).click();
  await expect(page.locator(".mobile-album-overview__cover")).toContainText("Second");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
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

test("album calendar keeps square days and clear selection outlines", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-21T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Alex", role: "user", status: "active" },
      accessToken: "test", refreshToken: "test" }, version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/library/album/page" ? { items: [], hasMore: false } : [],
  }));
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/album?date=2026-11-21");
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
  }
});

test("mobile date push keeps frames adjacent and swipes from the cover", async ({ page, browserName }) => {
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
  await expect(bar.getByRole("button", { name: "Friday, November 20, 2026" })).toHaveAttribute("aria-pressed", "true");
  await checkPush(500);
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await checkPush(200);
  const cover = (await image.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = cover.x + cover.width / 2;
  const y = cover.y + cover.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let delta = 20; delta <= 100; delta += 20)
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + delta, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(bar.getByRole("button", { name: "Friday, November 20, 2026" })).toHaveAttribute("aria-pressed", "true");
  await checkPush(500);
  await touch.detach();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await bar.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
  await expect(mobile.locator("[data-date-push-exit]")).toHaveCount(0);
  await expect(mobile.locator(".album-date-card--featured img")).toBeVisible();
});

test("mobile album data can be swiped from an empty date", async ({ page, browserName }) => {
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
  await page.goto("/album");
  const mobile = page.locator(".mobile-albums-page");
  const bar = page.getByRole("group", { name: "Album dates" });
  await expect(mobile.getByRole("heading", { name: "One" })).toBeVisible();
  await bar.getByRole("button", { name: "Friday, November 20, 2026" }).click();
  const empty = mobile.locator(".empty-state");
  await expect(empty).toBeVisible();
  await expect(empty).toBeInViewport();
  const bounds = (await empty.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let delta = 20; delta <= 100; delta += 20)
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - delta, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(bar.getByRole("button", { name: "Saturday, November 21, 2026" })).toHaveAttribute("aria-pressed", "true");
  await expect(mobile.getByRole("heading", { name: "One" })).toBeVisible();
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
    await expect(page.locator("html")).toHaveAttribute("data-entering-album-text", "[true,true]");
    const detailTitle = page.getByRole("heading", { name: "Riverside", level: 1 });
    const coverText = page.locator(".mobile-album-detail__cover-text");
    await expect(coverText).not.toContainText("Alex");
    const byline = page.locator(".mobile-album-detail__byline");
    const cover = page.locator(".mobile-album-detail__cover");
    const coverShadowOpacity = () => coverText.evaluate((element) => getComputedStyle(element, "::before").opacity);
    const coverReachesTopCorners = () => cover.evaluate((element) => {
      const { left, right, top } = element.getBoundingClientRect();
      return [left + 1, right - 1].every((x) => document.elementsFromPoint(x, top + 1).includes(element));
    });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", colorScheme);
      await expect(detailTitle).toHaveCSS("color", colorScheme === "light" ? "rgb(34, 34, 34)" : "rgb(245, 245, 245)");
      await expect(byline).toHaveCSS("color", colorScheme === "light" ? "rgb(75, 75, 75)" : "rgb(205, 205, 205)");
      expect(await coverShadowOpacity()).toBe("0.2");
      await expect.poll(coverReachesTopCorners).toBe(true);
    }
    const sheet = page.locator(".mobile-album-detail__card");
    const coverBounds = (await cover.boundingBox())!;
    const sheetBounds = (await sheet.boundingBox())!;
    const bylineBounds = (await byline.boundingBox())!;
    const cornerRadius = await sheet.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
    expect(coverBounds.y + coverBounds.height - sheetBounds.y).toBeCloseTo(cornerRadius);
    expect(sheetBounds.y - bylineBounds.y - bylineBounds.height).toBeCloseTo(16);
    await expect(byline).toHaveText(/Public\s*\|\s*Hanoi, Vietnam/);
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
    await expect(page.locator("html")).toHaveAttribute("data-returning-album-text", "[true,true]");
    await expect(page.locator("html")).toHaveAttribute("data-album-return-finished", "true");
    await expect(featured.locator(".album-date-card__preview")).toHaveAttribute("data-cover-pending", "true");
    await expect(featured.locator(".album-date-card__name")).toHaveCSS("opacity", "1");
    await expect(featured.locator(".album-date-card__text")).not.toContainText("Alex");
    await expect(featured.locator(".album-date-card__byline")).toHaveText(/Public\s*\|\s*Hanoi, Vietnam/);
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

test("mobile album detail keeps a 2.5:1 preview above its metadata", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const createdAt = "2026-11-21T04:00:00Z";
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/cover/file")) return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="teal"/></svg>',
    });
    const id = path.split("/").at(-1);
    return route.fulfill({ json: {
      id, name: "A long album title that wraps onto two lines", owner, createdAt, isPublic: true, mediaCount: 0,
      previewMediaId: id === "empty" ? null : "cover",
    } });
  });
  for (const id of ["image", "empty"]) {
    await page.goto(`/album/${id}`);
    const cover = page.locator(".mobile-album-detail__cover");
    const handle = page.getByRole("button", { name: "Collapse album cover" });
    await expect(handle).toBeVisible();
    for (const width of [320, 390, 600]) {
      await page.setViewportSize({ width, height: 800 });
      const bounds = (await cover.locator(".mobile-album-detail__cover-preview").boundingBox())!;
      expect(bounds.width / bounds.height).toBeCloseTo(2.5, 2);
      const shellHeader = (await page.locator(".mobile-shell-header").boundingBox())!;
      const title = (await page.locator(".mobile-album-detail__title").boundingBox())!;
      const byline = (await page.locator(".mobile-album-detail__byline").boundingBox())!;
      const card = (await page.locator(".mobile-album-detail__card").boundingBox())!;
      expect(title.y).toBeGreaterThanOrEqual(shellHeader.y + shellHeader.height);
      expect(title.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
      expect(byline.y + byline.height).toBeLessThanOrEqual(card.y);
    }
    await page.setViewportSize({ width: 390, height: 800 });
    const expanded = (await cover.boundingBox())!.height;
    await handle.click();
    await expect(page.getByRole("button", { name: "Expand album cover" })).toBeVisible();
    expect((await cover.boundingBox())!.height).toBeLessThan(expanded);
    await page.getByRole("button", { name: "Expand album cover" }).click();
    expect((await cover.boundingBox())!.height).toBeCloseTo(expanded);
  }
});

test("mobile album detail shows a shadow only for loaded covers", async ({ page }) => {
  test.skip(!test.info().config.configFile?.endsWith("playwright.mobile.config.ts"), "Mobile app only");
  await page.setViewportSize({ width: 390, height: 670 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const createdAt = "2026-11-21T04:00:00Z";
  const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
  await page.addInitScript((user) => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user, accessToken: "test", refreshToken: "test" }, version: 0 }));
  }, owner);
  await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/missing/file")) return route.fulfill({ status: 404 });
    if (path.endsWith("/split/file") || path.endsWith("/inverse/file")) {
      const inverse = path.endsWith("/inverse/file");
      return route.fulfill({ contentType: "image/svg+xml", body: `
        <svg xmlns="http://www.w3.org/2000/svg" width="900" height="220">
          <defs><pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="white"/><rect width="4" height="8" fill="black"/>
          </pattern></defs>
          <rect width="900" height="220" fill="${inverse ? "black" : "white"}"/>
          <rect x="230" y="110" width="440" height="110" fill="${inverse ? "white" : "black"}"/>
          ${inverse ? '<rect x="740" y="0" width="160" height="220" fill="url(#stripes)"/>' : ""}
        </svg>`,
      });
    }
    const id = path.split("/").at(-1);
    return route.fulfill({
      json: { id, name: "Cover contrast", owner, createdAt, isPublic: true, mediaCount: 0,
        previewMediaId: id === "empty" ? null : id },
    });
  });
  const shellTitle = page.locator(".mobile-shell-header .mobile-page-title");
  const username = page.locator(".mobile-shell-header__username");
  const title = page.getByRole("heading", { name: "Cover contrast", level: 1 });
  const byline = page.locator(".mobile-album-detail__byline");
  const cover = page.locator(".mobile-album-detail__cover");
  const coverText = page.locator(".mobile-album-detail__cover-text");
  const overlayContent = () => coverText.evaluate((element) => ({
    shadow: getComputedStyle(element, "::before").content,
    blur: getComputedStyle(element, "::after").content,
  }));
  const gradient = () => page.locator(".mobile-album-detail__cover-text").evaluate((element) => {
    const { backgroundImage, opacity } = getComputedStyle(element, "::before");
    return { backgroundImage, opacity };
  });

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/album/split");
  await expect(cover.locator(".mobile-album-detail__cover-image")).toHaveAttribute("data-image-state", "loaded");
  await expect(shellTitle).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(username).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(title).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(byline).toHaveCSS("color", "rgba(255, 255, 255, 0.82)");
  expect(await gradient()).toMatchObject({ backgroundImage: expect.stringContaining("linear-gradient"), opacity: "1" });
  expect(await overlayContent()).toEqual({ shadow: '""', blur: '""' });
  await expect(cover.locator(".mobile-album-detail__cover-backdrop")).toHaveCSS("filter", "blur(12px)");
  const previewEnd = (await coverText.boundingBox())!.y - (await cover.boundingBox())!.y;
  const expandedScreenshot = await cover.screenshot();
  const shades = await page.evaluate(async ({ image, y }) => {
    const bitmap = new Image();
    bitmap.src = `data:image/png;base64,${image}`;
    await bitmap.decode();
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    return [60, 40, 20, 2].map((offset) => context.getImageData(5, Math.floor(y - offset), 1, 1).data[0]);
  }, { image: expandedScreenshot.toString("base64"), y: previewEnd });
  for (let index = 1; index < shades.length; index++) {
    expect(shades[index - 1] - shades[index]).toBeGreaterThan(10);
  }

  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/album/inverse");
  await expect(cover.locator(".mobile-album-detail__cover-image")).toHaveAttribute("data-image-state", "loaded");
  await expect(shellTitle).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(title).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(byline).toHaveCSS("color", "rgba(255, 255, 255, 0.82)");
  await expect(title).toHaveCSS("text-shadow", "none");
  expect(await overlayContent()).toEqual({ shadow: '""', blur: '""' });
  await page.getByRole("button", { name: "Collapse album cover" }).click();
  expect((await gradient()).backgroundImage).toContain("rgba(0, 0, 0, 0.65) 16px");
  const blur = await page.locator(".mobile-album-detail__cover-text").evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return { backdropFilter: style.backdropFilter, maskImage: style.maskImage };
  });
  expect(blur.backdropFilter).toBe("blur(6px)");
  expect(blur.maskImage).toContain("linear-gradient");
  expect(await page.locator(".mobile-album-detail__cover-text")
    .evaluate((element) => getComputedStyle(element, "::before").top)).toBe("-16px");
  for (const text of [title, byline]) {
    expect(await text.evaluate((element) => element.getBoundingClientRect().top
      - element.closest(".mobile-album-detail__cover-text")!.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
  }
  const coverBounds = (await cover.boundingBox())!;
  const titleBounds = (await title.boundingBox())!;
  const withBlur = await cover.screenshot();
  const noBlur = await page.addStyleTag({ content: ".album-cover-overlay--dark-bottom-shadow::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }" });
  const withoutBlur = await cover.screenshot();
  await noBlur.evaluate((element) => element.remove());
  const pixelDifference = await page.evaluate(async ({ first, second, x, y }) => {
    async function pixels(data: string) {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return context.getImageData(x, y, 20, 10).data;
    }
    const [a, b] = await Promise.all([pixels(first), pixels(second)]);
    return a.reduce((difference, value, index) => difference + Math.abs(value - b[index]), 0);
  }, { first: withBlur.toString("base64"), second: withoutBlur.toString("base64"),
    x: Math.floor(coverBounds.width - 25), y: Math.floor(titleBounds.y - coverBounds.y + 5) });
  expect(pixelDifference).toBeGreaterThan(0);
  await expect(title).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(byline).toHaveCSS("color", "rgba(255, 255, 255, 0.82)");

  for (const id of ["missing", "empty"]) {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/album/${id}`);
    if (id === "missing") {
      await expect(cover.locator(".mobile-album-detail__cover-image")).toBeHidden();
      await expect(cover.locator(".mobile-album-detail__cover-backdrop")).toBeHidden();
    }
    for (const collapsed of [false, true]) {
      if (collapsed) await page.getByRole("button", { name: "Collapse album cover" }).click();
      await expect(title).toHaveCSS("color", "rgb(34, 34, 34)");
      await expect(byline).toHaveCSS("color", "rgb(75, 75, 75)");
      expect(await overlayContent()).toEqual({ shadow: "none", blur: "none" });
      await page.emulateMedia({ colorScheme: "dark" });
      await expect(title).toHaveCSS("color", "rgb(245, 245, 245)");
      await expect(byline).toHaveCSS("color", "rgb(205, 205, 205)");
      expect(await overlayContent()).toEqual({ shadow: "none", blur: "none" });
      await page.emulateMedia({ colorScheme: "light" });
    }
  }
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
    await expect(metadataLine).toHaveText(mobileApp ? /Private\s*\|\s*Hanoi, Vietnam/ : "Private · Alex");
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
      const yearField = picker.getByRole("combobox", { name: "Year" });
      const monthField = picker.getByRole("combobox", { name: "Month" });
      const done = picker.getByRole("button", { name: "Done" });
      const singleAlbumDay = picker.getByRole("button", { name: /November 19th, 2026.*1 album/ });
      const occupiedDay = picker.getByRole("button", { name: /November 20th, 2026.*2 albums/ });
      const selectedDay = picker.getByRole("button", { name: /November 21st, 2026, selected/ });
      const outlineStyle = (day: Locator, property: string) => day.evaluate((element, name) =>
        getComputedStyle(element, "::after").getPropertyValue(name), property);
      const centeringError = (option: Locator) => option.evaluate((item) => {
        const popup = item.closest<HTMLElement>(".select-field__popup")!;
        const bounds = item.getBoundingClientRect();
        const viewportCenter = popup.getBoundingClientRect().top + popup.clientTop + popup.clientHeight / 2;
        const ideal = popup.scrollTop + bounds.top + bounds.height / 2 - viewportCenter;
        const clamped = Math.min(popup.scrollHeight - popup.clientHeight, Math.max(0, ideal));
        return Math.abs(popup.scrollTop - clamped);
      });
      const fields = picker.getByRole("combobox");
      await expect(fields.nth(0)).toHaveAccessibleName("Month");
      await expect(fields.nth(1)).toHaveAccessibleName("Year");
      await expect(picker.locator(".album-date-sheet__fields .select-field__label").first())
        .toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(picker.getByRole("grid")).toHaveCount(1);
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
      await expect(yearField).toHaveCSS("box-shadow", /inset.*inset/);
      await yearField.click();
      await expect(yearField).toHaveCSS("box-shadow", /-1px 4px.*4px 8px/);
      await expect(yearField).not.toHaveCSS("box-shadow", /inset/);
      await expect(yearField).toHaveCSS("background-color", "rgb(255, 255, 255)");
      const years = picker.getByRole("option").filter({ hasText: /^\d{4}/ });
      await expect(years).toHaveCount(7);
      await expect(years.first()).toContainText("2020");
      await expect(years.last()).toContainText("2026");
      await expect.poll(() => centeringError(years.last())).toBeLessThan(2);
      await expect(years.filter({ hasText: "2024" }).getByRole("img", { name: "Has albums" })).toBeVisible();
      await expect(years.filter({ hasText: "2025" }).getByRole("img")).toHaveCount(0);
      await years.filter({ hasText: "2024" }).click();
      await monthField.click();
      const months = picker.getByRole("option").filter({ hasNotText: /^\d{4}/ });
      await expect(months).toHaveCount(12);
      await expect(months.first()).toContainText("January");
      const june = months.filter({ hasText: /^June/ });
      await june.click();
      await monthField.click();
      await expect(june).toHaveAttribute("aria-selected", "true");
      await expect.poll(() => centeringError(june)).toBeLessThan(2);
      await months.filter({ hasText: "February" }).click();
      const busiestDay = picker.getByRole("button", { name: /February 14th, 2024, 5 albums/ });
      await expect(busiestDay.locator("..")).toHaveClass(/album-date-sheet__heat-3/);
      await expect(busiestDay).toHaveCSS("background-color", "rgb(241, 218, 191)");
      await expect(picker.getByRole("button", { name: /previous month/i })).toBeEnabled();
      await yearField.click();
      await years.filter({ hasText: "2026" }).click();
      await monthField.click();
      await expect(months).toHaveCount(12);
      await expect(months.last()).toContainText("December");
      await months.last().click();
      await expect(picker.getByRole("grid", { name: "December 2026" })).toBeVisible();
      await expect(picker.getByRole("button", { name: /December 1st, 2026/ })).toBeDisabled();
      await expect(picker.getByRole("button", { name: /next month/i })).toBeDisabled();
      await picker.getByRole("button", { name: /previous month/i }).click();
      await picker.getByRole("button", { name: /previous month/i }).click();
      await picker.getByRole("button", { name: "Saturday, October 31st, 2026, 1 album" }).click();
      await expect(picker.getByRole("gridcell", { selected: true })).toHaveCount(1);
      await expect(bar.locator(".album-date-view__month-trigger")).toHaveText("November 2026");
      await done.click();
      await expect(picker).toBeHidden();
      await expect(bar.getByRole("button", { name: "October 2026" })).toBeFocused();
      await expect(page.getByRole("link", { name: "Open album October album" })).toBeVisible();
      await bar.getByRole("button", { name: "October 2026" }).click();
      await picker.getByRole("button", { name: /next month/i }).click();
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
    await expect(secondarySlot.locator(".album-date-card__name")).toHaveCSS("font-size", mobileApp ? "13.5px" : "12px");
    await expect(secondarySlot.locator(mobileApp ? ".album-date-card__byline" : ".album-date-card__owner"))
      .toHaveCSS("font-size", mobileApp ? "9.75px" : "10.5px");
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
    await expect(metadataLine).toHaveText(mobileApp ? /Private\s*\|\s*Hanoi, Vietnam/ : "Private · Jamie");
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
  await expect(byline.locator(":scope > span")).toHaveText(["Public", "Hanoi, Vietnam"]);
  const titleBounds = (await nextAlbum.locator(".album-date-card__name").boundingBox())!;
  const visibilityBounds = (await byline.locator(":scope > span").first().boundingBox())!;
  const locationBounds = (await byline.locator(".album-date-card__location").boundingBox())!;
  expect(visibilityBounds.x).toBeCloseTo(titleBounds.x);
  expect(locationBounds.x).toBeCloseTo(titleBounds.x);
  expect(visibilityBounds.y).toBeGreaterThanOrEqual(titleBounds.y + titleBounds.height);
  expect(locationBounds.y).toBeGreaterThanOrEqual(visibilityBounds.y + visibilityBounds.height);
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
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/cover/file")) return route.fulfill({
      contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="magenta"/></svg>',
    });
    if (path === "/api/library/album/page") return route.fulfill({ json: {
      items: users.map(([owner, ...contributors], index) => ({
        id: `album-${index}`, name: `Album ${index}`, owner, contributors, createdAt, isPublic: true,
        previewMediaId: index === 5 ? "cover" : null, imageCount: index, videoCount: index,
      })),
      hasMore: false,
    } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/album");
  const card = page.locator(".album-date-card--featured");
  await expect(card.getByRole("heading", { name: "Album 0" })).toBeVisible();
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

  test("owner menu action still expands into caption action", async ({ page }) => {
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
      const startTransition = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        const transition = startTransition(update);
        void transition.ready.then(() => {
          const frames: { elapsed: number; width: number; scale: number; opacity: number }[] = [];
          const started = performance.now();
          const sample = () => {
            const width = Number.parseFloat(getComputedStyle(document.documentElement,
              "::view-transition-group(mobile-menu-action)").width);
            if (Number.isFinite(width)) {
              const old = getComputedStyle(document.documentElement, "::view-transition-old(mobile-menu-action)");
              frames.push({ elapsed: performance.now() - started, width,
                scale: new DOMMatrixReadOnly(old.transform).a, opacity: Number(old.opacity) });
              requestAnimationFrame(sample);
            } else document.documentElement.dataset.ownerActionFrames = JSON.stringify(frames);
          };
          sample();
        });
        return transition;
      };
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/library/album/page") return route.fulfill({ json: { items: [album], hasMore: false } });
      if (path === "/api/library/album/owned") return route.fulfill({ json: album });
      return route.fulfill({ json: [] });
    });
    await page.goto("/album");
    const open = page.getByRole("link", { name: "Open album Owned album" });
    await expect(open).toBeVisible();
    const add = page.locator(".mobile-menu-bar__add");
    const ring = add.locator(".mobile-menu-bar__album-ring");
    await expect(ring).toHaveCSS("opacity", "1");
    const plus = add.locator(".mobile-menu-bar__plus");
    await plus.evaluate((element) => element.setAttribute("data-test-persistent-plus", ""));
    await add.evaluate((element) => {
      const started = performance.now();
      const samples: string[] = [];
      const sample = () => {
        samples.push(getComputedStyle(element).backgroundColor);
        if (performance.now() - started < 600) requestAnimationFrame(sample);
        else element.setAttribute("data-test-fill-samples", JSON.stringify(samples));
      };
      sample();
    });
    const originalBounds = await add.boundingBox();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home", exact: true }).click();
    await expect(ring).toHaveCSS("opacity", "0");
    expect(await add.boundingBox()).toEqual(originalBounds);
    await expect(plus).toHaveAttribute("data-test-persistent-plus", "");
    await expect(add).toHaveAttribute("data-test-fill-samples", /.+/);
    const samples: string[] = JSON.parse((await add.getAttribute("data-test-fill-samples"))!);
    expect(samples.every((color) => color === samples[0] && !color.startsWith("rgba"))).toBe(true);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Album", exact: true }).click();
    await expect(ring).toHaveCSS("opacity", "1");
    expect(await add.boundingBox()).toEqual(originalBounds);
    await expect(plus).toHaveAttribute("data-test-persistent-plus", "");
    await page.getByRole("button", { name: "Friday, November 20, 2026" }).click();
    const fading = await ring.evaluate((element) => {
      const animation = element.getAnimations({ subtree: true }).find((item) =>
        item instanceof CSSTransition && item.transitionProperty === "opacity");
      if (!animation) return null;
      animation.pause();
      animation.currentTime = 100;
      const middle = Number(getComputedStyle(element).opacity);
      animation.finish();
      return middle;
    });
    expect(fading).not.toBeNull();
    expect(fading!).toBeGreaterThan(0);
    expect(fading!).toBeLessThan(1);
    expect(await add.boundingBox()).toEqual(originalBounds);
    await page.getByRole("button", { name: "Saturday, November 21, 2026" }).click();
    await expect(ring).toHaveCSS("opacity", "1");
    expect(await add.boundingBox()).toEqual(originalBounds);
    await expect(open).toBeVisible();
    const circle = (await add.boundingBox())!;
    await open.click();
    const action = page.getByRole("button", { name: "Edit caption" });
    await expect(action).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-owner-action-frames", /.+/);
    const frames: { elapsed: number; width: number; scale: number; opacity: number }[] =
      JSON.parse((await page.locator("html").getAttribute("data-owner-action-frames"))!);
    expect(frames[0].width).toBeCloseTo(circle.width, 0);
    expect(frames.every((frame) => frame.scale === 1)).toBe(true);
    expect(Math.max(...frames.map((frame) => frame.width))).toBeGreaterThan(circle.width + 100);
  });

  test("album footer slides for the full mobile motion duration", async ({ page }) => {
    const viewer = { id: "viewer", username: "Jamie", role: "user", status: "active" };
    const album = { id: "footer-motion", name: "Footer motion", owner: { id: "owner", username: "Alex" },
      caption: "Caption", isPublic: true, mediaCount: 0, previewMediaId: null };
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
    await expect(footer.getByRole("button", { name: "Add location" })).toBeDisabled();
    await expect(footer).toHaveCSS("transition-duration", "0.6s");
    await expect.poll(() => footer.evaluate((element) => getComputedStyle(element).transform))
      .toBe("matrix(1, 0, 0, 1, 0, 0)");
    const visibleY = (await footer.boundingBox())!.y;
    await page.getByRole("tab", { name: "About" }).tap();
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

  test.skip("About comment UI removed", async ({ page }) => {
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active" };
    const album = { id: "caption-sheet", name: "Caption sheet", owner, caption: "",
      isPublic: true, mediaCount: 0, previewMediaId: null };
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/library/album/caption-sheet/caption") {
        album.caption = route.request().postDataJSON().caption;
        return route.fulfill({ json: album });
      }
      if (url.pathname === "/api/library/album/caption-sheet") return route.fulfill({ json: album });
      if (url.pathname.endsWith("/comments")) return route.fulfill({ json: {
        items: [{ id: "comment", text: "A simple comment row.", author: { id: "other", username: "Jamie" },
          createdAt: "2026-11-21T04:00:00Z", updatedAt: null }], hasMore: false, ownComment: null,
      } });
      return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
    });
    await page.goto("/album/caption-sheet");
    const footer = page.locator(".mobile-album-detail__footer");
    const shell = page.locator(".mobile-shell");
    await shell.evaluate((element) => element.style.setProperty("--safe-area-inset-bottom", "34px"));
    await expect.poll(() => footer.getByRole("button", { name: "Add caption", exact: true })
      .evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)).toBe(50);
    await shell.evaluate((element) => element.style.removeProperty("--safe-area-inset-bottom"));
    await footer.getByRole("button", { name: "Add caption", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Album caption" });
    await dialog.getByRole("textbox", { name: "Album caption" }).fill("Caption saved.");
    await dialog.getByRole("button", { name: "Save caption" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(footer.getByRole("button", { name: "Edit caption", exact: true })).toBeEnabled();
    const resting = (await footer.boundingBox())!;
    const sampleFooter = () => footer.evaluate((element) => new Promise<number[]>((resolve) => {
      const samples: number[] = [];
      const deadline = performance.now() + 900;
      function sample() {
        samples.push(element.getBoundingClientRect().y);
        if (performance.now() >= deadline) resolve(samples);
        else requestAnimationFrame(sample);
      }
      sample();
    }));
    const hiding = sampleFooter();
    const about = page.getByRole("tabpanel", { name: "About" });
    const panel = (await about.boundingBox())!;
    await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await page.mouse.wheel(0, panel.height);
    await expect(footer).toHaveAttribute("inert", "");
    await expect.poll(async () => (await footer.boundingBox())!.y).toBeGreaterThanOrEqual(resting.y + resting.height - 1);
    expect((await hiding).some((y) => y > resting.y + 5 && y < resting.y + resting.height - 5)).toBe(true);
    await expect(about.getByText("A simple comment row.")).toBeInViewport();
    await expect.poll(() => about.evaluate((element) => Math.abs(
      element.scrollTop - (element.children[1] as HTMLElement).offsetTop,
    ))).toBeLessThan(1);

    const textSwap = footer.evaluate((element) => new Promise<boolean>((resolve) => {
      const deadline = performance.now() + 2000;
      function sample() {
        const incoming = element.querySelector('[data-slot="swapping-text-in"]');
        if (incoming && getComputedStyle(incoming).transform !== "none") resolve(true);
        else if (performance.now() >= deadline) resolve(false);
        else requestAnimationFrame(sample);
      }
      sample();
    }));
    const restoring = sampleFooter();
    await page.getByRole("tab", { name: "Location" }).tap();
    expect(await textSwap).toBe(true);
    await expect(footer).not.toHaveAttribute("inert");
    await expect(footer.getByRole("button", { name: "Add location", exact: true })).toBeDisabled();
    await expect.poll(async () => Math.abs((await footer.boundingBox())!.y - resting.y)).toBeLessThan(1);
    expect((await restoring).some((y) => y > resting.y + 5 && y < resting.y + resting.height - 5)).toBe(true);
    await page.getByRole("tab", { name: "Gallery" }).tap();
    await expect(footer.getByRole("button", { name: "Add media", exact: true })).toBeEnabled();
    const picker = page.waitForEvent("filechooser");
    await footer.getByRole("button", { name: "Add media", exact: true }).tap();
    expect((await picker).isMultiple()).toBe(true);
    await page.getByRole("tab", { name: "About" }).tap();
    await expect(footer.getByRole("button", { name: "Edit caption", exact: true })).toBeEnabled();
    await expect.poll(() => about.evaluate((element) => element.scrollTop)).toBe(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await about.getByRole("button", { name: "View comments" }).tap();
    await expect(footer).toHaveCSS("transition-duration", "0s");
    await page.getByRole("tab", { name: "Location" }).tap();
    await expect(footer).toHaveCSS("transform", "none");
    await expect(footer.locator('[data-slot="swapping-text-in"]')).toHaveCount(0);
    await page.getByRole("tab", { name: "About" }).tap();
    await page.setViewportSize({ width: 320, height: 670 });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", theme);
      await about.getByRole("button", { name: "View comments" }).tap();
      await expect(about.getByText("A simple comment row.")).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await page.screenshot({ path: test.info().outputPath(`album-comments-${theme}.png`) });
      await about.evaluate((element) => { element.scrollTop = 0; });
    }
  });

  test.skip("non-owner comment UI removed", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    const viewer = { id: "viewer", username: "Jamie", role: "user", status: "active" };
    const author = { id: viewer.id, username: viewer.username };
    const album = { id: "comment-sheet", name: "Comment sheet", owner: { id: "owner", username: "Alex" },
      caption: "Owner caption.", isPublic: true, mediaCount: 0, previewMediaId: null };
    let ownComment: { id: string; text: string; author: typeof author; createdAt: string; updatedAt: string | null } | null = null;
    let failSave = true;
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, viewer);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/library/album/comment-sheet") return route.fulfill({ json: album });
      if (url.pathname.endsWith("/comments/mine")) {
        if (failSave) return route.fulfill({ status: 500, json: { title: "Comment save failed." } });
        ownComment = { id: "mine", text: route.request().postDataJSON().text, author,
          createdAt: "2026-11-21T04:00:00Z", updatedAt: ownComment ? "2026-11-21T05:00:00Z" : null };
        return route.fulfill({ json: ownComment });
      }
      if (url.pathname.endsWith("/comments")) {
        const otherComments = Array.from({ length: 20 }, (_, index) => ({
          id: `other-${index}`, text: `Comment row ${index + 1}.`,
          author: { id: `author-${index}`, username: `User ${index + 1}` },
          createdAt: "2026-11-20T04:00:00Z", updatedAt: null,
        }));
        const allComments = [...otherComments, ...(ownComment ? [ownComment] : [])];
        const offset = Number(url.searchParams.get("offset"));
        return route.fulfill({ json: { items: allComments.slice(offset, offset + 20),
          hasMore: offset + 20 < allComments.length, ownComment } });
      }
      return route.fulfill({ json: { items: [], offset: 0, total: 0 } });
    });
    await page.goto("/album/comment-sheet");
    const footer = page.locator(".mobile-album-detail__footer");
    await expect(footer).not.toHaveAttribute("data-visible");
    await expect(page.getByRole("button", { name: "Add comment", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit comment", exact: true })).toHaveCount(0);
    await page.reload();
    await expect(footer).toHaveCount(0);
    const about = page.getByRole("tabpanel", { name: "About" });
    const bounds = (await about.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const delta of [20, 40, 60, 80])
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - delta }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(footer).toHaveAttribute("inert", "");
    await expect(about.locator(".mobile-album-detail__comment")).toHaveCount(20);
    await about.getByRole("button", { name: "Show more", exact: true }).tap();
    await expect(about.getByText("Comment row 20.", { exact: true })).toBeInViewport();
    await expect(about.locator(".mobile-album-detail__comment")).toHaveCount(21);
    await expect(about.getByRole("button", { name: "Show more", exact: true })).toHaveCount(0);
    await expect(page.locator(".mobile-album-detail__handle")).toHaveAccessibleName("Expand album cover");
    await touch.detach();
    await page.getByRole("tab", { name: "Gallery" }).tap();
    await expect(footer.getByRole("button", { name: "Add media", exact: true })).toBeEnabled();
    await page.getByRole("tab", { name: "About" }).tap();
    await expect(footer).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath("album-comment-sheet.png") });
  });

  test("swipes the album sheet and shows images and videos together", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    const createdAt = "2026-11-21T04:00:00Z";
    const owner = { id: "viewer", username: "Alex", role: "user", status: "active", createdAt };
    const name = "A long album title that wraps onto a second line above the sheet";
    await page.addInitScript((user) => {
      localStorage.setItem("shinigacim-auth", JSON.stringify({
        state: { user, accessToken: "test", refreshToken: "test" }, version: 0,
      }));
      localStorage.setItem("shinigacim.animations-enabled", "true");
    }, owner);
    await page.route(/^https?:\/\/[^/]+\/hubs\//, (route) => route.abort());
    await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/library/album/sheet") {
        return route.fulfill({ json: {
          id: "sheet", name, owner, createdAt, isPublic: true, mediaCount: 10, previewMediaId: "cover",
        } });
      }
      if (url.pathname === "/api/library/album/sheet/media") {
        expect(url.searchParams.has("mediaKind")).toBe(false);
        return route.fulfill({ json: { offset: 0, total: 10, items: [
          { id: "lake", mediaKind: "image", originalFilename: "lake.png", createdAt },
          { id: "walk", mediaKind: "video", originalFilename: "walk.mp4", createdAt },
          ...Array.from({ length: 8 }, (_, index) => ({
            id: `photo-${index}`, mediaKind: "image", originalFilename: `photo-${index}.png`, createdAt,
          })),
        ] } });
      }
      if (url.pathname.endsWith("/file")) {
        return route.fulfill({ contentType: "image/svg+xml", body:
          '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="white"/><circle cx="120" cy="80" r="56" fill="teal"/></svg>' });
      }
      return route.fulfill({ json: { items: [] } });
    });

    await page.goto("/album/sheet");
    const title = page.getByRole("heading", { name, exact: true });
    await title.waitFor();
    const detail = page.locator(".mobile-album-detail");
    test.skip(await detail.count() === 0, "Mobile app only");
    const cover = detail.locator(".mobile-album-detail__cover");
    const handle = page.locator(".mobile-album-detail__handle");
    const add = page.getByRole("button", { name: "Add media" });
    await expect(handle).toHaveAccessibleName("Collapse album cover");
    const galleryTab = page.getByRole("tab", { name: "Gallery" });
    await expect(galleryTab).toHaveCSS("font-size", "16px");
    await galleryTab.tap();
    const card = detail.locator(".mobile-album-detail__card");
    const grip = handle.locator(".sheet-handle");
    await expect.poll(async () => (await grip.boundingBox())!.y - (await card.boundingBox())!.y).toBeCloseTo(13);
    await expect(grip).toHaveCSS("width", "32px");
    await expect(grip).toHaveCSS("height", "3px");
    const gallery = page.getByRole("tabpanel", { name: "Gallery" });
    await expect(gallery.getByRole("group", { name: "Filter by media type" })).toHaveCount(0);
    const photo = gallery.getByRole("button", { name: "lake.png" });
    await expect(photo).toBeVisible();
    await expect(gallery.getByRole("button", { name: "walk.mp4" })).toBeVisible();

    const touch = await page.context().newCDPSession(page);
    const swipe = async (from: Locator, distance: number) => {
      const bounds = (await from.boundingBox())!;
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + bounds.height / 2);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (const step of [.25, .5, .75, 1]) {
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance * step }] });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const expandedHeight = (await cover.boundingBox())!.height;
    const footerBounds = await add.boundingBox();
    await cover.evaluate((element) => {
      element.addEventListener("transitionend", (event) => {
        if (event.propertyName === "flex-basis") element.setAttribute("data-test-cover-transition", "done");
      });
    });
    await swipe(photo, -80);
    await expect(handle).toHaveAccessibleName("Expand album cover");
    await expect(cover).toHaveAttribute("data-test-cover-transition", "done");
    await expect(cover.locator(".mobile-album-detail__cover-image")).toHaveCSS("filter", "blur(10px) brightness(0.45)");
    expect((await cover.boundingBox())!.height).toBeLessThan(expandedHeight - 50);
    expect((await title.boundingBox())!.height).toBeCloseTo(45);
    await expect(detail.locator(".mobile-album-detail__byline")).toHaveText(/Public\s*\|\s*Hanoi, Vietnam/);
    await expect(gallery).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Media viewer" })).toHaveCount(0);
    expect(await add.boundingBox()).toEqual(footerBounds);
    await swipe(photo, -100);
    const scrollTop = () => gallery.evaluate((panel) => panel.scrollTop);
    await expect.poll(scrollTop).toBeGreaterThan(0);
    await swipe(gallery, 80);
    await expect(handle).toHaveAccessibleName("Expand album cover");
    await gallery.evaluate((panel) => { panel.scrollTop = 0; });
    await swipe(galleryTab, 80);
    await expect(handle).toHaveAccessibleName("Collapse album cover");
    await expect(cover.locator(".mobile-album-detail__cover-image")).toHaveCSS("filter", "none");
    expect((await cover.boundingBox())!.height).toBeCloseTo(expandedHeight);
    const fileChooser = page.waitForEvent("filechooser", { timeout: 1000 }).catch(() => null);
    await swipe(add, -80);
    await expect(handle).toHaveAccessibleName("Expand album cover");
    expect(await fileChooser).toBeNull();
    await expect(cover.locator(".mobile-album-detail__cover-image")).toHaveCSS("filter", "blur(10px) brightness(0.45)");
    await handle.tap();
    await expect(handle).toHaveAccessibleName("Collapse album cover");
    await photo.tap();
    const viewer = page.getByRole("dialog", { name: "Media viewer" });
    await expect(viewer).toBeVisible();
    await swipe(viewer, -80);
    await expect(detail).not.toHaveAttribute("data-cover-collapsed", "true");
    await viewer.dispatchEvent("cancel", { cancelable: true });
    await expect(viewer).toHaveCount(0);
    await touch.detach();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await handle.press("Enter");
    await expect(handle).toHaveAccessibleName("Expand album cover");
    await expect(cover).toHaveCSS("transition-duration", "0s");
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
      const startTransition = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        const transition = startTransition(update);
        void transition.ready.then(() => {
          const root = document.documentElement;
          root.dataset.testAlbumTransitions = String(Number(root.dataset.testAlbumTransitions ?? 0) + 1);
          const action = getComputedStyle(root, "::view-transition-group(mobile-menu-action)");
          root.dataset.testAlbumActionWidth = action.width;
          root.dataset.testAlbumActionY = String(new DOMMatrixReadOnly(action.transform).m42);
          if (!root.querySelector(".mobile-album-detail__add")) {
            const frames: { width: number; radius: number; oldOpacity: number; newOpacity: number }[] = [];
            const sampleCollapse = () => {
              const width = Number.parseFloat(getComputedStyle(root, "::view-transition-group(mobile-menu-action)").width);
              if (!Number.isFinite(width)) {
                root.dataset.testAlbumCollapseFrames = JSON.stringify(frames);
                return;
              }
              const pair = getComputedStyle(root, "::view-transition-image-pair(mobile-menu-action)");
              const oldImage = getComputedStyle(root, "::view-transition-old(mobile-menu-action)");
              const newImage = getComputedStyle(root, "::view-transition-new(mobile-menu-action)");
              frames.push({
                width, radius: Number.parseFloat(pair.borderTopLeftRadius),
                oldOpacity: Number(oldImage.opacity), newOpacity: Number(newImage.opacity),
              });
              requestAnimationFrame(sampleCollapse);
            };
            sampleCollapse();
            return;
          }
          const widths: number[] = [];
          const exitFrames: { width: number; offset: number; iconOffset: number; opacity: number; menuTop: number }[] = [];
          root.dataset.testAlbumActionImageFit = getComputedStyle(root, "::view-transition-new(mobile-menu-action)").objectFit;
          root.dataset.testAlbumActionIconWidth = getComputedStyle(root, "::view-transition-group(mobile-menu-action-icon)").width;
          root.dataset.testAlbumActionLabelStart = getComputedStyle(root, "::view-transition-new(mobile-menu-action-label)").opacity;
          const started = performance.now();
          const sample = () => {
            const action = getComputedStyle(root, "::view-transition-group(mobile-menu-action)");
            const width = Number.parseFloat(action.width);
            if (Number.isFinite(width) && performance.now() - started < 600) {
              widths.push(width);
              const menu = root.querySelector(".mobile-menu-bar");
              const icon = getComputedStyle(root, "::view-transition-group(mobile-menu-action-icon)");
              const image = getComputedStyle(root, "::view-transition-old(mobile-menu-action)");
              if (menu) exitFrames.push({
                width, offset: Number.parseFloat(action.translate.split(" ")[1] ?? "0") || 0,
                iconOffset: Number.parseFloat(icon.translate.split(" ")[1] ?? "0") || 0,
                opacity: Number(image.opacity), menuTop: menu.getBoundingClientRect().top,
              });
              requestAnimationFrame(sample);
            } else {
              root.dataset.testAlbumActionFrames = JSON.stringify(widths);
              root.dataset.testAlbumExitFrames = JSON.stringify(exitFrames);
            }
          };
          sample();
        }, () => {});
        return transition;
      };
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

    await page.goto("/album");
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
    await expect(page.locator("html")).toHaveAttribute("data-test-album-transitions", "1");
    const origin = await page.locator("html").evaluate((element) => ({
      width: Number.parseFloat(element.dataset.testAlbumActionWidth ?? ""),
      y: Number(element.dataset.testAlbumActionY),
    }));
    expect(origin.width).toBeCloseTo(collapsed.width);
    expect(origin.y).toBeCloseTo(collapsed.y);
    await expect(page.locator(".mobile-album-detail__byline")).toHaveText(/Public\s*\|\s*Hanoi, Vietnam/);
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(footer).not.toHaveAttribute("data-visible");
    await expect(page.getByRole("button", { name: "Add comment", exact: true })).toHaveCount(0);
    await expect(listAdd).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-test-album-exit-frames", /.+/);
    const exitFrames: { width: number; offset: number; iconOffset: number; opacity: number; menuTop: number }[] =
      JSON.parse((await page.locator("html").getAttribute("data-test-album-exit-frames"))!);
    expect(exitFrames.length).toBeGreaterThan(2);
    for (const frame of exitFrames) {
      expect(frame.width).toBeCloseTo(collapsed.width, 0);
      expect(frame.iconOffset).toBeCloseTo(frame.offset, 0);
      expect(frame.opacity).toBe(1);
    }
    expect(Math.max(...exitFrames.map((frame) => frame.offset))).toBeGreaterThan(40);
    expect(Math.max(...exitFrames.map((frame) => frame.menuTop))
      - Math.min(...exitFrames.map((frame) => frame.menuTop))).toBeGreaterThan(40);
    await page.getByRole("tab", { name: "Gallery" }).click();
    const picker = page.waitForEvent("filechooser");
    await footer.getByRole("button", { name: "Add media", exact: true }).click();
    const files = await picker;
    expect(files.isMultiple()).toBe(true);
    const contribution = page.waitForRequest((request) =>
      new URL(request.url()).pathname.startsWith("/api/library/album/riverside/media/file/") && request.method() === "PUT");
    await files.setFiles({ name: "contribution.png", mimeType: "image/png", buffer: Buffer.from("test image") });
    expect((await contribution).postData()).toContain('filename="contribution.png"');
    await page.getByRole("tab", { name: "About" }).click();
    await expect(page.getByRole("tabpanel", { name: "About" })).toContainText("Riverside caption");
    await expect(page.locator(".album-page__grid")).toHaveCount(0);
    await expect(menu).toHaveAttribute("inert", "");
    await expect.poll(() => menu.evaluate((node) => node.getBoundingClientRect().top >= innerHeight)).toBe(true);
    await page.mouse.move(195, 220);
    await page.mouse.wheel(0, 600);
    await expect(menu).toHaveAttribute("inert", "");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect.poll(() => menu.evaluate((node) => node.getBoundingClientRect().top >= innerHeight)).toBe(true);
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
    await expect(page.locator("html")).toHaveAttribute("data-test-album-transitions", "2");
    await expect.poll(() => menu.evaluate((node) => node.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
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
    await expect(action).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)");
  }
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
  await expect(create.locator(".mobile-menu-bar__plus svg")).toHaveCSS("width", "24px");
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
  expect(nav.height).toBe(56);
  expect(button.width).toBe(nav.height);
  expect(button.height).toBe(nav.height);
  expect(button.y).toBeCloseTo(nav.y, 0);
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
  const [segment, gap] = (await action.locator("mask circle").getAttribute("stroke-dasharray"))!.split(" ").map(Number);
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
  await expect(action.locator("mask circle")).not.toHaveAttribute("stroke-dasharray");
  await expect(action.locator("mask circle")).toHaveAttribute("stroke-dashoffset", "0");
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
