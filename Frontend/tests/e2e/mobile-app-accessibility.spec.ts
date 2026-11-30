import { expect, test, type Locator } from "@playwright/test";

function holdResponse() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  return { pending, release };
}

test("notification inbox hides the menu and ignores transfer activity", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const createdAt = new Date().toISOString();
    localStorage.setItem("shinigacim-upload-notifications", JSON.stringify({ state: { items: [
      { id: "upload-1", userId: "u1", createdAt, readAt: null, username: "Sam", images: 3 },
      { id: "upload-2", userId: "other", createdAt, readAt: null, username: "Other account", images: 1 },
    ] }, version: 0 }));
    localStorage.setItem("shinigacim-album-notifications", JSON.stringify({ state: { items: [
      { eventId: "event-1", albumId: "album-1", albumName: "Weekend trip", username: "Jo", userId: "u1",
        created: true, createdAt, readAt: null },
    ] }, version: 0 }));
  });

  await page.goto("/setting");
  const bell = page.getByRole("button", { name: "Notifications, unread items" });
  await bell.hover();
  await expect(page.locator("body [title]")).toHaveCount(0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await bell.click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
  const more = page.getByRole("button", { name: "More", exact: true });
  await expect(more).toBeVisible();
  await expect(page.getByRole("button", { name: "Notification settings" })).toHaveCount(0);
  await expect(page.locator("body [title]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Earlier" })).toHaveCount(0);
  await expect(page.locator(".mobile-notification__list .entrance-placeholder")).toHaveCount(0);
  await expect(page.getByText("Other account")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await expect(page.getByRole("link", { name: /Upload activity/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Weekend trip/ })).toHaveAttribute("href", "/album/album-1");
  const markAll = page.getByRole("button", { name: "Mark all as read" });
  await markAll.click();
  await expect(markAll).toBeDisabled();
  await expect(page.locator(".mobile-notifications__item[data-unread]")).toHaveCount(0);

  await page.route("**/api/library/album/album-1", (route) => route.fulfill({ json: {
    id: "album-1", name: "Weekend trip", createdAt: "2026-01-03T12:00:00Z", isPublic: false,
    mediaCount: 0, owner: { id: "u1", username: "viewer" },
  } }));
  await page.getByRole("link", { name: /Weekend trip/ }).click();
  await expect(page).toHaveURL(/\/album\/album-1$/);
  const back = page.getByRole("button", { name: "Back", exact: true });
  await page.goBack();
  await expect(page).toHaveURL(/\/notifications$/);

  await more.click();
  await expect(page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await back.click();
  await expect(page).toHaveURL(/\/setting$/);
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeFocused();
});

test("notification rows keep placeholders through their staggered entrance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-album-notifications", JSON.stringify({ state: { items:
      Array.from({ length: 7 }, (_, index) => ({
        eventId: `album-${index}`, albumId: `album-${index}`, albumName: `Album ${index}`, created: true,
        userId: "u1", createdAt: new Date().toISOString(), readAt: null, username: "Sam",
      })),
    }, version: 0 }));
  });
  await page.goto("/setting");
  const entrance = page.evaluate(() => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 4000;
    function sample() {
      const row = document.querySelectorAll<HTMLElement>(".mobile-notification__list li")[6];
      const content = row?.querySelector<HTMLElement>(".mobile-notifications__item")?.parentElement;
      const placeholder = row?.querySelector<HTMLElement>(".entrance-placeholder");
      if (content && placeholder && Number(getComputedStyle(content).opacity) < 0.1
        && Number(getComputedStyle(placeholder).opacity) > 0.9
        && !document.querySelector(".mobile-notification__list li")?.querySelector(".entrance-placeholder")
        && placeholder.getAttribute("aria-hidden") === "true"
        && getComputedStyle(placeholder).pointerEvents === "none") return resolve(true);
      if (performance.now() >= deadline) return resolve(false);
      requestAnimationFrame(sample);
    }
    sample();
  }));
  await page.getByRole("button", { name: "Notifications, unread items" }).click();
  expect(await entrance).toBe(true);
  await expect(page.locator(".mobile-notification__list .entrance-placeholder")).toHaveCount(0);
  await expect(page.locator(".mobile-notifications__item")).toHaveCount(7);
});

test("notification fade includes the heading and unread rows and restores bell focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-album-notifications", JSON.stringify({ state: { items: [
      { eventId: "album", albumId: "album", albumName: "Album", created: true,
        userId: "u1", createdAt: new Date().toISOString(), readAt: null, username: "Sam" },
    ] }, version: 0 }));
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      void transition.ready.then(() => {
        const title = document.querySelector(".mobile-page-title");
        const row = document.querySelector(".mobile-notification__list li > div");
        const snapshot = getComputedStyle(document.documentElement, "::view-transition-new(root)");
        if (title?.textContent === "Notifications" && row) {
          document.documentElement.dataset.inboxFade = [
            snapshot.animationName, snapshot.clipPath, getComputedStyle(title).viewTransitionName, getComputedStyle(row).opacity,
          ].join("|");
        }
      }, () => {});
      return transition;
    };
  });
  await page.goto("/");
  const bell = page.getByRole("button", { name: "Notifications, unread items", exact: true });
  await bell.click();
  await expect(page).toHaveURL("/notifications");
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-inbox-fade", "mobile-page-fade-in|none|none|1");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(bell).toBeFocused();
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user: { id: "u1", username: "viewer", role: "admin", status: "active", createdAt: "2026-01-01" },
      accessToken: "test", refreshToken: "test",
    }, version: 0 }));
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/user/me") {
      return route.fulfill({ json: {
        id: "u1", username: "viewer", role: "admin", status: "active", createdAt: "2026-01-01", avatarSeed: "u1",
      } });
    }
    const json = path.endsWith("/page") || path.startsWith("/api/library/album/media") || path === "/api/place/travel/map"
      ? { items: [], total: 0, offset: 0, page: 1, limit: 30, hasMore: false }
      : path.endsWith("home-location") ? null : [];
    return route.fulfill({ json });
  });
  await page.route(/\/hubs\//, (route) => route.abort());
  await page.route(/https:\/\/api\.tomtom\.com\/maps\/orbis\/assets\/styles\//, (route) => route.fulfill({
    json: route.request().url().includes("/assets/styles/") ? { version: 8, sources: {}, layers: [] } : {},
  }));
});

