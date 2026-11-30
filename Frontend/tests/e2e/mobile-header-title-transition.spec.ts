import { expect, test, type Page } from "@playwright/test";

const viewer = { id: "viewer", username: "viewer", role: "admin", status: "active", createdAt: "" };
const ownedAlbum = {
  id: "first", name: "First album", albumDate: "2025-11-29", createdAt: "2025-11-29T12:00:00Z",
  owner: viewer,
  isPublic: false, previewMediaId: null, mediaCount: 0,
};

async function mockMobile(page: Page, reducedMotion: "no-preference" | "reduce", album?: typeof ownedAlbum, motionEnabled = true, user = viewer) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion });
  await page.addInitScript(({ user, motionEnabled }) => {
    localStorage.setItem("shinigacim.animations-enabled", String(motionEnabled));
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user,
      accessToken: "test",
      refreshToken: "test",
    }, version: 0 }));
  }, { user, motionEnabled });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/user/me") return route.fulfill({ json: user });
    if (path === "/api/library/album/page") return route.fulfill({ json: { items: album ? [album] : [], hasMore: false } });
    if (album && path === `/api/library/album/${album.id}`) return route.fulfill({ json: album });
    if (path === "/api/place/home-location") return route.fulfill({ json: null });
    if (path === "/api/place/saved/page") return route.fulfill({ json: { items: [], page: 1, limit: 20, total: 0 } });
    return route.fulfill({ json: [] });
  });
  await page.route("**/hubs/**", (route) => route.abort());
}

async function openAlbum(page: Page, reducedMotion: "no-preference" | "reduce") {
  await mockMobile(page, reducedMotion);
  await page.goto("/album");
  if (reducedMotion === "reduce") {
    await expect(page.locator(".mobile-page-title")).toHaveText("Album");
  } else {
    await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("Album");
  }
}

test("the Home and Album title pill resizes without moving the avatar or header actions", async ({ page }) => {
  await mockMobile(page, "no-preference");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const header = page.locator(".mobile-shell-header");
  const measure = () => header.evaluate((element) => {
    const bounds = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
    return {
      width: bounds(".mobile-shell-header__title-position").width,
      avatar: bounds(".mobile-shell-header__avatar").x,
      actions: [...element.querySelectorAll(".mobile-shell-header__actions > button")]
        .map((button) => button.getBoundingClientRect().x),
    };
  });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  const home = await measure();
  for (const destination of ["Album", "Home"]) {
    const before = await measure();
    const during = header.evaluate((element) => new Promise<number[]>((resolve) => {
      const slot = element.querySelector("#mobile-header-search-action")!;
      const pill = element.querySelector(".mobile-shell-header__title-position")!;
      const widths: number[] = [];
      let frame = 0;
      const sample = () => {
        widths.push(pill.getBoundingClientRect().width);
        frame = requestAnimationFrame(sample);
      };
      slot.addEventListener("transitionrun", sample, { once: true });
      slot.addEventListener("transitionend", () => {
        cancelAnimationFrame(frame);
        resolve(widths);
      }, { once: true });
    }));
    await nav.getByRole("link", { name: destination }).click();
    const widths = await during;
    const after = await measure();
    expect(destination === "Album" ? before.width - after.width : after.width - before.width).toBeGreaterThan(40);
    const min = Math.min(before.width, after.width);
    const max = Math.max(before.width, after.width);
    expect(widths.some((width) => width > min + 4 && width < max - 4)).toBe(true);
    expect(after.avatar).toBe(home.avatar);
    expect(after.actions).toEqual(home.actions);
  }
  expect((await measure()).width).toBe(home.width);
});

for (const preference of ["reduced", "disabled"] as const) {
  test(`the Home and Album title pill resizes immediately with motion ${preference}`, async ({ page }) => {
    await mockMobile(page, preference === "reduced" ? "reduce" : "no-preference", undefined, preference !== "disabled");
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const searchSlot = page.locator("#mobile-header-search-action");
    await expect(searchSlot).toHaveCSS("inline-size", "0px");
    await nav.getByRole("link", { name: "Album" }).click();
    await expect(searchSlot.getByRole("button", { name: "Search albums" })).toBeVisible();
    await expect(searchSlot).toHaveCSS("transition-duration", "0s");
    await nav.getByRole("link", { name: "Home" }).click();
    await expect(searchSlot).toHaveCSS("inline-size", "0px");
    await expect(searchSlot).toHaveCSS("transition-duration", "0s");
  });
}

test("an active non-owner can add media to an album with a legacy visibility flag", async ({ page }) => {
  const album = { ...ownedAlbum, owner: { ...viewer, id: "other", username: "Sam" } };
  await mockMobile(page, "reduce", album);
  await page.goto(`/album/${album.id}`);
  await expect(page.locator(".mobile-album-detail__byline")).toHaveText("Hanoi, Vietnam");
  const addMedia = page.getByRole("button", { name: "Add media", exact: true });
  await expect(addMedia).toBeVisible();
  const picker = page.waitForEvent("filechooser");
  await addMedia.click();
  expect((await picker).isMultiple()).toBe(true);
});

test("notification fade keeps the dated album heading still", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const heading = document.querySelector<HTMLElement>(".mobile-album-date-heading[data-visible]");
      if (heading) {
        const slot = heading.closest<HTMLElement>(".mobile-bottom-slot")!;
        document.documentElement.dataset.notificationSourceLayers = JSON.stringify([
          getComputedStyle(heading).viewTransitionName,
          getComputedStyle(slot).viewTransitionName,
          getComputedStyle(slot.querySelector<HTMLElement>("[data-mobile-menu-action]")!).viewTransitionName,
        ]);
      }
      return start(update);
    };
  });
  await page.goto("/album?date=2025-11-29");
  const heading = page.locator(".mobile-album-date-heading[data-visible]");
  await expect(heading).toBeVisible();
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025");
  await page.waitForTimeout(1000);
  const bounds = await heading.boundingBox();
  await samplePageFade(page, "new");
  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.locator("html")).toHaveAttribute("data-notification-source-layers", '["none","none","none"]');
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
  await samplePageFade(page, "old");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
  await expect(heading).toBeVisible();
  expect(await heading.boundingBox()).toEqual(bounds);
  expect(await heading.evaluate((element) => element.getAnimations().some((animation) =>
    animation.effect instanceof KeyframeEffect && animation.effect.getKeyframes().some((frame) =>
      typeof frame.transform === "string" && frame.transform.includes("translateY"))))).toBe(false);
  await expect(page.locator(".mobile-shell")).not.toHaveAttribute("data-page-fade");
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025");
});

test("dated album notification round trip works with reduced motion", async ({ page }) => {
  await mockMobile(page, "reduce", ownedAlbum);
  await page.goto("/album?date=2025-11-29");
  await expect(page.locator(".mobile-album-date-heading[data-visible]")).toBeVisible();
  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.locator(".mobile-shell")).not.toHaveAttribute("data-page-fade");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator(".mobile-album-date-heading[data-visible]")).toBeVisible();
  await expect(page.locator(".mobile-page-title")).toHaveText("29, Nov 2025");
});