test("Profile reserves the avatar grid and shows Save avatar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim.toasts-enabled", "false");
  });
  const user = { id: "u1", username: "viewer", role: "admin", status: "active", createdAt: "2026-01-01" };
  let savedAvatarSeed: string | undefined;
  const profile = holdResponse();
  const save = holdResponse();
  const requests: string[] = [];
  await page.route("**/api/user/me", async (route) => {
    await profile.pending;
    await route.fulfill({ json: { ...user, avatarSeed: savedAvatarSeed } });
  });
  await page.route("**/api/library/album/media/mine/count", async (route) => {
    await profile.pending;
    await route.fulfill({ json: { images: 32, videos: 4 } });
  });
  await page.route("**/api/user/me/avatar", async (route) => {
    const { seed } = route.request().postDataJSON() as { seed: string };
    requests.push(seed);
    await save.pending;
    savedAvatarSeed = seed;
    await route.fulfill({ json: { ...user, avatarSeed: seed } });
  });

  await page.goto("/");
  const center = page.locator(".mobile-menu-bar__add");
  const menu = page.locator(".mobile-menu-bar");
  await expect(center).toHaveCSS("border-radius", "50%");
  const original = await center.elementHandle();
  const openProfile = async () => {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "User profile", exact: true }).click();
  };
  await openProfile();
  const saveButton = page.getByRole("button", { name: "Save avatar", exact: true });
  const grid = page.locator(".mobile-avatar-picker__options");

  try {
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toBeDisabled();
    await expect(saveButton.locator(".mobile-menu-bar__action-icons")).toHaveCount(0);
    await expect(menu).toHaveAttribute("inert", "");
    await expect.poll(() => menu.evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(844);
    const menuWidth = (await page.locator(".mobile-bottom-slot").boundingBox())!.width;
    await expect.poll(async () => (await center.boundingBox())?.width).toBeCloseTo(menuWidth, 0);
    await expect(saveButton).toHaveCSS("height", "40px");
    await expect.poll(() => saveButton.evaluate((button) => window.innerHeight - button.getBoundingClientRect().bottom)).toBe(16);
    expect(await center.evaluate((element, initial) => element === initial, original)).toBe(true);
    await expect(grid.locator(".mobile-avatar-picker__placeholder")).toHaveCount(8);
    const placeholderBounds = await grid.boundingBox();

    profile.release();
    const candidate = grid.getByRole("radio", { name: "Avatar 2", exact: true });
    await expect(candidate).toBeAttached();
    expect(await grid.boundingBox()).toEqual(placeholderBounds);
    const currentAvatar = grid.getByRole("radio", { name: "Current avatar" });
    const currentPage = page.getByRole("navigation", { name: "Avatar pagination" }).locator('[aria-current="page"]');
    await expect(currentAvatar).toBeChecked();
    await expect(currentPage).toHaveText("1");
    await grid.scrollIntoViewIfNeeded();
    const bounds = (await grid.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const swipe = async (direction: "left" | "right") => {
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + 24;
      const delta = direction === "left" ? -75 : 75;
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + delta, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe("left");
    await expect(currentPage).toHaveText("2");
    await expect(currentAvatar).toBeChecked();
    await swipe("right");
    await expect(currentPage).toHaveText("1");
    await swipe("left");
    await expect(currentPage).toHaveText("2");
    await touch.detach();
    await candidate.focus();
    await page.keyboard.press("Space");
    await expect(saveButton).toBeEnabled();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(currentPage).toHaveText("3");
    await expect(saveButton).toBeEnabled();
    const pager = page.locator(".mobile-avatar-picker__pagination");
    const nextPage = pager.locator('[aria-label="Next page"]');
    await expect(nextPage).toHaveCSS("opacity", "1");
    await saveButton.click();
    await expect(saveButton).toHaveAttribute("aria-busy", "true");
    await expect(saveButton).toBeDisabled();
    await expect(pager).toHaveAttribute("inert", "");
    await expect(pager).toBeVisible();
    await expect(nextPage).toHaveCSS("opacity", "1");
    save.release();
    await expect(page.locator(".mobile-profile__avatar img")).toHaveAttribute("src", /avatar%3A1%3A0/);
    await expect(saveButton).toBeDisabled();
    await expect(pager).not.toHaveAttribute("inert", "");
    await expect(currentPage).toHaveText("2");
    await expect(grid.getByRole("radio").nth(1)).toHaveValue("u1:avatar:1:0");
    await expect(grid.getByRole("radio").nth(1)).toBeChecked();
    expect(requests).toEqual(["u1:avatar:1:0"]);
  } finally {
    profile.release();
    save.release();
  }

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(menu).not.toHaveAttribute("inert", "");
  await expect(center).toHaveCSS("border-radius", "50%");
  await expect(center.locator(".mobile-menu-bar__plus")).toBeVisible();
  await openProfile();
  await expect(page.getByRole("navigation", { name: "Avatar pagination" }).locator('[aria-current="page"]')).toHaveText("2");
  await expect(grid.getByRole("radio").nth(1)).toHaveAccessibleName("Current avatar");
  await expect(grid.getByRole("radio").nth(1)).toBeChecked();
  await expect(saveButton).toBeDisabled();
});

for (const width of [320, 390]) {
  test(`mobile menu shows active label and keeps Add at the right edge at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");

    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    const slot = page.locator(".mobile-bottom-slot");
    const add = page.getByRole("button", { name: "Add", exact: true });
    const selected = navigation.locator("[data-highlighted]");
    const selectedIcon = selected.locator("svg");
    const selectedLabel = selected.locator("span");
    const slotBounds = (await slot.boundingBox())!;
    const navigationBounds = (await navigation.boundingBox())!;
    const addBounds = (await add.boundingBox())!;
    const lastTabBounds = (await navigation.getByRole("link").last().boundingBox())!;
    const iconBounds = (await selectedIcon.boundingBox())!;
    const labelBounds = (await selectedLabel.boundingBox())!;

    expect(navigationBounds.height).toBe(40);
    expect(addBounds.width).toBe(40);
    expect(addBounds.height).toBe(40);
    for (const y of [addBounds.y - 3, addBounds.y + addBounds.height + 3]) {
      expect(await add.evaluate((element, point) =>
        document.elementFromPoint(point.x, point.y)?.closest("button") === element,
      { x: addBounds.x + addBounds.width / 2, y })).toBe(true);
    }
    expect(addBounds.y + addBounds.height / 2).toBeCloseTo(navigationBounds.y + navigationBounds.height / 2, 0);
    await expect(navigation).toHaveCSS("padding-block", "0px");
    await expect(selected).toHaveCSS("font-size", "14px");
    for (const tab of await navigation.getByRole("link").all()) {
      const bounds = (await tab.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(48);
      await expect(tab.locator("svg")).toHaveCSS("width", "20px");
      await expect(tab.locator("svg")).toHaveCSS("height", "20px");
      for (const y of [navigationBounds.y - 2, navigationBounds.y + navigationBounds.height + 2]) {
        expect(await tab.evaluate((element, point) =>
          document.elementFromPoint(point.x, point.y)?.closest("a") === element,
        { x: bounds.x + bounds.width / 2, y })).toBe(true);
      }
    }
    expect(navigationBounds.x).toBeCloseTo(slotBounds.x, 0);
    expect(lastTabBounds.x + lastTabBounds.width).toBeLessThan(addBounds.x);
    expect(addBounds.x + addBounds.width).toBeCloseTo(slotBounds.x + slotBounds.width, 0);
    expect(labelBounds.x).toBeGreaterThanOrEqual(iconBounds.x + iconBounds.width);
    expect(Math.abs(labelBounds.y + labelBounds.height / 2 - iconBounds.y - iconBounds.height / 2)).toBeLessThan(1);
    await expect(selected).toHaveCSS("color", "rgb(234, 231, 227)");
    await expect(navigation.locator(".mobile-menu-bar__indicator")).toHaveCSS("background-color", "rgb(34, 34, 34)");
    await expect(navigation.getByRole("link", { name: "Album" })).toHaveAccessibleName("Album");
    await expect(navigation.locator('a:not([data-highlighted]) span').first()).toHaveCSS("position", "absolute");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    const more = page.getByRole("button", { name: "More", exact: true });
    for (const control of [page.getByRole("button", { name: "Notifications" }), more]) {
      await expect(control).toHaveCSS("width", "40px");
      await expect(control).toHaveCSS("height", "40px");
    }
    await more.click();
    const logout = page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Log out" });
    await expect(logout).toHaveCSS("height", "40px");
  });
}

test("mobile tab timing stays consistent on and off the album page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/user");

  const navigation = page.locator(".mobile-menu-bar");
  const indicator = navigation.locator(".mobile-menu-bar__indicator");
  await navigation.evaluate((element) => {
    new MutationObserver(() => {
      element.dataset.highlightHistory = `${element.dataset.highlightHistory ?? ""},${element.dataset.item}`;
    }).observe(element, { attributes: true, attributeFilter: ["data-item"] });
    element.addEventListener("transitionrun", (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      const property = event.target === element ? "grid-template-columns"
        : event.target.classList.contains("mobile-menu-bar__indicator") ? "transform" : "";
      if (event.propertyName !== property) return;
      const transition = event.target.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === property);
      element.dataset[property === "transform" ? "indicatorDuration" : "columnsDuration"] =
        String(transition?.effect?.getTiming().duration);
    });
  });
  const expectTabTiming = async (handoffDuration: string) => {
    await expect(navigation).toHaveCSS("transition-duration", `${handoffDuration}, 0.26s`);
    await expect(indicator).toHaveCSS("transition-duration", "0.26s, 0.32s");
    const [barEasing, indicatorEasing] = await Promise.all([
      navigation.evaluate((element) => getComputedStyle(element).transitionTimingFunction.split(", cubic")[1]),
      indicator.evaluate((element) => getComputedStyle(element).transitionTimingFunction.split(", ease")[0]),
    ]);
    expect(`cubic${barEasing}`).toBe(indicatorEasing);
  };

  await expectTabTiming("0.26s");
  await navigation.getByRole("link", { name: "Album" }).click();
  await expect(page.locator(".mobile-albums-page")).toBeVisible();
  await expectTabTiming("0.5s");
  await expect(navigation).toHaveAttribute("data-columns-duration", "260");
  await expect(navigation).toHaveAttribute("data-indicator-duration", "260");
  await navigation.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await expect(navigation).toHaveAttribute("data-highlight-history", ",album");
  await navigation.evaluate((element) => {
    delete element.dataset.columnsDuration;
    delete element.dataset.indicatorDuration;
    delete element.dataset.highlightHistory;
  });
  await navigation.getByRole("link", { name: "User" }).click();
  await expect(page).toHaveURL(/\/user$/);
  await expectTabTiming("0.26s");
  await expect(navigation).toHaveAttribute("data-columns-duration", "260");
  await expect(navigation).toHaveAttribute("data-indicator-duration", "260");
  await expect(navigation).toHaveAttribute("data-highlight-history", ",user");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(navigation).toHaveCSS("transition-duration", "0s");
  await expect(indicator).toHaveCSS("transition-duration", "0s");
});

test("mobile tab highlight previews a mouse drag and opens the released tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  let releaseGallery!: () => void;
  const galleryResponse = new Promise<void>((resolve) => { releaseGallery = resolve; });
  let galleryRequests = 0;
  await page.route("**/api/library/album/page*", async (route) => {
    galleryRequests += 1;
    await galleryResponse;
    await route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 5, hasMore: false } });
  });
  await page.goto("/");
  const navigation = page.locator(".mobile-menu-bar");
  const indicator = navigation.locator(".mobile-menu-bar__indicator");
  const home = navigation.getByRole("link", { name: "Home" });
  const album = navigation.getByRole("link", { name: "Album" });
  const expectIndicatorAligned = async (tab: Locator) => {
    await expect.poll(async () => {
      const [indicatorBounds, tabBounds] = await Promise.all([indicator.boundingBox(), tab.boundingBox()]);
      return indicatorBounds && tabBounds ? Math.abs(indicatorBounds.x - tabBounds.x) : Number.POSITIVE_INFINITY;
    }).toBeLessThan(2.1);
    await expect.poll(async () => {
      const [indicatorBounds, tabBounds] = await Promise.all([indicator.boundingBox(), tab.boundingBox()]);
      return indicatorBounds && tabBounds
        ? Math.abs(indicatorBounds.x + indicatorBounds.width - tabBounds.x - tabBounds.width)
        : Number.POSITIVE_INFINITY;
    }).toBeLessThan(2.1);
  };
  const homeBounds = (await home.boundingBox())!;
  const albumBounds = (await album.boundingBox())!;
  const y = homeBounds.y + homeBounds.height / 2;
  const homeX = homeBounds.x + homeBounds.width / 2;
  const albumX = albumBounds.x + albumBounds.width / 2;

  await page.mouse.move(homeX, y);
  await page.mouse.down();
  for (const offset of [14, 24]) {
    await page.mouse.move(homeX + offset, y);
    await expect(navigation).toHaveAttribute("data-item", "home");
    await expect(navigation).toHaveAttribute("data-dragging", "");
    await expectIndicatorAligned(home);
  }
  await page.mouse.move(albumX, y);
  await expect(navigation).toHaveAttribute("data-item", "album");
  await expectIndicatorAligned(album);
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect(album).toHaveCSS("font-weight", "500");
  await expect(page).toHaveURL(/\/$/);
  await page.mouse.move(albumX, y - 100);
  await page.mouse.up();
  await expect(navigation).toHaveAttribute("data-item", "home");
  await expect(navigation).not.toHaveAttribute("data-dragging");
  await expect(page).toHaveURL(/\/$/);
  await expectIndicatorAligned(home);

  await page.mouse.move(homeX, y);
  await page.mouse.down();
  try {
    const releaseX = albumX - 18;
    await page.mouse.move(releaseX, y);
    await expect(navigation).toHaveAttribute("data-item", "album");
    await expectIndicatorAligned(album);
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
    expect(galleryRequests).toBe(0);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/album$/);
    await expect(album).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".mobile-albums-page .album-date-card--placeholder")).toHaveCount(2);
    await expectIndicatorAligned(album);
  } finally {
    releaseGallery();
  }
  await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
  await page.goBack();
  await expect(home).toHaveAttribute("aria-current", "page");
});

test("mobile tab highlight supports touch drags and cancellation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  const navigation = page.locator(".mobile-menu-bar");
  const home = navigation.getByRole("link", { name: "Home" });
  const album = navigation.getByRole("link", { name: "Album" });
  const homeBounds = (await home.boundingBox())!;
  const albumBounds = (await album.boundingBox())!;
  const y = homeBounds.y + homeBounds.height / 2;
  const from = { x: homeBounds.x + homeBounds.width / 2, y };
  const to = { x: albumBounds.x + albumBounds.width / 2, y };
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
  await expect(navigation).toHaveAttribute("data-item", "album");
  await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect(navigation).toHaveAttribute("data-item", "home");
  await expect(page).toHaveURL(/\/$/);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page).toHaveURL(/\/album$/);
  await expect(navigation.locator('[data-menu-item="album"]')).toHaveAttribute("aria-current", "page");

  await navigation.evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  const inactiveHomeBounds = (await home.boundingBox())!;
  const inactiveHome = { x: inactiveHomeBounds.x + inactiveHomeBounds.width / 2, y };
  const userBounds = (await navigation.getByRole("link", { name: "User" }).boundingBox())!;
  const farRight = { x: userBounds.x + userBounds.width / 2, y };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [inactiveHome] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [farRight] });
  await expect(navigation).toHaveAttribute("data-item", "place");
  await expect(page).toHaveURL(/\/album$/);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page).toHaveURL(/\/location$/);
  await expect(navigation.getByRole("link", { name: "Place" })).toHaveAttribute("aria-current", "page");
});

test("mobile tab drag from bar padding or an inactive tab moves only one index", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/album");
  const navigation = page.locator(".mobile-menu-bar");
  const home = navigation.getByRole("link", { name: "Home" });
  const album = navigation.getByRole("link", { name: "Album" });
  const user = navigation.getByRole("link", { name: "User" });
  await expect(album).toHaveAttribute("aria-current", "page");
  const barBounds = (await navigation.boundingBox())!;
  const homeBounds = (await home.boundingBox())!;
  const userBounds = (await user.boundingBox())!;
  const left = homeBounds.x + homeBounds.width / 2;
  const right = userBounds.x + userBounds.width / 2;
  const y = homeBounds.y + homeBounds.height / 2;

  await page.mouse.move(barBounds.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(right, y);
  await expect(navigation).toHaveAttribute("data-item", "place");
  await expect(album).toHaveAttribute("aria-current", "page");
  await page.mouse.up();
  await expect(page).toHaveURL(/\/location$/);

  await page.mouse.move(right, y);
  await page.mouse.down();
  await page.mouse.move(left, y);
  await expect(navigation).toHaveAttribute("data-item", "album");
  await page.mouse.up();
  await expect(page).toHaveURL(/\/album$/);

  await home.click();
  await expect(page).toHaveURL(/\/$/);
  await page.mouse.move(right, y);
  await page.mouse.down();
  await page.mouse.move(left, y);
  await page.mouse.up();
  await expect(home).toHaveAttribute("aria-current", "page");
  await user.click();
  await expect(page).toHaveURL(/\/user$/);
});

for (const width of [320, 390]) {
  test(`mobile theme persistence, focus return and overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const reducedMotion = width === 320 ? "no-preference" : "reduce";
    await page.emulateMedia({ colorScheme: "light", reducedMotion });
    if (reducedMotion === "reduce") {
      await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
    }
    await page.goto("/");
    await expect(page.getByRole("main", { name: "Home" })).toBeEmpty();
    const account = page.locator(".mobile-shell-header__title-position");
    await expect(account.getByRole("link")).toHaveCount(0);
    await expect(account.locator(".mobile-shell-header__avatar")).toHaveCSS("border-top-width", "0px");
    await expect(account.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    await expect(account.getByText("viewer", { exact: true })).toBeVisible();
    await account.locator(".mobile-shell-header__avatar").click();
    await expect(page).toHaveURL(/\/$/);
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    const homeTab = navigation.getByRole("link", { name: "Home" });
    const indicator = navigation.locator(".mobile-menu-bar__indicator");
    await expect(navigation).toHaveClass("mobile-menu-bar");
    await expect(navigation).toHaveCSS("border-radius", "999px");
    await expect(navigation).toHaveAttribute("data-item", "home");
    const navigationBounds = await navigation.boundingBox();
    const homeTabBounds = await homeTab.boundingBox();
    const slotBounds = await page.locator(".mobile-bottom-slot").boundingBox();
    const pageGutter = await page.locator("html").evaluate((root) => Number.parseFloat(getComputedStyle(root).getPropertyValue("--page-gutter")));
    expect(navigationBounds?.height).toBe(40);
    await expect(navigation).toHaveCSS("padding-block", "0px");
    expect(homeTabBounds?.height).toBeGreaterThanOrEqual(48);
    expect(homeTabBounds?.width).toBeGreaterThanOrEqual(48);
    expect(slotBounds?.x).toBeCloseTo(pageGutter, 1);
    expect(width - slotBounds!.x - slotBounds!.width).toBeCloseTo(pageGutter, 1);
    expect(navigationBounds?.x).toBeCloseTo(slotBounds!.x, 1);
    await expect(homeTab).toHaveCSS("font-size", "14px");
    await expect(homeTab).toHaveAttribute("aria-current", "page");
    await expect(navigation).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(indicator).toHaveCSS("background-color", "rgb(34, 34, 34)");
    const notifications = page.getByRole("button", { name: "Notifications" });
    const more = page.getByRole("button", { name: "More", exact: true });
    const add = page.getByRole("button", { name: "Add", exact: true });
    for (const control of [notifications, more]) {
      await expect(control.locator("svg")).toHaveCSS("width", "20px");
      await expect(control.locator("svg")).toHaveCSS("height", "20px");
    }
    const tabs = await navigation.getByRole("link").all();
    let previousRight = 0;
    for (const control of tabs) {
      const icon = control.locator("svg");
      await expect(icon).toHaveCSS("width", "20px");
      await expect(icon).toHaveCSS("height", "20px");
      const bounds = (await control.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(48);
      expect(bounds.height).toBeGreaterThanOrEqual(48);
      expect(bounds.x).toBeGreaterThanOrEqual(previousRight - 0.5);
      previousRight = bounds.x + bounds.width;
      if (await control.getAttribute("data-menu-item")) {
        const iconBounds = (await icon.boundingBox())!;
        const label = (await control.locator("span").boundingBox())!;
        if (await control.getAttribute("data-highlighted")) {
          expect(label.x).toBeGreaterThanOrEqual(iconBounds.x + iconBounds.width);
          expect(Math.abs(label.y + label.height / 2 - iconBounds.y - iconBounds.height / 2)).toBeLessThan(1);
        } else {
          await expect(control.locator("span")).toHaveCSS("position", "absolute");
        }
      }
    }
    const lastTabBounds = await tabs[3].boundingBox();
    const addBounds = await add.boundingBox();
    expect(lastTabBounds!.x + lastTabBounds!.width).toBeLessThan(addBounds!.x);
    expect(addBounds?.width).toBe(40);
    expect(addBounds?.height).toBe(40);
    await expect(page.locator(".mobile-shell")).toHaveCSS("background-color", "rgb(234, 231, 227)");
    await expect(navigation).toHaveCSS("border-top-color", "rgb(232, 230, 227)");
    await expect(notifications).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(notifications).toHaveCSS("border-top-width", "0px");
    await notifications.click();
    await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(navigation).toHaveCount(0);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(notifications).toBeFocused();
    await expect(more).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await more.click();
    const dialog = page.getByRole("dialog", { name: "More" });
    await expect(dialog).toBeVisible();
    await expect(more.locator("line").nth(1)).toHaveCSS("opacity", "1");
    await expect(dialog).toHaveCSS("transition-duration", "0s");
    await expect(dialog.getByRole("heading")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);
    await expect(dialog.getByRole("radio")).toHaveCount(0);
    const logout = dialog.getByRole("button", { name: "Log out" });
    const logoutBounds = await logout.boundingBox();
    expect(logoutBounds?.x).toBe(24);
    expect(logoutBounds?.width).toBe(width - 48);
    const logoutIcon = logout.locator("svg");
    await expect(logoutIcon).toBeVisible();
    await expect(logout).toHaveCSS("transition-duration", "0s");
    await expect(logout).toHaveCSS("color", "rgb(179, 38, 30)");
    await expect(logoutIcon).toHaveCSS("color", "rgb(179, 38, 30)");
    await logout.hover();
    await expect(logout).toHaveCSS("background-color", "rgb(235, 170, 162)");
    const hoverColor = await logout.evaluate((button) => getComputedStyle(button).color);
    expect(hoverColor).not.toBe("rgb(179, 38, 30)");
    await expect(logoutIcon).toHaveCSS("color", hoverColor);
    await page.mouse.down();
    await expect(logout).toHaveCSS("background-color", "oklch(0.55 0.18 30)");
    await expect(logoutIcon).toHaveCSS("color", "rgb(255, 255, 255)");
    await page.mouse.move(width / 2, 100);
    await page.mouse.up();
    await dialog.click({ position: { x: 8, y: 8 } });
    await expect(dialog).toBeVisible();
    await page.mouse.click(width / 2, 100);
    await expect(dialog).toBeHidden();
    await expect(more).toBeFocused();
    await more.click();
    await dialog.getByRole("link", { name: "Settings" }).click();
    await page.getByText("Dark", { exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
    await page.getByText("System", { exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "light");
    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect(back.locator("svg")).toHaveCSS("width", "20px");
    await expect(back.locator("svg")).toHaveCSS("height", "20px");
    await back.click();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
    await expect(page.locator(".mobile-shell")).toHaveCSS("background-color", "rgb(8, 8, 8)");
    await expect(notifications).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await expect(more).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await expect(navigation).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await expect(navigation).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.12\).*rgba\(0, 0, 0, 0\.24\)/);
    await expect(indicator).toHaveCSS("background-color", "rgb(245, 245, 245)");
    await expect(navigation).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(navigation).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
    await notifications.click();
    await expect(page.locator(".mobile-shell")).toHaveCSS("background-color", "rgb(8, 8, 8)");
    await expect(more).toHaveCSS("background-color", "rgb(28, 28, 28)");
    const filters = page.getByRole("group", { name: "Filter notifications" });
    const filterButtons = await filters.getByRole("button").all();
    expect(filterButtons).toHaveLength(3);
    const buttonBounds = await Promise.all(filterButtons.map((button) => button.boundingBox()));
    for (const bounds of buttonBounds) {
      expect(bounds?.width).toBeCloseTo(buttonBounds[0]!.width, 0);
      expect(bounds?.height).toBe(38);
    }
    const albumFilter = filters.getByRole("button", { name: "Albums", exact: true });
    await expect(albumFilter).toHaveCSS("padding-block", "3px");
    await expect(albumFilter).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await albumFilter.hover();
    await expect(albumFilter).toHaveCSS("border-top-color", /^color\(srgb .* \/ 0\.5\)$/);
    await expect(filters.getByRole("button", { name: "All", exact: true })).toHaveCSS("border-top-color", "rgb(205, 205, 205)");
    await page.mouse.down();
    try {
      await expect(albumFilter).toHaveCSS("border-top-color", "rgb(205, 205, 205)");
    } finally {
      await page.mouse.up();
    }
    await expect(albumFilter).toHaveAttribute("aria-pressed", "true");
    await page.goBack();
    await more.click();
    await expect(dialog).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await expect(logout).toHaveCSS("color", "rgb(255, 180, 171)");
    await expect(logoutIcon).toHaveCSS("color", "rgb(255, 180, 171)");
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("bottom controls and content clearance follow the device safe area", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const shell = page.locator(".mobile-shell");
  const nav = page.locator(".mobile-menu-bar");
  const center = page.locator(".mobile-menu-bar__add");

  for (const inset of [0, 24, 34]) {
    await shell.evaluate((element, value) => element.style.setProperty("--safe-area-inset-bottom", `${value}px`), inset);
    for (const control of [nav, center]) {
      await expect.poll(() => control.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)).toBe(12.5 + inset);
    }
    const clearance = await shell.evaluate((element) => {
      return {
        scrollPadding: parseFloat(getComputedStyle(element.querySelector(".app-shell__content")!).scrollPaddingBlockEnd),
        height: parseFloat(getComputedStyle(element.querySelector(".mobile-bottom-slot")!).height),
      };
    });
    expect(clearance.scrollPadding).toBe(clearance.height + 8 + inset + 24);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`mobile menu highlights icons in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const home = nav.getByRole("link", { name: "Home" });
    const album = nav.getByRole("link", { name: "Album" });
    const place = nav.getByRole("link", { name: "Place" });
    const user = nav.getByRole("link", { name: "User" });
    const selected = colorScheme === "dark" ? "rgb(28, 28, 28)" : "rgb(234, 231, 227)";
    const selectionFill = colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)";
    const unselected = colorScheme === "dark" ? "rgb(205, 205, 205)" : "rgb(75, 75, 75)";
    const cutout = selectionFill;

    await expect(home.locator("svg")).toHaveClass(/lucide-activity/);
    await expect(album.locator('circle[r="3"]')).toHaveCount(1);
    await expect(place.locator('circle[r="10"]')).toHaveCount(1);
    await expect(user.locator('circle[r="5"]')).toHaveCount(1);
    await expect(user.locator("circle")).toHaveCount(1);
    const activity = home.locator("svg path");
    const userBody = user.locator("svg path");
    const tabs = [
      { tab: place, fill: place.locator("circle") },
      { tab: user, fill: user.locator("circle") },
      { tab: album, fill: album.locator("path") },
      { tab: home, fill: null },
    ];

    for (const { tab: active, fill } of tabs) {
      await active.click();
      await expect(active).toHaveAttribute("aria-current", "page");
      await expect(active).toHaveCSS("color", selected);
      await expect(active).toHaveCSS("font-weight", "500");
      await expect(active).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(nav.locator(".mobile-menu-bar__indicator")).toHaveCSS("background-color", selectionFill);
      const activeBounds = (await active.boundingBox())!;
      const indicatorBounds = (await nav.locator(".mobile-menu-bar__indicator").boundingBox())!;
      expect(indicatorBounds.x).toBeCloseTo(activeBounds.x, 0);
      expect(indicatorBounds.width).toBeCloseTo(activeBounds.width, 0);
      if (fill) {
        await expect(fill).toBeVisible();
        await expect(fill).toHaveCSS("fill", selected);
      }
      for (const { tab: inactive } of tabs.filter(({ tab }) => tab !== active)) {
        await expect(inactive).toHaveCSS("color", unselected);
        await expect(inactive).toHaveCSS("width", "54px");
        await expect(inactive).toHaveCSS("height", "54px");
        await expect(inactive.locator("svg")).toHaveCSS("fill", "none");
        await expect(inactive.locator("svg")).toHaveCSS("stroke", unselected);
      }
      if (active === album || active === place) {
        await expect(active.locator("[data-icon-detail]")).toHaveCSS("fill", cutout);
        await expect(active.locator("[data-icon-detail]")).toHaveCSS("stroke", cutout);
      }
      await expect(activity).toBeVisible();
      await expect(activity).toHaveCSS("fill", "none");
      await expect(activity).toHaveCSS("stroke-width", "2px");
      await expect(activity).toHaveCSS("stroke", active === home ? selected : unselected);
      await expect(userBody).toHaveCSS("stroke-linecap", active === user ? "butt" : "round");
      if (active === user) await expect(userBody).toHaveCSS("fill", selected);
    }
  });
}

test("mobile Activity icon pulses on hover and respects reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const home = page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home" });
  const activity = home.locator("svg");
  const transform = () => activity.evaluate((icon) => getComputedStyle(icon).transform);
  const initial = await transform();
  await home.getByText("Home", { exact: true }).hover();
  await expect.poll(transform, { intervals: [16, 32, 64] }).not.toBe(initial);
  await expect(activity.locator("path")).toHaveCSS("vector-effect", "non-scaling-stroke");
  await page.mouse.move(1, 1);
  await expect.poll(transform).toBe(initial);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await home.getByText("Home", { exact: true }).hover();
  const transforms = await activity.evaluate(async (icon) => {
    const samples = [];
    const start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      samples.push(getComputedStyle(icon).transform);
    } while (performance.now() - start < 150);
    return [...new Set(samples)];
  });
  expect(transforms).toEqual([initial]);
});

test("Home menu slides up and down while its icon morphs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");

  await page.locator(".mobile-more").evaluate((sheet) => {
    const positions: number[][] = [];
    Reflect.set(window, "menuSlidePositions", positions);
    sheet.addEventListener("transitionstart", (event) => {
      if (event.propertyName !== "transform" || event.pseudoElement) return;
      const slide = sheet.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === "transform");
      if (!slide?.effect) return;
      const originalTime = slide.currentTime;
      const duration = Number(slide.effect.getTiming().duration);
      positions.push([0, duration / 2, duration - 1].map((time) => {
        slide.currentTime = time;
        return sheet.getBoundingClientRect().top;
      }));
      slide.currentTime = originalTime;
    });
  });

  const more = page.getByRole("button", { name: "More", exact: true });
  const middleLine = more.locator("line").nth(1);
  await expect(middleLine).toHaveCSS("opacity", "1");
  await more.click();
  const menu = page.getByRole("dialog", { name: "More" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "Log out" })).toHaveCSS("transition-duration", "0.32s, 0.32s, 0.14s");
  await expect(middleLine).toHaveCSS("opacity", "0");
  await expect(page.locator(".mobile-more")).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(middleLine).toHaveCSS("opacity", "1");
  const readPositions = () => page.evaluate((): number[][] => Reflect.get(window, "menuSlidePositions"));
  await expect.poll(readPositions).toHaveLength(2);
  const [enter, exit] = await readPositions();
  expect(enter[0]).toBeCloseTo(844, 0);
  expect(enter[1]).toBeLessThan(enter[0]);
  expect(enter[2]).toBeLessThan(enter[1]);
  expect(exit[0]).toBeCloseTo(enter[2], 0);
  expect(exit[1]).toBeGreaterThan(exit[0]);
  expect(exit[2]).toBeGreaterThan(exit[1]);
  expect(exit[2]).toBeCloseTo(844, 0);
  await expect(page.locator(".mobile-more")).toBeHidden();
});

test("album Create and Save changes ease color changes on hover, press, and release", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-01-03T12:00:00Z"));
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  const album = {
    id: "album-test", name: "Weekend", isPublic: false, mediaCount: 0,
    createdAt: "2026-01-02T12:00:00", owner: { id: "u1", username: "viewer" },
  };
  await page.route("**/api/library/album/page*", (route) => route.fulfill({ json: { items: [album], hasMore: false } }));
  await page.route("**/api/library/album/album-test", (route) => route.fulfill({ json: album }));
  await page.route("**/api/library/album/album-test/media*", (route) =>
    route.fulfill({ json: { items: [], offset: 0, total: 0 } }));

  const sampleColorTransition = async (button: Locator) => {
    const result = await button.evaluate(async (element) => {
      const animation = element.getAnimations().find((candidate) =>
        candidate instanceof CSSTransition && candidate.transitionProperty === "background-color");
      if (!animation?.effect) return null;
      const startTime = animation.currentTime;
      const duration = Number(animation.effect.getTiming().duration);
      const colors = [0, duration / 2, duration - 1].map((time) => {
        animation.currentTime = time;
        return getComputedStyle(element).backgroundColor;
      });
      animation.currentTime = startTime;
      await animation.finished;
      return { duration, colors };
    });
    expect(result?.duration).toBe(320);
    expect(new Set(result?.colors).size).toBe(3);
  };

  await page.goto("/album");
  for (const [opener, action] of [["Add album", "Create"], ["Edit", "Save changes"]]) {
    if (action === "Save changes") {
      await page.locator('[data-date="2026-01-02"]').click();
      await page.getByRole("link", { name: "Open album Weekend" }).click();
    }
    await page.getByRole("button", { name: opener, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Name" }).fill("Family weekend");
    const submit = dialog.getByRole("button", { name: action, exact: true });
    await page.mouse.move(0, 0);
    await submit.evaluate((element) => element.addEventListener("click", (event) => event.preventDefault(), { once: true }));

    await submit.hover();
    await sampleColorTransition(submit);
    await page.mouse.down();
    await sampleColorTransition(submit);
    await page.mouse.up();
    await sampleColorTransition(submit);
    await page.mouse.move(0, 0);
    await sampleColorTransition(submit);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
});

test("mobile headers show the page title above the username without the account role", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const header = page.getByRole("banner");
  const username = header.getByText("viewer", { exact: true });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const checkHeader = async (label: string) => {
    const title = header.getByRole("heading", { name: label, exact: true });
    await expect(title).toBeVisible();
    await expect(username).toBeVisible();
    await expect(header.getByText(/admin|·/i)).toHaveCount(0);
    const titleBounds = (await title.boundingBox())!;
    expect((await username.boundingBox())!.y).toBeGreaterThanOrEqual(titleBounds.y + titleBounds.height);
  };
  await checkHeader("Home");
  for (const label of ["Album", "Place", "Home"]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await checkHeader(label);
  }
});

test("Album navigation keeps Home visible until its module loads", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const moduleResponse = holdResponse();
  const feedResponse = holdResponse();
  let feedRequested = false;
  await page.route("**/gallery/MobileAlbumsPage.tsx*", async (route) => {
    await moduleResponse.pending;
    await route.continue();
  });
  await page.route("**/api/library/album/page*", async (route) => {
    feedRequested = true;
    await feedResponse.pending;
    await route.fulfill({ json: { items: [], hasMore: false } });
  });

  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const overlay = page.locator(".mobile-page-loading");
  const placeholders = page.locator(".mobile-albums-page .album-date-card--placeholder");
  try {
    await navigation.getByRole("link", { name: "Album" }).click();
    await expect(navigation).toHaveAttribute("data-item", "album");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(".mobile-shell-header")).toHaveAttribute("data-home", "true");
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(overlay).toHaveCount(0);
    await expect(navigation.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(page.getByRole("button", { name: "More", exact: true })).toBeEnabled();
    expect(feedRequested).toBe(false);

    moduleResponse.release();
    await expect(page).toHaveURL(/\/album$/);
    await expect.poll(() => feedRequested).toBe(true);
    await expect(overlay).toHaveCount(0);
    await expect(placeholders).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Album", exact: true })).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Album" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "More" })).toBeVisible();
    await page.keyboard.press("Escape");

    feedResponse.release();
    await expect(placeholders).toHaveCount(0);
    await expect(page.getByText("No albums yet")).toBeVisible();
    await expect(overlay).toHaveCount(0);
  } finally {
    moduleResponse.release();
    feedResponse.release();
  }
});

test("leaving before the route resolves skips the abandoned page request", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const moduleResponse = holdResponse();
  await page.route("**/gallery/MobileAlbumsPage.tsx*", async (route) => {
    await moduleResponse.pending;
    await route.continue();
  });
  let albumRequests = 0;
  await page.route("**/api/library/album/page*", (route) => {
    albumRequests += 1;
    return route.fulfill({ json: { items: [], hasMore: false } });
  });

  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  try {
    await navigation.getByRole("link", { name: "Album" }).click();
    await expect(navigation).toHaveAttribute("data-item", "album");
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
    await navigation.getByRole("link", { name: "User" }).click();
    await expect(page.getByRole("button", { name: "Search users" })).toBeVisible();
    moduleResponse.release();
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
    expect(albumRequests).toBe(0);
  } finally {
    moduleResponse.release();
  }
});

test("cached navigation renders without an overlay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("link", { name: "Album" }).click();
  await expect(page.getByText("No albums yet")).toBeVisible();
  await page.evaluate(() => {
    const selector = ".mobile-page-loading";
    const observer = new MutationObserver((records) => {
      const shown = records.some(({ addedNodes }) => Array.from(addedNodes).some((node) =>
        node instanceof Element && (node.matches(selector) || node.querySelector(selector))));
      if (shown) document.body.dataset.routeOverlayShown = "true";
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });

  await navigation.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".mobile-shell-header")).toHaveAttribute("data-home", "true");
  await expect(page.locator("body")).not.toHaveAttribute("data-route-overlay-shown");
});

test("album gallery fullscreen video keeps its controls and volume across swipes", async ({ page }) => {
  test.setTimeout(45_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  const clip = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const context = canvas.getContext("2d")!;
    const stream = canvas.captureStream(20);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
    const recorded = new Promise<Blob>((resolve) => { recorder.ondataavailable = ({ data }) => resolve(data); });
    recorder.start();
    const paint = window.setInterval(() => {
      context.fillStyle = performance.now() % 200 < 100 ? "#123456" : "#654321";
      context.fillRect(0, 0, 32, 32);
    }, 50);
    await new Promise((resolve) => window.setTimeout(resolve, 1800));
    recorder.stop();
    window.clearInterval(paint);
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await (await recorded).arrayBuffer()));
  });
  const photo = { id: "still", mediaKind: "image", originalFilename: "Still.jpg", isFavorited: false };
  const video = { id: "clip", mediaKind: "video", originalFilename: "Clip.webm", isFavorited: false };
  const nextVideo = { ...video, id: "next-clip", originalFilename: "Next clip.webm" };
  const album = {
    id: "slideshow", name: "Slideshow", owner: { id: "u1", username: "viewer" },
    isPublic: true, imageCount: 1, videoCount: 2, mediaCount: 3, createdAt: new Date().toISOString(),
  };
  await page.route("**/api/library/album/slideshow", (route) => route.fulfill({ json: album }));
  await page.route("**/api/library/album/page*", (route) => route.fulfill({ json: { items: [album], hasMore: false } }));
  await page.route("**/api/library/album/slideshow/media?*", (route) => route.fulfill({
    json: { items: [photo, video, nextVideo], total: 3, offset: 0 },
  }));
  await page.route("**/api/library/album/media/*/file?*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("clip/file") && !url.searchParams.has("preview")) {
      return route.fulfill({ contentType: "video/webm", body: Buffer.from(clip) });
    }
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#123456"/></svg>',
    });
  });
  await page.goto("/album/slideshow");
  const galleryTab = page.getByRole("tab", { name: "Gallery" });
  await galleryTab.click();
  const gallery = page.getByRole("tabpanel", { name: "Gallery" });
  const openVideo = gallery.getByRole("button", { name: video.originalFilename, exact: true });
  await openVideo.click();
  const dialog = page.getByRole("dialog", { name: "Media viewer" });
  const fullscreenVideo = dialog.locator("video");
  const dock = dialog.locator(".mobile-video-player__controls");
  const fullscreenVolume = dock.getByRole("slider", { name: "Video volume" });
  await expect(fullscreenVideo).toHaveJSProperty("muted", false);
  await expect(fullscreenVideo).toHaveJSProperty("volume", 1);
  await expect(fullscreenVideo).toHaveJSProperty("paused", false);
  const touch = await page.context().newCDPSession(page);
  await expect(dock.getByRole("slider", { name: "Video progress" })).toBeVisible();
  await expect(dock.getByRole("button", { name: "Toggle fullscreen" })).toHaveCount(0);
  await dock.getByRole("button", { name: "Video volume", exact: true }).click();
  await expect(fullscreenVolume).toHaveAttribute("aria-orientation", "vertical");
  await fullscreenVolume.press("ArrowDown");
  await expect(fullscreenVideo).toHaveJSProperty("volume", 0.99);
  await fullscreenVideo.evaluate((element: HTMLVideoElement) => { element.loop = true; });
  const videoBounds = await fullscreenVideo.boundingBox();
  await page.clock.install();
  const tapScreen = () => fullscreenVideo.click({ position: { x: 20, y: 100 } });
  await tapScreen();
  await expect(dock).toHaveAttribute("data-visible", "false");
  await tapScreen();
  await expect(dock).toHaveAttribute("data-visible", "true");
  await page.clock.fastForward(2500);
  await expect(dock).toHaveAttribute("data-visible", "true");
  await page.clock.fastForward(600);
  await expect(dock).toHaveAttribute("data-visible", "false");
  await expect(dock).toBeHidden();
  expect(await fullscreenVideo.boundingBox()).toEqual(videoBounds);
  await tapScreen();
  await expect(dock).toHaveAttribute("data-visible", "true");
  expect(await fullscreenVideo.boundingBox()).toEqual(videoBounds);
  await dock.getByRole("button", { name: "Pause video" }).click();
  await expect(fullscreenVideo).toHaveJSProperty("paused", true);
  await page.clock.fastForward(3100);
  await expect(dock).toBeVisible();
  await fullscreenVideo.evaluate(async (element: HTMLVideoElement) => {
    if (element.currentTime >= 1) return;
    const reachedOneSecond = new Promise<void>((resolve) => {
      const pauseAtOneSecond = () => {
        if (element.currentTime < 1) return;
        element.removeEventListener("timeupdate", pauseAtOneSecond);
        element.pause();
        resolve();
      };
      element.addEventListener("timeupdate", pauseAtOneSecond);
    });
    await element.play();
    await reachedOneSecond;
  });
  const counter = dock.locator(".mobile-video-player__time > .sr-only");
  await expect(counter).toHaveText(/^0:01/);
  const dockBounds = await dock.boundingBox();
  await dock.evaluate((element) => {
    element.setAttribute("data-test-dock", "original");
    const observer = new MutationObserver(() => {
      if (!element.hasAttribute("data-resetting-seek")) return;
      element.setAttribute("data-test-reset", "animated");
      observer.disconnect();
    });
    observer.observe(element, { attributes: true, attributeFilter: ["data-resetting-seek"] });
  });
  const stageY = videoBounds!.y + videoBounds!.height / 2;
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: videoBounds!.x + videoBounds!.width * 0.9, y: stageY }],
  });
  for (const fraction of [0.75, 0.6, 0.45, 0.25, 0.1]) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ x: videoBounds!.x + videoBounds!.width * fraction, y: stageY }],
    });
    await page.waitForTimeout(30);
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(fullscreenVideo).toHaveAttribute("src", /\/next-clip\/file/);
  await expect(fullscreenVideo).toHaveJSProperty("paused", false);
  await expect(counter).toHaveText(/^0:00/);
  await expect(dock).toHaveAttribute("data-test-reset", "animated");
  await expect(dock).toHaveAttribute("data-test-dock", "original");
  expect(await dock.boundingBox()).toEqual(dockBounds);
  await expect(fullscreenVideo).toHaveJSProperty("volume", 0.99);
  await dialog.getByRole("button", { name: "Close media preview" }).click();
  await expect(dialog).toHaveCount(0);
  await openVideo.click();
  await expect(fullscreenVideo).toHaveJSProperty("volume", 1);
  await dialog.getByRole("button", { name: "Close media preview" }).click();
  await expect(dialog).toHaveCount(0);
});

test("notification round trip keeps the Album date and loaded frame steady", async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 796 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.clock.setFixedTime(new Date(2026, 10, 27, 12));
  const selectedDate = "2026-11-22";
  const album = { id: "weekend", name: "Weekend", owner: { id: "u1", username: "viewer" },
    createdAt: new Date().toISOString(), albumDate: selectedDate, isPublic: false, mediaCount: 1, previewMediaId: "weekend-cover" };
  await page.route("**/api/library/album/page*", route => route.fulfill({ json: { items: [album], hasMore: false } }));
  await page.route(/\/weekend-cover\/file\?/, route => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#406b93"/></svg>',
  }));
  await page.goto(`/album?date=${selectedDate}`);
  const frame = page.locator('.album-date-view__queue [data-album-index="0"]');
  const cover = frame.locator('img[src*="weekend-cover"]');
  await expect(cover).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-date-push-exit]")).toHaveCount(0);
  const bounds = await frame.boundingBox();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.locator(".mobile-shell-header__title-position")).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(`/album?date=${selectedDate}`);
  await expect(cover).toHaveCSS("transition-duration", "0s");
  await expect(cover).toHaveCSS("opacity", "1");
  expect(await frame.boundingBox()).toEqual(bounds);
});

test("album list and detail share the header title and have no route overlay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  const item = {
    id: "weekend", name: "Weekend", owner: { id: "u1", username: "viewer" },
    createdAt: new Date().toISOString(), isPublic: false, mediaCount: 0,
  };
  await page.route("**/api/library/album/page*", route => route.fulfill({ json: { items: [item], hasMore: false } }));
  await page.route("**/api/library/album/weekend", route => route.fulfill({ json: item }));
  await page.route("**/api/library/album/weekend/media?*", route => route.fulfill({ json: { items: [], offset: 0, total: 0 } }));
  await page.goto("/album");
  const header = page.getByRole("banner");
  const title = header.locator(".mobile-page-title");
  await expect(title.locator(".sr-only")).toHaveText("Album");
  await expect(header.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  const overlay = page.locator(".mobile-page-body > .mobile-page-loading");
  await expect(overlay).toHaveCount(0);
  await title.evaluate((element) => { element.dataset.sharedTitle = "true"; });
  await expect(title).toHaveCSS("background-image", "none");
  await page.evaluate(() => {
    const selector = ".mobile-page-loading";
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) {
            document.body.dataset.albumOverlayShown = "true";
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const moduleResponse = holdResponse();
  let moduleRequested = false;
  await page.route("**/gallery/MobileAlbumPage.tsx*", async (route) => {
    moduleRequested = true;
    await moduleResponse.pending;
    await route.continue();
  });
  try {
    await page.getByRole("link", { name: "Open album Weekend" }).click();
    await expect.poll(() => moduleRequested).toBe(true);
    await expect(page).toHaveURL(/\/album$/);
    await expect(overlay).toHaveCount(0);
    await expect(title).toBeVisible();
  } finally {
    moduleResponse.release();
  }
  await expect(page).toHaveURL(/\/album\/weekend$/);
  await expect(page.getByRole("heading", { name: /Weekend/ })).toBeVisible();
  await expect(title).toHaveAttribute("data-shared-title", "true");
  await expect(page.locator("body")).not.toHaveAttribute("data-album-overlay-shown");
  await expect(header.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await header.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/album$/);
  await expect(header.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  await expect(title).toHaveAttribute("data-shared-title", "true");
  await expect(overlay).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute("data-album-overlay-shown");
});

test("changing tabs abandons the pending component load", async ({ page }) => {
  const moduleResponse = holdResponse();
  let albumRequests = 0;
  await page.route("**/gallery/MobileAlbumsPage.tsx*", async (route) => {
    await moduleResponse.pending;
    await route.continue();
  });
  await page.route("**/api/library/album/page*", (route) => {
    albumRequests++;
    return route.fulfill({ json: { items: [], hasMore: false } });
  });
  try {
    await page.goto("/");
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    await navigation.getByRole("link", { name: "Album" }).click();
    await expect(navigation).toHaveAttribute("data-item", "album");
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);

    await navigation.getByRole("link", { name: "User" }).click();
    await expect(page).toHaveURL(/\/user$/);
    await expect(navigation).toHaveAttribute("data-item", "user");
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
    moduleResponse.release();
    await expect(page.getByRole("button", { name: "Search users" })).toBeVisible();
    expect(albumRequests).toBe(0);
  } finally {
    moduleResponse.release();
  }
});

test("fast page data skips the loading placeholder", async ({ page }) => {
  await page.addInitScript(() => {
    const selector = ".mobile-content-placeholder[data-layout='users']";
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) {
            document.documentElement.setAttribute("data-placeholder-shown", "true");
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto("/user");
  await expect(page.getByText("No users yet", { exact: true })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-placeholder-shown");
});

for (const [path, endpoint, layout, empty, data] of [
  ["/user", "**/api/user", "users", "No users yet", []],
  ["/location/saved", "**/api/place/saved/page?*", "rows", "No saved places yet", { items: [], page: 1, limit: 30, total: 0 }],
  ["/location/history", "**/api/place/history/page?*", "rows", "No visits yet", { items: [], page: 1, limit: 30, total: 0 }],
] as const) {
  test(`${path} shows its own placeholders while data is pending`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
    const response = holdResponse();
    await page.route(endpoint, async (route) => {
      await response.pending;
      await route.fulfill({ json: data });
    });

    try {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      const placeholder = page.locator(`.mobile-content-placeholder[data-layout="${layout}"]`);
      await expect(placeholder).toBeVisible();
      const bar = placeholder.locator(".mobile-content-placeholder__lines > span").first();
      await expect(bar).toHaveCSS("animation-name", "loading-holder-fill");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(bar).toBeVisible();
      await expect(bar).toHaveCSS("animation-name", "none");
      await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      response.release();
      await expect(placeholder).toHaveCount(0);
      await expect(page.getByText(empty, { exact: true })).toBeVisible();
    } finally {
      response.release();
    }
  });
}

test("mobile navigation respects system reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Album" }).click();
  await expect(page.getByRole("heading", { name: "Album", exact: true })).toBeVisible();
  await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
  await expect(page.locator(".mobile-menu-bar__indicator")).toHaveCSS("transition-duration", "0s");
});

test("the Album list uses the Home tab while data is still loading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let releaseGallery!: () => void;
  const galleryResponse = new Promise<void>((resolve) => { releaseGallery = resolve; });
  await page.route("**/api/library/album/page*", async (route) => {
    await galleryResponse;
    await route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 5, hasMore: false } });
  });

  await page.goto("/");
  const navigation = page.locator(".mobile-menu-bar");
  const home = navigation.getByRole("link", { name: "Home" });
  await navigation.getByRole("link", { name: "Album" }).click();
  try {
    await expect(page.locator(".mobile-albums-page .album-date-card--placeholder")).toHaveCount(2);
    await expect(navigation).toBeVisible();
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    await home.click();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    releaseGallery();
  }
  await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
  await home.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(home).toHaveAttribute("aria-current", "page");
});

for (const colorScheme of ["light", "dark"] as const) {
test(`Album navigation and the right Add button work in ${colorScheme} mode`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("shinigacim.animations-enabled", "true"));
  await page.goto("/");
  const nav = page.locator(".mobile-menu-bar");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  const center = page.locator(".mobile-menu-bar__add");
  await expect.poll(() => nav.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)).toBe(16);
  await expect.poll(() => center.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)).toBe(16);
  const shadow = colorScheme === "dark"
    ? /rgba\(0, 0, 0, 0\.12\).*rgba\(0, 0, 0, 0\.24\)/
    : /rgba\(0, 0, 0, 0\.1\).*rgba\(0, 0, 0, 0\.2\)/;
  await expect(center).toHaveCSS("border-top-width", "0px");
  await expect(center).toHaveCSS("box-shadow", shadow);
  await expect(center).toHaveCSS("opacity", "1");
  await center.evaluate((button) => {
    Reflect.set(window, "originalMenuCenter", button);
  });
  const hasOriginalButton = () => center.evaluate((button) => Reflect.get(window, "originalMenuCenter") === button);
  await nav.getByRole("link", { name: "Album" }).click();
  await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
  const create = page.getByRole("button", { name: "Add album", exact: true });
  await expect(create).toBeVisible();
  await expect(create).toHaveCSS("transform", "none");
  await expect(create).toHaveCSS("opacity", "1");
  expect(await hasOriginalButton()).toBe(true);
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Album" })).toHaveAttribute("aria-current", "page");
  await expect(create).toHaveCSS("border-radius", "50%");
  await expect(create).toHaveCSS("border-top-width", "0px");
  await expect.poll(() => create.evaluate((button) => getComputedStyle(button.parentElement!, "::after").boxShadow)).toMatch(shadow);
  await expect(create).toHaveText("");
  const foreground = colorScheme === "dark" ? "rgb(245, 245, 245)" : "rgb(34, 34, 34)";
  const label = colorScheme === "dark" ? "rgb(28, 28, 28)" : "rgb(234, 231, 227)";
  const title = page.getByRole("banner").locator(".mobile-page-title");
  await expect(title).toHaveCSS("color", foreground);
  await expect(title).toHaveCSS("background-image", "none");
  await expect(create).toHaveCSS("background-color", foreground);
  await expect(create).toHaveCSS("color", label);
  await expect(create).toHaveCSS("background-image", "none");
  await expect(create).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(create).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const back = page.getByRole("button", { name: "Back", exact: true });
  await expect(back).toHaveCount(0);
  await create.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "New album" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(create).toBeFocused();
  await nav.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(nav).toBeVisible();
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  expect(await hasOriginalButton()).toBe(true);
  await page.goto("/album");
  await nav.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
});
}

test("the Home item returns Home after opening More pages and Album", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const more = page.getByRole("button", { name: "More", exact: true });
  const menu = page.getByRole("dialog", { name: "More" });
  const back = page.getByRole("button", { name: "Back", exact: true });

  for (const [label, path] of [["Settings", "/setting"], ["User profile", "/profile"]]) {
    await more.click();
    await menu.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(back).toBeVisible();
  }

  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("link", { name: "Album" }).click();
  await expect(page).toHaveURL(/\/album$/);
  await expect(back).toHaveCount(0);
  await navigation.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("main", { name: "Home" })).toBeEmpty();
  await expect(menu).not.toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/album$/);
});

test("the Place header pill and its circular avatar have no border", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [colorScheme, fill] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 28, 28)"]] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/location");
    const header = page.getByRole("banner");
    const pill = header.locator(".mobile-shell-header__title-position");
    await expect(pill.getByRole("heading", { name: "Place" })).toBeVisible();
    await expect(pill).toHaveCSS("background-color", fill);
    await expect(pill).toHaveCSS("border-top-width", "0px");
    await expect(pill).toHaveCSS("box-shadow", "none");
    const avatar = pill.locator(".mobile-shell-header__avatar");
    await expect(avatar).toHaveCSS("border-top-width", "0px");
    await expect(avatar).toHaveCSS("border-radius", "50%");
    const more = header.getByRole("button", { name: "More", exact: true });
    await expect(more).toHaveCSS("background-color", fill);
    expect((await pill.boundingBox())!.height).toBe((await more.boundingBox())!.height);
  }
});

test("avatar edge does not show through the incoming Back button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-mobile-theme", "dark");
    Object.defineProperty(document, "startViewTransition", { value: undefined });
    document.addEventListener("transitionstart", (event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(".mobile-shell-header__back")
        || event.propertyName !== "opacity") return;
      const animation = event.target.getAnimations().find((item) =>
        item instanceof CSSTransition && item.transitionProperty === "opacity");
      if (animation) {
        animation.pause();
        animation.currentTime = 50;
      }
    });
  });
  await page.goto("/");
  const avatar = page.locator(".mobile-shell-header__avatar");
  const leading = page.locator(".mobile-shell-header__leading");
  const labels = page.locator(".mobile-shell-header__labels");
  const avatarTitleX = (await labels.boundingBox())!.x;
  expect(avatarTitleX - ((await leading.boundingBox())!.x + (await leading.boundingBox())!.width)).toBeCloseTo(8);
  expect((await leading.boundingBox())!.width).toBe(45);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Settings", exact: true }).click();
  const back = page.locator(".mobile-shell-header__back");
  await expect.poll(() => back.evaluate((element) => element.getAnimations().some((animation) =>
    animation.playState === "paused"))).toBe(true);
  expect((await labels.boundingBox())!.x).toBeCloseTo(avatarTitleX);
  const opacity = Number(await back.evaluate((element) => getComputedStyle(element).opacity));
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
  const bounds = (await avatar.boundingBox())!;
  const screenshot = await page.screenshot();
  const pixel = await page.evaluate(async ({ data, x, y }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(x, y, 1, 1).data);
  }, { data: screenshot.toString("base64"), x: Math.floor(bounds.x + 1), y: Math.floor(bounds.y + bounds.height / 2) });
  expect(Math.max(...pixel.slice(0, 3))).toBeLessThan(45);
  await back.click();
  await expect(avatar).toHaveCSS("clip-path", "none");
  await expect(avatar).toHaveCSS("border-top-width", "0px");
});

for (const preference of ["enabled", "disabled", "reduced"] as const) {
  test(`album detail header returns to Album with motion ${preference}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date("2026-01-03T12:00:00Z"));
    await page.emulateMedia({ reducedMotion: preference === "reduced" ? "reduce" : "no-preference" });
    await page.addInitScript((enabled) => {
      localStorage.setItem("shinigacim.animations-enabled", String(enabled));
      const steps: string[] = [];
      Reflect.set(window, "albumHeaderSteps", steps);
      document.addEventListener("transitionstart", ({ target, propertyName }) => {
        if (!(target instanceof Element)) return;
        if (propertyName !== "opacity" || getComputedStyle(target).zIndex !== "2") return;
        const outgoing = target.parentElement?.querySelector(".mobile-shell-header__avatar, .mobile-shell-header__back");
        if (target.matches(".mobile-shell-header__back") && outgoing && getComputedStyle(outgoing).opacity === "1") steps.push("back");
        const outgoingBack = target.parentElement?.querySelector(".mobile-shell-header__back");
        if (target.matches(".mobile-shell-header__avatar") && outgoingBack && getComputedStyle(outgoingBack).opacity === "1") steps.push("avatar");
      });
    }, preference !== "disabled");
    const album = {
      id: "album-test", name: "Weekend", createdAt: "2026-01-03T12:00:00", isPublic: false,
      mediaCount: 0, owner: { id: "u1", username: "viewer" },
    };
    await page.route("**/api/library/album/page*", (route) => route.fulfill({ json: { items: [album], hasMore: false } }));
    await page.route("**/api/library/album/album-test", (route) => route.fulfill({ json: album }));

    await page.goto("/album");
    const header = page.getByRole("banner");
    const back = header.getByRole("button", { name: "Back", exact: true });
    const title = header.locator(".mobile-header__title");
    const avatar = header.locator(".mobile-shell-header__avatar");
    const steps = () => page.evaluate((): string[] => Reflect.get(window, "albumHeaderSteps"));
    await expect(back).toHaveCount(0);
    const listX = (await title.boundingBox())!.x;
    await page.evaluate(() => { Reflect.get(window, "albumHeaderSteps").length = 0; });
    await page.getByRole("link", { name: "Open album Weekend" }).click();
    await expect(page).toHaveURL(/\/album\/album-test$/);
    await expect(page.locator(".mobile-page-loading")).toHaveCount(0);
    await expect(back).toHaveCSS("opacity", "1");
    await expect(back).toHaveCSS("z-index", "2");
    expect((await avatar.boundingBox())!.x).toBeCloseTo((await back.boundingBox())!.x, 0);
    await expect(avatar).toHaveCSS("visibility", "hidden");
    expect((await title.boundingBox())!.x).toBeCloseTo(listX, 0);
    if (preference === "enabled") {
      await expect.poll(steps).toEqual(["back"]);
    } else {
      expect(await steps()).toEqual([]);
    }
    await expect(page.locator(".page-action-bar .gallery-selection-bar")).toHaveCount(0);
    const addMedia = page.getByRole("button", { name: "Add media", exact: true });
    await expect(addMedia).toBeVisible();
    await expect(addMedia).toHaveCSS("height", "40px");
    await expect.poll(() => addMedia.evaluate((button) => window.innerHeight - button.getBoundingClientRect().bottom)).toBe(16);
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);

    await back.click();
    await expect(page).toHaveURL(/\/album$/);
    await expect(back).toHaveCount(0);
    await expect(avatar).toHaveCSS("opacity", "1");
    await expect(avatar).toHaveCSS("z-index", "2");
    expect((await title.boundingBox())!.x).toBeCloseTo(listX, 0);
    await expect(page.locator(".mobile-menu-bar")).toBeVisible();
    const create = page.getByRole("button", { name: "Add album", exact: true });
    await expect(create).toBeEnabled();
    if (preference !== "enabled") {
      await expect(page.locator(".mobile-menu-bar")).toHaveCSS("transition-duration", "0s");
    } else {
      await expect.poll(steps).toEqual(["back", "avatar"]);
    }

    if (preference === "reduced") {
      await page.goto("/album/album-test");
      await expect(back).toBeDisabled();
      await expect(page).toHaveURL(/\/album\/album-test$/);
    }
  });
}

test("More pages follow history and disable Back on direct entry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/setting");

  const back = page.getByRole("button", { name: "Back", exact: true });
  await expect(back).toBeDisabled();
  const more = page.getByRole("button", { name: "More", exact: true });
  const menu = page.getByRole("dialog", { name: "More" });
  await more.click();
  await expect(menu.getByRole("link", { name: "Upload", exact: true })).toHaveCount(0);
  await expect(page.locator(".mobile-header__title")).toHaveCSS("font-size", "15.75px");
  await menu.getByRole("link", { name: "User profile", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.locator(".mobile-header__title")).toHaveCSS("font-size", "15.75px");
  await back.click();
  await expect(page).toHaveURL(/\/setting$/);
  await expect(back).toBeDisabled();
  await page.goto("/upload");
  await expect(page).toHaveURL("/");
});