test("page titles crossfade with the incoming fade starting halfway through the outgoing fade", async ({ page }) => {
  await openAlbum(page, "no-preference");
  await page.evaluate(() => {
    const samples: Array<{ elapsed: number; incomingOpacity: number; outgoingOpacity: number; transform: string; incoming: string; outgoing: string }> = [];
    (window as Window & { titleSwapSamples?: typeof samples }).titleSwapSamples = samples;
    let started: number | undefined;
    const sample = () => {
      const title = document.querySelector<HTMLElement>(".mobile-page-title");
      const incoming = title?.querySelector<HTMLElement>('[data-slot="swapping-text-in"]');
      const outgoing = title?.querySelector<HTMLElement>('[data-slot="swapping-text-out"]');
      if (title?.querySelector(".sr-only")?.textContent === "Place") {
        started ??= performance.now();
        if (incoming && outgoing) {
          const incomingStyle = getComputedStyle(incoming);
          samples.push({ elapsed: performance.now() - started, incomingOpacity: Number(incomingStyle.opacity),
            outgoingOpacity: Number(getComputedStyle(outgoing).opacity), transform: incomingStyle.transform,
            incoming: incoming.textContent ?? "", outgoing: outgoing.textContent ?? "" });
        }
      }
      if (started === undefined || performance.now() - started < 650) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Place" }).click();
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("Place");
  await page.waitForTimeout(700);
  const samples = await page.evaluate(() => (window as Window & {
    titleSwapSamples?: Array<{ elapsed: number; incomingOpacity: number; outgoingOpacity: number; transform: string; incoming: string; outgoing: string }>;
  }).titleSwapSamples ?? []);
  expect(samples.length, JSON.stringify(samples)).toBeGreaterThan(2);
  expect(samples.every((sample) => sample.incoming === "Place" && sample.outgoing === "Album")).toBe(true);
  expect(samples[0].incomingOpacity).toBe(0);
  expect(samples.every((sample) => sample.transform === "none")).toBe(true);
  expect(samples.some((sample) => sample.elapsed >= 60 && sample.elapsed < 100
    && sample.outgoingOpacity < 1 && sample.incomingOpacity === 0)).toBe(true);
  const fadeInStart = samples.find((sample) => sample.incomingOpacity > 0.001);
  expect(fadeInStart?.elapsed).toBeGreaterThanOrEqual(80);
  expect(fadeInStart?.elapsed).toBeLessThan(160);
  expect(samples.some((sample) => sample.elapsed >= 125 && sample.elapsed < 250
    && sample.outgoingOpacity > 0.01 && sample.incomingOpacity > 0.01)).toBe(true);
  expect(samples.at(-1)!.incomingOpacity).toBeCloseTo(1, 2);
});

test("album date and detail headers keep the same title and subtitle spacing", async ({ page }) => {
  await mockMobile(page, "reduce", ownedAlbum);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/album?date=2025-11-29");
    const header = page.locator(".mobile-shell-header__labels");
    const measure = () => header.evaluate((labels) => {
      const bounds = labels.getBoundingClientRect();
      return [".mobile-header__title", ".mobile-shell-header__support-content"].map((selector) => {
        const element = labels.querySelector(selector)!;
        const rect = element.getBoundingClientRect();
        return { x: rect.x - bounds.x, y: rect.y - bounds.y, lineHeight: getComputedStyle(element).lineHeight };
      });
    });
    const date = await measure();
    await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(header.locator(".mobile-album-detail__byline")).toHaveText("Hanoi, Vietnam");
    expect(await measure()).toEqual(date);
  }
});

for (const preference of ["reduced", "disabled"] as const) {
  test(`page title swaps immediately with motion ${preference}`, async ({ page }) => {
    await mockMobile(page, preference === "reduced" ? "reduce" : "no-preference", undefined, preference !== "disabled");
    await page.goto("/album");
    await expect(page.locator(".mobile-page-title")).toHaveText("Album");
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Place" }).click();
    const title = page.locator(".mobile-page-title");
    await expect(title).toHaveText("Place");
    await expect(title.locator('[data-slot="swapping-text-in"], [data-slot="swapping-text-out"]')).toHaveCount(0);
  });
}

test("rapid page changes settle on the latest header title", async ({ page }) => {
  await openAlbum(page, "no-preference");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Place" }).click();
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("Place");
  await nav.getByRole("link", { name: "User" }).click();
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("User");
  await expect(page.locator('.mobile-page-title [data-slot="swapping-text-out"]')).toHaveCount(0);
  await expect(page.locator('.mobile-page-title [aria-hidden="true"]')).toHaveText("User");
});

for (const preference of ["enabled", "reduced", "disabled"] as const) {
  test(`album overview caption changes with motion ${preference}`, async ({ page }) => {
    await mockMobile(page, preference === "reduced" ? "reduce" : "no-preference", undefined, preference !== "disabled");
    const second = { ...ownedAlbum, id: "second", name: "Second album",
      owner: { ...viewer, username: "second owner" }, createdAt: "2025-11-28T12:00:00Z" };
    await page.route("**/api/library/album/page**", (route) =>
      route.fulfill({ json: { items: [ownedAlbum, second], hasMore: false } }));
    await page.goto("/album");
    const preview = page.getByRole("region", { name: "Album preview", exact: true });
    const active = preview.locator('.mobile-album-overview__cover[aria-hidden="false"]');
    const caption = preview.locator(".mobile-album-overview__caption");
    await expect(preview.locator(".mobile-album-overview__cover")).toHaveCount(2);
    const initial = await active.getAttribute("aria-label");
    const samples = preference === "enabled" ? page.evaluate(() => new Promise<Array<{
      elapsed: number; oldOpacity: number; newOpacity: number; oldText: string; newText: string;
    }>>((resolve) => {
      const values: Array<{ elapsed: number; oldOpacity: number; newOpacity: number; oldText: string; newText: string }> = [];
      const deadline = performance.now() + 5000;
      let started: number | undefined;
      const sample = () => {
        const old = document.querySelector<HTMLElement>('[data-slot="caption-text-out"]');
        const incoming = document.querySelector<HTMLElement>('[data-slot="caption-text-in"]');
        if (old && incoming) {
          started ??= performance.now();
          values.push({ elapsed: performance.now() - started, oldOpacity: Number(getComputedStyle(old).opacity),
            newOpacity: Number(getComputedStyle(incoming).opacity), oldText: old.textContent ?? "",
            newText: incoming.textContent ?? "" });
        }
        if ((started !== undefined && performance.now() - started > 500) || performance.now() > deadline) resolve(values);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    })) : undefined;
    await active.focus();
    await page.keyboard.press("ArrowRight");
    await expect(active).not.toHaveAttribute("aria-label", initial!);
    if (samples) {
      const frames = await samples;
      expect(frames.length).toBeGreaterThan(5);
      expect(frames.every((frame) => frame.oldText !== frame.newText)).toBe(true);
      expect(frames.some((frame) => frame.elapsed >= 60 && frame.elapsed < 100
        && frame.oldOpacity < 1 && frame.newOpacity === 0)).toBe(true);
      const fadeInStart = frames.find((frame) => frame.newOpacity > 0.001);
      expect(fadeInStart?.elapsed).toBeGreaterThanOrEqual(80);
      expect(fadeInStart?.elapsed).toBeLessThan(160);
      expect(frames.some((frame) => frame.oldOpacity > 0.01 && frame.newOpacity > 0.01)).toBe(true);
    }
    await expect(caption.locator('[data-slot="caption-text-out"]')).toHaveCount(0);
    const label = await active.getAttribute("aria-label");
    const currentText = await caption.innerText();
    expect(label).toContain(currentText.split("\n")[0]);
    await expect(caption.locator("time")).toHaveCount(1);
  });
}

test("album detail swaps whole header text in both directions", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  await page.goto("/album?date=2025-11-29");
  const title = page.locator(".mobile-page-title");
  await expect(title.locator(".sr-only")).toHaveText("29, Nov 2025");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page.locator(".mobile-shell-header__labels")).not.toHaveAttribute("data-album-pill");
    expect(await page.evaluate(() => document.documentElement.matches(":active-view-transition"))).toBe(false);
    await expect(title.locator(".sr-only")).toHaveText("First album");
    await expect(title.locator('[data-slot="swapping-text-in"]')).toHaveText("First album");
    await expect(page.locator('.mobile-shell-header__album-support [data-slot="support-text-in"]')).toHaveText("Hanoi, Vietnam");
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(title.locator(".sr-only")).toHaveText("29, Nov 2025");
    await expect(title.locator('[data-slot="swapping-text-in"]')).toHaveText("29, Nov 2025");
    await expect(page.getByRole("button", { name: "November 29, 2025", exact: true })).toBeVisible();
    await page.waitForTimeout(600);
  }
});

for (const { width, colorScheme } of [{ width: 390, colorScheme: "light" }, { width: 320, colorScheme: "dark" }] as const) {
test(`album support text, separators, and icons transition as one line at ${width}px in ${colorScheme}`, async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum, true, { ...viewer, username: "shinigami29499", role: "superadmin" });
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ colorScheme });
  await page.goto("/album?date=2025-11-29");
  await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025");
  await page.evaluate(() => document.fonts.ready);
  for (const direction of ["entry", "return"]) {
    const frames = page.evaluate(() => new Promise<Array<{
      oldText: string; newText: string; oldIcons: number; newIcons: number; x: number; elapsed: number;
      opacity: number; incomingOpacity: number; duplicateCount: number; left: number; top: number; offsets: number[];
    }>>((resolve) => {
      const values: Array<{ oldText: string; newText: string; oldIcons: number; newIcons: number;
        x: number; elapsed: number; opacity: number; incomingOpacity: number; duplicateCount: number; left: number; top: number; offsets: number[] }> = [];
      const deadline = performance.now() + 5000;
      let started: number | undefined;
      const sample = () => {
        const old = document.querySelector<HTMLElement>('[data-slot="support-text-out"]');
        const incoming = document.querySelector<HTMLElement>('[data-slot="support-text-in"]');
        if (old && incoming) {
          started ??= performance.now();
          const bounds = incoming.getBoundingClientRect();
          values.push({ oldText: old.textContent ?? "", newText: incoming.textContent ?? "",
            oldIcons: old.querySelectorAll("svg").length, newIcons: incoming.querySelectorAll("svg").length,
            x: new DOMMatrix(getComputedStyle(incoming).transform).m41, elapsed: performance.now() - started,
            opacity: Number(getComputedStyle(old).opacity),
            incomingOpacity: Number(getComputedStyle(incoming).opacity),
            left: bounds.left, top: bounds.top,
            duplicateCount: document.querySelectorAll(".mobile-shell-header__role, .mobile-shell-header__username, .mobile-shell-header__dot").length,
            offsets: Array.from(incoming.querySelectorAll<HTMLElement>(".mobile-shell-header__support-content > span"))
              .map((item) => item.getBoundingClientRect().x - bounds.x) });
        }
        if ((started !== undefined && performance.now() - started > 520) || performance.now() > deadline) resolve(values);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    if (direction === "entry") await page.getByRole("link", { name: "Open album First album" }).click();
    else await page.getByRole("button", { name: "Back", exact: true }).click();
    const values = await frames;
    expect(values.length, JSON.stringify(values)).toBeGreaterThan(5);
    expect(values.every((frame) => frame.oldText === (direction === "entry" ? "shinigami29499" : "Hanoi, Vietnam"))).toBe(true);
    expect(values.every((frame) => frame.newText === (direction === "entry" ? "Hanoi, Vietnam" : "shinigami29499"))).toBe(true);
    expect(values.every((frame) => frame.oldIcons === (direction === "entry" ? 0 : 1)
      && frame.newIcons === (direction === "entry" ? 1 : 0))).toBe(true);
    expect(values.every((frame) => Math.abs(frame.x) < 1)).toBe(true);
    expect(values.some((frame) => frame.elapsed >= 60 && frame.elapsed < 100
      && frame.opacity < 1 && frame.incomingOpacity === 0)).toBe(true);
    const fadeInStart = values.find((frame) => frame.incomingOpacity > 0.001);
    expect(fadeInStart?.elapsed).toBeGreaterThanOrEqual(80);
    expect(fadeInStart?.elapsed).toBeLessThan(160);
    expect(values.some((frame) => frame.opacity > 0.01 && frame.incomingOpacity > 0.01)).toBe(true);
    expect(values.at(-1)!.incomingOpacity).toBeCloseTo(1, 2);
    for (const frame of values) {
      expect(frame.duplicateCount).toBe(0);
      frame.offsets.forEach((offset, index) => expect(Math.abs(offset - values[0].offsets[index])).toBeLessThan(1));
    }
    await page.waitForTimeout(100);
    const layout = await page.locator(".mobile-shell-header__labels").evaluate((element) => ({
      duplicateCount: element.querySelectorAll(".mobile-shell-header__role, .mobile-shell-header__username, .mobile-shell-header__dot").length,
      parts: Array.from(element.querySelectorAll(".mobile-shell-header__support-content > span"), (part) => {
        const bounds = part.getBoundingClientRect();
        return { text: part.textContent, left: bounds.left, right: bounds.right, top: bounds.top };
      }),
    }));
    expect(layout.duplicateCount, JSON.stringify(layout)).toBe(0);
    const last = values.at(-1)!;
    expect(Math.abs(layout.parts[0].left - last.left - last.offsets[0])).toBeLessThan(1);
    expect(Math.abs(layout.parts[0].top - last.top)).toBeLessThan(1);
    for (let index = 1; index < layout.parts.length; index++) {
      expect(layout.parts[index].left, JSON.stringify(layout)).toBeGreaterThanOrEqual(layout.parts[index - 1].right);
    }
    const screenshot = test.info().outputPath(`${direction}-header.png`);
    await page.locator(".mobile-shell-header").screenshot({ path: screenshot });
    await test.info().attach(`${direction}-header`, { path: screenshot, contentType: "image/png" });
  }
});
}

for (const preference of ["reduced", "disabled"] as const) {
  test(`album support swaps immediately with motion ${preference}`, async ({ page }) => {
    await mockMobile(page, preference === "reduced" ? "reduce" : "no-preference", ownedAlbum, preference !== "disabled");
    await page.goto("/album?date=2025-11-29");
    await page.getByRole("link", { name: "Open album First album" }).click();
    const support = page.locator(".mobile-shell-header__album-support");
    await expect(support).toHaveText("Hanoi, Vietnam");
    await expect(support.locator("svg")).toHaveCount(1);
    for (const icon of await support.locator("svg").all()) {
      const fontSize = await icon.evaluate((element) => getComputedStyle(element).fontSize);
      await expect(icon).toHaveCSS("width", fontSize);
      await expect(icon).toHaveCSS("height", fontSize);
    }
    await expect(support.locator('[data-slot="support-text-in"], [data-slot="support-text-out"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(support).toHaveText("viewer·Admin");
    await expect(support.locator("svg")).toHaveCount(0);
  });
}

test("album position ring keeps the circle bounds during detail entry and return", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  const ring = page.locator(".mobile-menu-bar__album-ring");
  const sampleRing = () => ring.evaluate((element) => new Promise<Array<{ width: number; height: number; buttonWidth: number; buttonHeight: number }>>((resolve) => {
    const frames: Array<{ width: number; height: number; buttonWidth: number; buttonHeight: number }> = [];
    const started = performance.now();
    const sample = () => {
      const bounds = element.getBoundingClientRect();
      const button = element.closest("button")!.getBoundingClientRect();
      frames.push({ width: bounds.width, height: bounds.height, buttonWidth: button.width, buttonHeight: button.height });
      if (performance.now() - started < 600) requestAnimationFrame(sample);
      else resolve(frames);
    };
    sample();
  }));
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/album?date=2025-11-29");
    await expect(ring).toHaveCSS("opacity", "1");
    for (const direction of ["entry", "return"]) {
      const [frames] = await Promise.all([
        sampleRing(),
        direction === "entry"
          ? page.getByRole("link", { name: "Open album First album" }).click()
          : page.getByRole("button", { name: "Back", exact: true }).click(),
      ]);
      expect(frames.length).toBeGreaterThan(5);
      for (const frame of frames) {
        expect(Math.abs(frame.width - frame.buttonWidth), JSON.stringify({ direction, colorScheme, frame })).toBeLessThan(1);
        expect(Math.abs(frame.height - frame.buttonHeight), JSON.stringify({ direction, colorScheme, frame })).toBeLessThan(1);
      }
      await expect(ring).toHaveCSS("opacity", direction === "entry" ? "0" : "1");
    }
  }
});

test("date header follows a new date entry and retains its selected day after detail", async ({ page }) => {
  await mockMobile(page, "reduce", ownedAlbum);
  await page.goto("/album?date=2025-11-28");
  const title = page.locator(".mobile-page-title");
  await expect(title).toHaveText("28, Nov 2025");
  await page.evaluate(() => {
    history.pushState({ ...history.state, key: "date-29", idx: history.state.idx + 1 }, "", "/album?date=2025-11-29");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  await expect(title).toHaveText("29, Nov 2025");
  await expect(page.locator('.album-date-view__day[data-date="2025-11-29"]')).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(page).toHaveURL("/album/first");
  await expect(page.locator(".mobile-album-date-heading__text-clip")).toHaveCSS("opacity", "0");
  await expect(page.getByRole("button", { name: "Add media", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/album?date=2025-11-29");
  await expect(title).toHaveText("29, Nov 2025");
  await page.locator('.album-date-view__day[data-date="2025-11-28"]').click();
  await expect(title).toHaveText("28, Nov 2025");
  await page.getByRole("button", { name: "Search albums", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search albums" }).fill("First album");
  await page.locator(".mobile-album-overview__result").click();
  await expect(page).toHaveURL("/album?date=2025-11-29");
  await expect(title).toHaveText("29, Nov 2025");
  await expect(page.getByRole("link", { name: "Open album First album" })).toBeVisible();
});

test("Back starts the date header animation before the detail sheet finishes exiting", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  await page.goto("/album?date=2025-11-29");
  for (const control of ["Back", "Back to Albums"]) {
    await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page).toHaveURL("/album/first");
    await page.waitForTimeout(750);
    const sheet = page.locator(".mobile-album-detail__card");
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
    await page.getByRole("button", { name: control, exact: true }).click();
    await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025", { timeout: 150 });
    await expect(page).toHaveURL("/album/first");
    await expect(page.locator('.mobile-page-title [data-slot="swapping-text-out"]')).toBeVisible();
    await expect(page.locator(".mobile-shell-header__album-support")).toContainText("viewer");
    await sheet.evaluate((element) => {
      element.getAnimations().find((animation) =>
        !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition))!.finish();
    });
    await expect(page).toHaveURL("/album?date=2025-11-29");
    await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025");
  }
});

for (const source of ["/album/first", "/album?date=2025-11-29", "/album/?date=2025-11-29"]) {
  test(`detail return fades the old header during sheet exit from ${source}`, async ({ page }) => {
    await mockMobile(page, "no-preference", ownedAlbum);
    await page.goto(source);
    for (const control of ["Back", "Back to Albums"]) {
      if (source.includes("?") || control === "Back to Albums") {
        await page.getByRole("link", { name: "Open album First album" }).click();
      }
      await expect(page).toHaveURL("/album/first");
      await page.waitForTimeout(750);
      await page.evaluate(() => {
        const sheet = document.querySelector<HTMLElement>(".mobile-album-detail__card")!;
        const initialTop = sheet.getBoundingClientRect().top;
        const values: Array<{ elapsed: number; moving: boolean; title: string; opacity: number }> = [];
        (window as Window & { returnFrames?: typeof values }).returnFrames = values;
        const observer = new MutationObserver(() => {
          if (!sheet.hasAttribute("data-closing")) return;
          observer.disconnect();
          const started = performance.now();
          const sample = () => {
            const outgoing = document.querySelector<HTMLElement>('.mobile-page-title [data-slot="swapping-text-out"]');
            values.push({ elapsed: performance.now() - started,
              moving: sheet.isConnected && sheet.getBoundingClientRect().top > initialTop + 1,
              title: document.querySelector(".mobile-page-title .sr-only")?.textContent ?? "",
              opacity: outgoing ? Number(getComputedStyle(outgoing).opacity) : 0 });
            if (performance.now() - started < 500) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        observer.observe(sheet, { attributes: true, attributeFilter: ["data-closing"] });
      });
      await page.getByRole("button", { name: control, exact: true }).click();
      await page.waitForTimeout(550);
      const frames = await page.evaluate(() => (window as Window & {
        returnFrames?: Array<{ elapsed: number; moving: boolean; title: string; opacity: number }>;
      }).returnFrames ?? []);
      expect(frames.some((frame) => frame.elapsed < 80 && frame.moving
        && frame.title === "29, Nov 2025" && frame.opacity > 0.05), JSON.stringify(frames)).toBe(true);
      expect(frames.filter((frame) => frame.elapsed < 150 && frame.moving
        && frame.title === "29, Nov 2025" && frame.opacity > 0.05 && frame.opacity < 0.95).length,
      JSON.stringify(frames)).toBeGreaterThan(1);
      await expect(page.locator(".mobile-page-title .sr-only")).toHaveText("29, Nov 2025");
      await expect(page).toHaveURL(source === "/album/first" ? "/album?date=2025-11-29" : source);
    }
  });
}

for (const { viewTransitions, direct } of [{ viewTransitions: true, direct: true }]) {
  test(`album return slides both bottom controls horizontally without a ghost (view transitions ${viewTransitions ? "on" : "off"}, ${direct ? "direct detail" : "retained list"})`, async ({ page }) => {
    await mockMobile(page, "no-preference", ownedAlbum);
    await page.emulateMedia({ colorScheme: viewTransitions ? "light" : "dark" });
    if (!viewTransitions) await page.addInitScript(() => {
      Object.defineProperty(document, "startViewTransition", { value: undefined });
    });
    await page.goto(direct ? "/album/first" : "/album?date=2025-11-29");
    if (!direct) await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page).toHaveURL("/album/first");
    await page.waitForTimeout(500);
    const samples = page.evaluate(() => new Promise<Array<{
      elapsed: number; headingX: number; headingY: number; buttonX: number; buttonY: number;
      shadow: string; sharedAction: boolean; duration: string; easing: string;
    }>>((resolve) => {
      const frames: Array<{
        elapsed: number; headingX: number; headingY: number; buttonX: number; buttonY: number;
        shadow: string; sharedAction: boolean; duration: string; easing: string;
      }> = [];
      const deadline = performance.now() + 5000;
      let started: number | undefined;
      const sample = () => {
        const heading = document.querySelector<HTMLElement>(".mobile-album-date-heading[data-visible]");
        const button = document.querySelector<HTMLElement>(".mobile-menu-bar__add");
        if (location.pathname === "/album" && heading && button) {
          started ??= performance.now();
          const h = heading.getBoundingClientRect();
          const b = button.getBoundingClientRect();
          const slot = button.parentElement!;
          const buttonStyle = getComputedStyle(button);
          frames.push({ elapsed: performance.now() - started, headingX: h.x, headingY: h.y, buttonX: b.x, buttonY: b.y,
            shadow: getComputedStyle(slot, "::after").visibility,
            duration: buttonStyle.animationDuration, easing: buttonStyle.animationTimingFunction,
            sharedAction: document.getAnimations().some(({ effect }) =>
              effect instanceof KeyframeEffect && effect.pseudoElement === "::view-transition-group(mobile-menu-action)") });
        }
        if ((started !== undefined && performance.now() - started >= 850) || performance.now() >= deadline) resolve(frames);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    await page.getByRole("button", { name: "Back", exact: true }).click();
    const frames = await samples;
    expect(frames.length).toBeGreaterThan(10);
    const last = frames.at(-1)!;
    expect(frames.some((frame) => frame.headingX < last.headingX - 40)).toBe(true);
    expect(frames.some((frame) => frame.buttonX > last.buttonX + 20)).toBe(true);
    expect(Math.max(...frames.map((frame) => Math.abs(frame.headingY - last.headingY)))).toBeLessThan(1);
    expect(Math.max(...frames.map((frame) => Math.abs(frame.buttonY - last.buttonY)))).toBeLessThan(1);
    expect(frames.filter((frame) => frame.elapsed < 650).every((frame) => frame.shadow === "hidden")).toBe(true);
    expect(frames.some((frame) => frame.sharedAction)).toBe(false);
    expect(frames[0].duration).toBe("0.75s");
    expect(frames[0].easing).toBe("cubic-bezier(0.42, 0, 0.58, 1)");
    expect(frames.find((frame) => frame.elapsed >= 400)!.buttonX).toBeGreaterThan(last.buttonX + 1);
    await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeVisible();
  });
}

for (const { viewTransitions, owner } of [
  { viewTransitions: true, owner: true },
  { viewTransitions: false, owner: true },
  { viewTransitions: true, owner: false },
]) {
  test(`album footer keeps surfaces fixed and slides contents (${viewTransitions ? "view transition" : "no view transition"}, ${owner ? "owner" : "guest"})`, async ({ page }) => {
    const album = owner ? ownedAlbum : { ...ownedAlbum, isPublic: true, owner: { ...viewer, id: "other" } };
    await mockMobile(page, "no-preference", album);
    if (!viewTransitions) await page.addInitScript(() => {
      Object.defineProperty(document, "startViewTransition", { value: undefined });
    });
    await page.goto("/album?date=2025-11-29");
    const heading = page.locator(".mobile-album-date-heading[data-visible]");
    const add = page.locator(".mobile-menu-bar__add");
    await expect(heading).toBeVisible();
    await page.waitForTimeout(300);
    const beforeHeading = (await heading.boundingBox())!;
    const beforeAdd = (await add.boundingBox())!;

    const sample = () => page.evaluate(() => new Promise<Array<{
      phase: string; headingX: number; headingY: number; addX: number; addY: number;
      footerX: number; footerY: number; sheetY: number; headingTransform: string; contentTransform: string;
    }>>((resolve) => {
      const frames: Array<{
        phase: string; headingX: number; headingY: number; addX: number; addY: number;
        footerX: number; footerY: number; sheetY: number; headingTransform: string; contentTransform: string;
      }> = [];
      const deadline = performance.now() + 4000;
      let started: number | undefined;
      const tick = () => {
        const shell = document.querySelector<HTMLElement>(".mobile-shell");
        const heading = document.querySelector<HTMLElement>(".mobile-album-date-heading[data-visible]");
        const add = document.querySelector<HTMLElement>(".mobile-menu-bar__add");
        const footer = document.querySelector<HTMLElement>(".mobile-album-detail__footer[data-album-fixed]");
        const sheet = document.querySelector<HTMLElement>(".mobile-album-detail__card");
        const text = heading?.querySelector<HTMLElement>(".mobile-album-date-heading__text-clip");
        const content = footer?.querySelector<HTMLElement>(".mobile-album-detail__add-content");
        if (shell && heading && add && footer && sheet && text && content) {
          started ??= performance.now();
          const h = heading.getBoundingClientRect();
          const a = add.getBoundingClientRect();
          const f = footer.getBoundingClientRect();
          frames.push({ phase: shell.hasAttribute("data-album-return") ? "return" : "detail",
            headingX: h.x, headingY: h.y, addX: a.x, addY: a.y, footerX: f.x, footerY: f.y,
            sheetY: sheet.getBoundingClientRect().y,
            headingTransform: getComputedStyle(text).transform, contentTransform: getComputedStyle(content).transform });
        }
        if ((started !== undefined && performance.now() - started >= 400) || performance.now() >= deadline) resolve(frames);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));

    const entryFrames = sample();
    await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page).toHaveURL("/album/first");
    const entry = await entryFrames;
    expect(entry.length).toBeGreaterThan(3);
    expect(new Set(entry.map((frame) => frame.contentTransform)).size).toBeGreaterThan(1);
    expect(new Set(entry.map((frame) => frame.headingTransform)).size).toBeGreaterThan(1);
    for (const frame of entry) {
      expect(Math.abs(frame.headingX - beforeHeading.x)).toBeLessThan(1);
      expect(Math.abs(frame.headingY - beforeHeading.y)).toBeLessThan(1);
      expect(Math.abs(frame.addX - beforeAdd.x)).toBeLessThan(1);
      expect(Math.abs(frame.addY - beforeAdd.y)).toBeLessThan(1);
      expect(Math.abs(frame.footerY - beforeAdd.y)).toBeLessThan(1);
    }
    await expect(add).toHaveAccessibleName(/^Media filter:/);
    await page.waitForTimeout(350);

    const exitFrames = sample();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    const exit = (await exitFrames).filter((frame) => frame.phase === "return");
    expect(exit.length).toBeGreaterThan(2);
    expect(new Set(exit.map((frame) => frame.sheetY)).size).toBeGreaterThan(1);
    expect(new Set(exit.map((frame) => frame.headingTransform)).size).toBeGreaterThan(1);
    for (const frame of exit) {
      expect(Math.abs(frame.headingY - beforeHeading.y)).toBeLessThan(1);
      expect(Math.abs(frame.addY - beforeAdd.y)).toBeLessThan(1);
      expect(Math.abs(frame.footerY - beforeAdd.y)).toBeLessThan(1);
    }
    await expect(page).toHaveURL("/album?date=2025-11-29");
    await expect(page.getByRole("button", { name: "Add album", exact: true })).toBeVisible();
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`non-owner Add media expands the pill and remains readable in ${colorScheme}`, async ({ page }) => {
    const album = { ...ownedAlbum, isPublic: true, owner: { ...viewer, id: "other" } };
    await mockMobile(page, "no-preference", album);
    await page.emulateMedia({ colorScheme });
    await page.goto("/album?date=2025-11-29");
    const heading = page.locator(".mobile-album-date-heading[data-visible]");
    await expect(heading).toBeVisible();
    const originalWidth = (await heading.boundingBox())!.width;
    await page.evaluate(() => {
      const frames: Array<{ surface: number; button: number }> = [];
      (window as Window & { guestPillFrames?: typeof frames }).guestPillFrames = frames;
      const deadline = performance.now() + 10000;
      let started: number | undefined;
      const sample = () => {
        const surface = document.querySelector<HTMLElement>(".mobile-album-date-heading .album-date-card__heading");
        const button = document.querySelector<HTMLElement>(".mobile-album-detail__footer[data-album-fixed] .mobile-album-detail__add");
        if (surface && button) {
          started ??= performance.now();
          frames.push({ surface: surface.getBoundingClientRect().width, button: button.getBoundingClientRect().width });
        }
        if (performance.now() < deadline && (started === undefined || performance.now() - started < 400)) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.getByRole("link", { name: "Open album First album" }).click();
    const button = page.getByRole("button", { name: "Add media", exact: true });
    await expect(button).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit album", exact: true })).toHaveCount(0);
    await page.waitForTimeout(400);
    const result = await button.evaluate((element) => {
      const surface = document.querySelector<HTMLElement>(".mobile-album-date-heading .album-date-card__heading")!;
      const slot = document.querySelector<HTMLElement>(".mobile-bottom-slot")!;
      const label = element.querySelector<HTMLElement>(".mobile-album-detail__add-label [data-active]")!;
      const luminance = (color: string) => {
        const values = color.match(/[\d.]+/g)!.slice(0, 3).map((value) => {
          const channel = Number(value) / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
      };
      const foreground = luminance(getComputedStyle(label).color);
      const background = luminance(getComputedStyle(surface, "::after").backgroundColor);
      return {
        buttonWidth: element.getBoundingClientRect().width,
        surfaceWidth: surface.getBoundingClientRect().width,
        slotWidth: slot.getBoundingClientRect().width,
        opacity: getComputedStyle(label).opacity,
        contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      };
    });
    expect(result.buttonWidth).toBeGreaterThan(originalWidth + 60);
    expect(Math.abs(result.buttonWidth - result.slotWidth)).toBeLessThan(1);
    expect(Math.abs(result.surfaceWidth - result.buttonWidth)).toBeLessThan(1);
    expect(result.opacity).toBe("1");
    expect(result.contrast).toBeGreaterThanOrEqual(4.5);
    const frames = await page.evaluate(() => (window as Window & {
      guestPillFrames?: Array<{ surface: number; button: number }>;
    }).guestPillFrames ?? []);
    expect(frames.some((frame) => frame.surface > originalWidth + 5 && frame.surface < result.surfaceWidth - 5), JSON.stringify({ frames, originalWidth, result })).toBe(true);
    for (const frame of frames) expect(Math.abs(frame.surface - frame.button), JSON.stringify(frame)).toBeLessThan(3);
    const chooser = page.waitForEvent("filechooser");
    await button.click();
    await chooser;
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album?date=2025-11-29");
    await expect.poll(async () => (await heading.boundingBox())!.width).toBeCloseTo(originalWidth, 0);
  });
}

test("retained light-mode Gallery footer keeps its width while its surface wipes between white and black", async ({ page }) => {
  const album = { ...ownedAlbum, isPublic: true, owner: { ...viewer, id: "other" } };
  await mockMobile(page, "no-preference", album);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/album?date=2025-11-29");
  const heading = page.locator(".mobile-album-date-heading .album-date-card__heading");
  await expect(heading).toBeVisible();
  const initialWidth = (await heading.boundingBox())!.width;

  for (const direction of ["entry", "return"] as const) {
    const samples = page.evaluate((direction) => new Promise<Array<{
      width: number; mask: number; buttonFill: string; surfaceFill: string; incomingTransform: string; outgoingTransform: string;
    }>>((resolve) => {
      const frames: Array<{ width: number; mask: number; buttonFill: string; surfaceFill: string; incomingTransform: string; outgoingTransform: string }> = [];
      const deadline = performance.now() + 5000;
      let started: number | undefined;
      const sample = () => {
        const shell = document.querySelector<HTMLElement>(".mobile-shell");
        const surface = document.querySelector<HTMLElement>(".mobile-album-date-heading .album-date-card__heading");
        const button = document.querySelector<HTMLElement>(".mobile-album-detail__footer[data-album-fixed] .mobile-album-detail__add");
        const outgoing = document.querySelector<HTMLElement>(".mobile-album-date-heading__text-clip");
        const incoming = button?.querySelector<HTMLElement>(".mobile-album-detail__add-content");
        if (shell && surface && button && outgoing && incoming
          && (direction === "entry" ? shell.hasAttribute("data-album-detail") : shell.hasAttribute("data-album-return"))) {
          started ??= performance.now();
          frames.push({ width: surface.getBoundingClientRect().width,
            mask: parseFloat(getComputedStyle(surface, "::after").maskPosition),
            buttonFill: getComputedStyle(button).backgroundColor,
            surfaceFill: getComputedStyle(surface, "::after").backgroundColor,
            incomingTransform: getComputedStyle(incoming).transform,
            outgoingTransform: getComputedStyle(outgoing).transform });
        }
        if ((started !== undefined && performance.now() - started >= 180) || performance.now() >= deadline) resolve(frames);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }), direction);
    if (direction === "entry") await page.getByRole("link", { name: "Open album First album" }).click();
    else await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.waitForFunction((direction) => {
      const shell = document.querySelector(".mobile-shell");
      return Boolean(document.querySelector(".mobile-album-detail__footer[data-album-fixed]")
        && (direction === "entry" ? shell?.hasAttribute("data-album-detail") : shell?.hasAttribute("data-album-return")));
    }, direction);
    await page.waitForTimeout(70);
    await page.screenshot({ path: test.info().outputPath(`footer-${direction}.png`) });
    const frames = await samples;
    expect(frames.length, JSON.stringify(frames)).toBeGreaterThan(3);
    expect(frames.every((frame) => frame.buttonFill === "rgba(0, 0, 0, 0)")).toBe(true);
    expect(frames.every((frame) => frame.surfaceFill === "rgb(34, 34, 34)")).toBe(true);
    expect(frames.some((frame) => frame.mask > 5 && frame.mask < 95), JSON.stringify(frames)).toBe(true);
    expect(frames.every((frame) => Math.abs(frame.width - initialWidth) < 1), JSON.stringify(frames)).toBe(true);
    expect(direction === "entry" ? frames[0].mask > frames.at(-1)!.mask : frames[0].mask < frames.at(-1)!.mask).toBe(true);
    expect(new Set(frames.map((frame) => frame.incomingTransform)).size).toBeGreaterThan(1);
    expect(new Set(frames.map((frame) => frame.outgoingTransform)).size).toBeGreaterThan(1);
    await page.waitForTimeout(500);
  }
  await expect(heading).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("non-owner pill expands immediately with reduced motion", async ({ page }) => {
  const album = { ...ownedAlbum, isPublic: true, owner: { ...viewer, id: "other" } };
  await mockMobile(page, "reduce", album);
  await page.goto("/album?date=2025-11-29");
  await page.getByRole("link", { name: "Open album First album" }).click();
  const widths = await page.getByRole("button", { name: "Add media", exact: true }).evaluate((button) => {
    const slot = document.querySelector<HTMLElement>(".mobile-bottom-slot")!;
    const heading = document.querySelector<HTMLElement>(".mobile-album-date-heading .album-date-card__heading")!;
    return [button.getBoundingClientRect().width, heading.getBoundingClientRect().width, slot.getBoundingClientRect().width];
  });
  expect(Math.abs(widths[0] - widths[2])).toBeLessThan(1);
  expect(Math.abs(widths[1] - widths[2])).toBeLessThan(1);
});

for (const preference of ["reduced motion", "interface motion off"] as const) {
  test(`album return skips bottom control motion with ${preference}`, async ({ page }) => {
    await mockMobile(page, preference === "reduced motion" ? "reduce" : "no-preference", ownedAlbum);
    if (preference === "interface motion off") await page.addInitScript(() => {
      localStorage.setItem("shinigacim.animations-enabled", "false");
    });
    await page.goto("/album?date=2025-11-29");
    await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page).toHaveURL("/album/first");
    await expect(page.locator(".mobile-album-date-heading__text-clip")).toHaveCSS("opacity", "0");
    await expect(page.getByRole("button", { name: "Add media", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album?date=2025-11-29");
    const controls = page.locator(".mobile-album-date-heading[data-visible], .mobile-menu-bar__add");
    await expect(controls).toHaveCount(2);
    for (const control of await controls.all()) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect(await control.evaluate((element) => element.getAnimations().length)).toBe(0);
    }
  });
}

async function samplePageFade(page: Page, snapshot: "old" | "new") {
  await page.evaluate((snapshot) => {
    const root = document.documentElement;
    delete root.dataset.pageFadeSample;
    const started = performance.now();
    const sample = () => {
      const top = getComputedStyle(root, `::view-transition-${snapshot}(root)`);
      const behind = getComputedStyle(root, `::view-transition-${snapshot === "old" ? "new" : "old"}(root)`);
      const alpha = Number(top.opacity);
      if (root.matches(":active-view-transition") && top.animationName === "mobile-page-fade-in" && top.clipPath === "none"
        && alpha > 0.05 && alpha < 0.95 && behind.opacity === "1") {
        const bars = [...document.querySelectorAll(".mobile-bottom-slot, .mobile-menu-bar, .mobile-menu-bar__add, .mobile-album-detail__footer, .mobile-album-date-heading")];
        const still = bars.every((bar) => getComputedStyle(bar).viewTransitionName === "none" && bar.getAnimations().length === 0);
        root.dataset.pageFadeSample = `${snapshot}|${top.translate}|${top.transform}|${still}`;
      } else if (performance.now() - started < 4000) {
        requestAnimationFrame(sample);
      }
    };
    requestAnimationFrame(sample);
  }, snapshot);
}

for (const retained of [false, true]) {
  test(`Settings round trip fades over album detail (${retained ? "retained" : "direct"})`, async ({ page }) => {
    await mockMobile(page, "no-preference", ownedAlbum);
    await page.emulateMedia({ colorScheme: retained ? "dark" : "light" });
    await page.goto(retained ? "/album?date=2025-11-29" : "/album/first");
    if (retained) await page.getByRole("link", { name: "Open album First album" }).click();
    await expect(page.getByRole("button", { name: "Add media", exact: true })).toBeVisible();
    const filter = page.getByRole("button", { name: /^Media filter:/ });
    await expect(filter).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "More" }).click();
    await samplePageFade(page, "new");
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
    await samplePageFade(page, "old");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
    await expect(filter).toBeInViewport({ ratio: 1 });
    if (retained) {
      await expect(page.locator(".gallery-layout__list")).toHaveAttribute("inert", "");
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page).toHaveURL("/album?date=2025-11-29");
      await expect(page.getByRole("link", { name: "Open album First album" })).toBeVisible();
    }
  });
}

test("Back from an album date after visiting detail never paints the old date snapshot over the overview", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  await page.goto("/album");
  await page.getByRole("button", { name: "More" }).click();
  await samplePageFade(page, "new");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: /^First album, viewer/ }).click();
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(page).toHaveURL("/album/first");
  await expect(page.getByRole("button", { name: "Add media", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/album?date=2025-11-29");
  await expect(page.getByRole("link", { name: "Open album First album" })).toBeVisible();

  const snapshots = page.evaluate(() => new Promise<string[]>((resolve) => {
    const root = document.documentElement;
    const stale = new Set<string>();
    let overviewStarted: number | undefined;
    const deadline = performance.now() + 3000;
    const frame = (now: number) => {
      if (document.querySelector(".mobile-albums-page:not([data-date-view])")) {
        overviewStarted ??= now;
        const old = getComputedStyle(root, "::view-transition-old(root)");
        if (root.matches(":active-view-transition") && old.display !== "none"
          && old.animationName !== "none" && Number(old.opacity) > 0) stale.add(old.animationName);
      }
      if (now >= deadline || (overviewStarted !== undefined && now - overviewStarted >= 400)) resolve([...stale]);
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }));
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/album");
  await expect(page.getByRole("button", { name: /^First album, viewer/ })).toBeVisible();
  expect(await snapshots).toEqual([]);
});

test("reloading a dated album detail restores the list beneath the closing sheet", async ({ page }) => {
  await mockMobile(page, "no-preference", ownedAlbum);
  await page.goto("/album/?date=2025-11-29");
  await page.getByRole("link", { name: "Open album First album" }).click();
  await expect(page).toHaveURL("/album/first");
  await page.reload();
  const list = page.locator(".gallery-layout__list");
  await expect(list).toHaveAttribute("inert", "");
  const heading = page.locator(".mobile-album-date-heading[data-visible]");
  await expect(heading).toBeInViewport({ ratio: 1 });
  expect(await heading.evaluate((element) => element.getAnimations().some(({ effect }) =>
    effect instanceof KeyframeEffect && effect.getKeyframes().some(({ transform }) =>
      typeof transform === "string" && transform.includes("translateY"))))).toBe(false);
  const initialBounds = await heading.boundingBox();
  await page.locator(".mobile-album-detail__card").evaluate((sheet) => {
    sheet.addEventListener("mobile-album-closing", () => requestAnimationFrame(() => {
      const list = document.querySelector(".gallery-layout__list");
      if (list?.hasAttribute("inert") && list.contains(document.querySelector(".album-date-view__viewport"))) {
        sheet.ownerDocument.documentElement.dataset.dateBackdrop = "present";
      }
    }), { once: true });
  });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-date-backdrop", "present");
  await expect(page).toHaveURL("/album/?date=2025-11-29");
  await expect(list).not.toHaveAttribute("inert", "");
  expect(await heading.boundingBox()).toEqual(initialBounds);
  await expect(page.getByRole("link", { name: "Open album First album" })).toBeVisible();
});

for (const { source, label, path, wide, round } of [
  { source: "/album?date=2025-11-29", label: "Settings", path: "/setting", wide: ".mobile-album-date-heading[data-visible]", round: ".mobile-menu-bar__add" },
  { source: "/profile", label: "Settings", path: "/setting", wide: ".mobile-menu-bar__add[data-expanded]" },
]) {
  test(`${label} fades over ${source} without moving its footer`, async ({ page }) => {
    await mockMobile(page, "no-preference", ownedAlbum);
    await page.goto(source);
    await expect(page.locator(wide)).toBeInViewport({ ratio: 1 });
    if (source.startsWith("/album?date=")) {
      await expect(page.locator(wide)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(page.locator(wide)).toHaveCSS("box-shadow", "none");
      await expect(page.locator(`${wide} .album-date-card__heading`)).not.toHaveCSS("box-shadow", "none");
    }
    if (round) await expect(page.locator(round)).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "More" }).click();
    await samplePageFade(page, "new");
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
    await expect(page.locator(".mobile-menu-bar")).not.toBeInViewport();
    await expect(page.locator(".mobile-menu-bar__add")).not.toBeInViewport();

    await samplePageFade(page, "old");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(source);
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
    await expect(page.locator(wide)).toBeInViewport({ ratio: 1 });
    if (round) await expect(page.locator(round)).toBeInViewport({ ratio: 1 });
  });
}

test("Profile fades over Users and browser Back restores Users", async ({ page }) => {
  await mockMobile(page, "no-preference");
  await page.goto("/user");
  await page.getByRole("button", { name: "More" }).click();
  await samplePageFade(page, "new");
  await page.getByRole("link", { name: "User profile", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
  await expect(page.getByRole("button", { name: "Save avatar", exact: true })).toBeVisible();
  await samplePageFade(page, "old");
  await page.goBack();
  await expect(page).toHaveURL("/user");
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
  await samplePageFade(page, "new");
  await page.goForward();
  await expect(page).toHaveURL("/profile");
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
});

test("Notifications fades in over Settings and fades out on Back", async ({ page }) => {
  await mockMobile(page, "no-preference");
  await page.goto("/setting");
  await samplePageFade(page, "new");
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page).toHaveURL("/notifications");
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
  await samplePageFade(page, "old");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/setting");
  await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeFocused();
});

for (const [label, path] of [["User profile", "/profile"], ["Settings", "/setting"]]) {
  test(`album pill does not animate or flash on the ${label} round trip and second Back`, async ({ page }) => {
    await mockMobile(page, "no-preference", ownedAlbum);
    await page.clock.setFixedTime(new Date(2025, 10, 29, 12));
    await page.goto("/album");
    await page.getByRole("button", { name: /^First album, viewer/ }).click();
    const heading = page.locator(".mobile-album-date-heading");
    await expect(heading).toContainText("First album");
    await expect(heading).toHaveCSS("opacity", "1");
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.matches(".mobile-album-date-heading")) document.documentElement.dataset.albumPillMotion = "";
        return animate.apply(this, args);
      };
    });
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album?date=2025-11-29");
    await expect(heading).toContainText("First album");
    await expect(heading).toHaveCSS("opacity", "1");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album");
    await expect(heading).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-album-pill-motion");
  });
}

for (const [theme, background, controls] of [
  ["dark", "rgb(8, 8, 8)", "rgb(28, 28, 28)"],
  ["light", "rgb(234, 231, 227)", "rgb(255, 255, 255)"],
] as const) {
  test(`secondary screens and notifications share the ${theme} palette`, async ({ page }) => {
    await mockMobile(page, "no-preference");
    await page.emulateMedia({ colorScheme: theme });
    for (const path of ["/profile", "/setting", "/notifications"]) {
      await page.goto(path);
      await expect(page.locator(".mobile-shell")).toHaveCSS("background-color", background);
      await expect(page.getByRole("button", { name: "More" })).toHaveCSS("background-color", controls);
    }
  });
}

test("Album to Place header title stays static with reduced motion", async ({ page }) => {
  await openAlbum(page, "reduce");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Place" }).click();
  await expect(page.locator(".mobile-page-title")).toHaveText("Place");
  await expect(page.locator(".mobile-page-title [data-header-title-character]")).toHaveCount(0);
});

test("page title changes immediately when interface motion is off", async ({ page }) => {
  await mockMobile(page, "no-preference", undefined, false);
  await page.goto("/album");
  await expect(page.locator(".mobile-page-title")).toHaveText("Album");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Place" }).click();
  await expect(page.locator(".mobile-page-title")).toHaveText("Place");
  await expect(page.locator('.mobile-page-title [data-slot="swapping-text"]')).toHaveCount(0);
});

for (const [label, path] of [["Settings", "/setting"]]) {
  test(`${label} fades over Album and restores its controls on Back`, async ({ page }) => {
    await openAlbum(page, "no-preference");
    await page.getByRole("button", { name: "More" }).click();
    const controls = page.locator(".mobile-bottom-slot");
    const menu = controls.locator(".mobile-menu-bar");
    const add = controls.locator(".mobile-menu-bar__add");
    await samplePageFade(page, "new");

    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(menu).toHaveAttribute("inert", "");
    await expect(add).toHaveAttribute("inert", "");
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "new|none|none|true");
    await expect(menu).not.toBeInViewport();
    await expect(add).not.toBeInViewport();

    await samplePageFade(page, "old");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL("/album");
    await expect(page.locator("html")).toHaveAttribute("data-page-fade-sample", "old|none|none|true");
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(menu).not.toHaveAttribute("inert");
    await expect(add).not.toHaveAttribute("inert");
  });
}

for (const preference of ["reduced motion", "interface motion off"] as const) test(`Settings switches instantly with ${preference}`, async ({ page }) => {
  await mockMobile(page, preference === "reduced motion" ? "reduce" : "no-preference", undefined, preference !== "interface motion off");
  await page.goto("/album");
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      document.documentElement.dataset.startedViewTransition = "";
      return start(update);
    };
  });
  const menu = page.locator(".mobile-menu-bar");
  const add = page.locator(".mobile-menu-bar__add");

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/setting");
  await expect(menu).not.toBeInViewport();
  await expect(add).not.toBeInViewport();
  await expect(add).toHaveCSS("transition-duration", "0s");
  await expect(page.locator("html")).not.toHaveAttribute("data-started-view-transition");
});
