import { expect, test, type Locator, type WebSocketRoute } from "@playwright/test";

const readFill = (control: Locator) => control.evaluate((element) => getComputedStyle(element).backgroundColor);
const readPillSize = (label: Locator) => label.evaluate((element) => {
  const { fontSize, height, padding } = getComputedStyle(element);
  return { fontSize, height, padding };
});
const expectFillBorder = async (control: Locator) => {
  await expect(control).toHaveCSS("border-top-color", await readFill(control));
};

test("header search keeps its end icon aligned through expansion and collapse", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
      version: 0,
    }));
  });
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.fulfill({ json: [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
  const trigger = page.getByRole("button", { name: "Search users" });
  const input = page.getByRole("searchbox", { name: "Search users" });
  const field = page.locator(".mobile-header-search__field");
  const sampleTransition = (action: Locator, event: "click" | "Escape" | "blur") => action.evaluate((control, event) => {
    const header = control.closest(".mobile-shell-header")!;
    const wrapper = header.querySelector(".mobile-header-search__field")!;
    const pill = wrapper.querySelector(".mobile-search__field")!;
    const close = pill.querySelector(".mobile-search__clear")!;
    const glyph = close.querySelector("svg")!;
    const identity = header.querySelector(".mobile-shell-header__identity")!;
    wrapper.getBoundingClientRect();
    if (event === "click") (control as HTMLButtonElement).click();
    else if (event === "blur") (control as HTMLInputElement).blur();
    else control.dispatchEvent(new KeyboardEvent("keydown", { key: event, bubbles: true }));
    return new Promise<{ insets: number[]; narrowClose: string; identityOpacity: string; borderColor: string; expandedBorderColor: string }>((resolve, reject) => {
      requestAnimationFrame(() => {
        const transition = wrapper.getAnimations().find((animation) =>
          animation instanceof CSSTransition && ["width", "inline-size"].includes(animation.transitionProperty));
        if (!transition) { reject(new Error("Missing search width transition")); return; }
        transition.pause();
        const duration = Number(transition.effect!.getTiming().duration);
        const opening = event === "click";
        const borderTransition = opening ? pill.getAnimations().find((animation) =>
          animation instanceof CSSTransition && animation.transitionProperty === "border-top-color") : undefined;
        if (opening && !borderTransition) { reject(new Error("Missing delayed search border transition")); return; }
        borderTransition?.pause();
        if (borderTransition) borderTransition.currentTime = duration * .99;
        transition.currentTime = duration * (opening ? .99 : .1);
        const bounds = pill.getBoundingClientRect();
        const icon = glyph.getBoundingClientRect();
        const insets = [bounds.right - icon.right, icon.top - bounds.top, bounds.bottom - icon.bottom];
        const borderColor = getComputedStyle(pill).borderTopColor;
        transition.currentTime = duration * (opening ? .03 : .97);
        const narrowClose = getComputedStyle(close).visibility;
        const identityOpacity = getComputedStyle(identity).opacity;
        transition.finish();
        if (borderTransition) borderTransition.finish();
        const expandedBorderColor = getComputedStyle(pill).borderTopColor;
        resolve({ insets, narrowClose, identityOpacity, borderColor, expandedBorderColor });
      });
    });
  }, event);
  for (const [action, event] of [[trigger, "click"], [input, "Escape"]] as const) {
    const { insets, narrowClose, identityOpacity, borderColor, expandedBorderColor } = await sampleTransition(action, event);
    expect(insets[0]).toBeCloseTo(insets[1], 0);
    expect(insets[0]).toBeCloseTo(insets[2], 0);
    expect(narrowClose).toBe("hidden");
    expect(identityOpacity).toBe("0");
    expect(borderColor).toBe("rgba(0, 0, 0, 0)");
    if (event === "click") expect(expandedBorderColor).toBe(await field.locator(".mobile-search__field").evaluate((element) => getComputedStyle(element).color));
    await expect(event === "click" ? input : trigger).toBeFocused();
    if (event === "click") await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  }
  await expect(field).toBeHidden();
  await expect(page.locator(".mobile-shell-header__identity")).toHaveCSS("opacity", "1");
  await trigger.click();
  await expect(input).toBeFocused();
  const focusedPill = field.locator(".mobile-search__field");
  await expect(focusedPill).toHaveCSS("border-top-color", await focusedPill.evaluate((element) => getComputedStyle(element).color));
  const blurred = await sampleTransition(input, "blur");
  expect(blurred.borderColor).toBe("rgba(0, 0, 0, 0)");
  await expect(field).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  await expect(focusedPill).toHaveCSS("border-top-color", await focusedPill.evaluate((element) => getComputedStyle(element).color));
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(field).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("user rows match the light navigation fill and stay off-white in dark mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
    version: 0,
  })));
  const users = [
    { id: "paused", username: "Paused Member", role: "user", status: "disabled" },
    { id: "pending", username: "Pending Member", role: "user", status: "pending_approval" },
  ].map((user) => ({ ...user, createdAt: "2026-01-01" }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "dark");
  expect(await page.locator("html").evaluate((root) => getComputedStyle(root).getPropertyValue("--ui-white").trim())).toBe("#f5f5f5");

  for (const [status, color] of [["disabled", "rgb(179, 38, 30)"], ["pending_approval", "rgb(124, 78, 0)"]]) {
    const row = page.locator(`.mobile-users__item[data-status="${status}"] .mobile-users__row-content`);
    await expect(row).toHaveCSS("background-color", "rgb(245, 245, 245)");
    expect(await row.evaluate((element) => getComputedStyle(element, "::after").backgroundColor)).toBe("rgb(245, 245, 245)");
    await expect(row.locator(".mobile-users__name")).toHaveCSS("color", "rgb(34, 34, 34)");
    await expect(row.locator(".mobile-users__identity > span")).toHaveCSS("color", "rgb(75, 75, 75)");
    await expect(row.locator(".mobile-users__status")).toHaveCSS("color", color);
    await expect(row.locator(".mobile-users__avatar-mask")).toHaveCSS("color", "rgb(0, 0, 0)");
  }

  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-mobile-theme", "light");
  expect(await page.locator("html").evaluate((root) => getComputedStyle(root).getPropertyValue("--ui-white").trim())).toBe("#fff");
  const nav = page.locator(".mobile-menu-bar");
  await expect(nav).toHaveCSS("background-color", "rgb(255, 255, 255)");
  for (const row of await page.locator(".mobile-users__row-content").all()) {
    await expect(row).toHaveCSS("background-color", "rgb(255, 255, 255)");
    expect(await row.evaluate((element) => getComputedStyle(element, "::after").backgroundColor)).toBe("rgb(255, 255, 255)");
  }
});

test("user role and status pills combine with search and clear independently", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
    version: 0,
  })));
  const users = [
    { username: "Boss", role: "superadmin", status: "active" },
    { username: "Alex Admin", role: "admin", status: "disabled" },
    { username: "Alex User", role: "user", status: "disabled" },
    { username: "Blake", role: "user", status: "pending_approval" },
  ].map((user, index) => ({ ...user, id: `${index}`, createdAt: "2026-01-01" }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");

  const roles = page.getByRole("group", { name: "Role", exact: true });
  const statuses = page.getByRole("group", { name: "Status", exact: true });
  const names = page.locator(".mobile-users__name");
  await expect(roles.getByRole("button")).toHaveText(["All", "Super admin", "Admin", "User"]);
  await expect(statuses.getByRole("button")).toHaveText(["All", "Paused", "Pending"]);
  await expect(roles.getByRole("button", { pressed: true })).toHaveText("All");
  await expect(statuses.getByRole("button", { pressed: true })).toHaveText("All");
  for (const row of [roles, statuses]) {
    await expect(row).toHaveCSS("column-gap", "8px");
    const selected = row.getByRole("button", { pressed: true });
    const label = selected.locator("span");
    await expect(selected).toHaveCSS("height", "48px");
    await expect(label).toHaveCSS("height", "28px");
    await expect(label).toHaveCSS("font-weight", "600");
    await expect(row.getByRole("button", { pressed: false }).first().locator("span")).toHaveCSS("font-weight", "400");
  }
  const firstRole = roles.getByRole("button").first().locator("span");
  const firstStatus = statuses.getByRole("button").first().locator("span");
  const userPillSizes = await Promise.all([readPillSize(firstRole), readPillSize(firstStatus)]);
  const roleBounds = (await firstRole.boundingBox())!;
  const statusBounds = (await firstStatus.boundingBox())!;
  expect(statusBounds.y - (roleBounds.y + roleBounds.height)).toBeCloseTo(12, 0);
  const header = page.locator(".mobile-shell-header");
  const userHeader = (await header.boundingBox())!;
  await expect(names).toHaveCount(4);
  const firstAvatar = (await page.locator(".mobile-users__avatar-wrap").first().boundingBox())!;
  const firstAvatarImage = page.locator(".mobile-users__avatar").first();
  await expect(firstAvatarImage).toHaveCSS("width", "44px");
  await expect(firstAvatarImage).toHaveCSS("height", "44px");
  expect(firstAvatar.width).toBe(48);
  expect(firstAvatar.height).toBe(48);
  const firstRow = page.locator(".mobile-users__row-content").first();
  await expect(firstRow).toHaveCSS("border-top-left-radius", "999px");
  await expect(firstRow).toHaveCSS("background-image", "none");
  const accent = await firstRow.evaluate((element) => ({
    rowShadow: getComputedStyle(element).boxShadow,
    accentColor: getComputedStyle(element.querySelector(".mobile-users__avatar")!).backgroundColor,
    border: getComputedStyle(element, "::before").backgroundImage,
    start: getComputedStyle(element, "::before").insetInlineStart,
    blur: getComputedStyle(element, "::before").filter,
    clip: getComputedStyle(element, "::before").clipPath,
    layer: getComputedStyle(element, "::before").zIndex,
  }));
  expect(accent.rowShadow).toBe("none");
  expect(accent.border).toContain(accent.accentColor);
  expect(accent.border).toContain("rgb(255, 255, 255)");
  expect(accent.start).toBe("-3px");
  expect(accent.blur).toBe("blur(1px)");
  expect(accent.clip).toBe("inset(0px -3px)");
  expect(accent.layer).toBe("-1");
  expect(await readFill(firstRow)).not.toBe("rgba(0, 0, 0, 0)");
  const firstRowBounds = (await firstRow.boundingBox())!;
  const contentBounds = (await page.locator(".mobile-users__content").boundingBox())!;
  expect(firstRowBounds.y).toBeGreaterThanOrEqual(contentBounds.y);
  expect(firstRowBounds.height).toBe(56);
  const avatarBounds = (await firstAvatarImage.boundingBox())!;
  const avatarInsets = [
    avatarBounds.x - firstRowBounds.x,
    avatarBounds.y - firstRowBounds.y,
    firstRowBounds.y + firstRowBounds.height - avatarBounds.y - avatarBounds.height,
  ];
  expect(avatarInsets[1]).toBeCloseTo(avatarInsets[2], 0);
  expect(avatarInsets[0]).toBeCloseTo(10, 0);
  const usersBottomGap = firstAvatar.y - statusBounds.y - statusBounds.height;
  expect(usersBottomGap).toBeCloseTo(22, 0);
  await roles.getByRole("button", { name: "User", exact: true }).click();
  await statuses.getByRole("button", { name: "Paused" }).click();
  await expect(names).toHaveText(["Alex User"]);
  await statuses.getByRole("button", { name: "Pending" }).click();
  await expect(names).toHaveText(["Blake"]);
  await statuses.getByRole("button", { name: "All" }).click();
  await expect(names).toHaveText(["Alex User", "Blake"]);

  await page.getByRole("button", { name: "Search users" }).click();
  await page.getByRole("searchbox", { name: "Search users" }).fill("Alex");
  await expect(names).toHaveText(["Alex User"]);
  await roles.getByRole("button", { name: "All" }).click();
  await expect(names).toHaveText(["Alex Admin", "Alex User"]);

  await page.route("**/api/library/album/page?*", (route) => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.goto("/album");
  const yearPill = page.getByRole("group", { name: "Year", exact: true }).getByRole("button").first().locator("span");
  await expect(yearPill).toBeVisible();
  const yearPillSize = await readPillSize(yearPill);
  expect(userPillSizes).toEqual([yearPillSize, yearPillSize]);
  const yearBounds = (await yearPill.boundingBox())!;
  const previewBounds = (await page.getByRole("region", { name: "Album preview" }).boundingBox())!;
  expect(firstRowBounds.y - statusBounds.y - statusBounds.height).toBeCloseTo(previewBounds.y - yearBounds.y - yearBounds.height, 0);
  const albumHeader = (await header.boundingBox())!;
  expect(roleBounds.x - userHeader.x).toBeCloseTo(yearBounds.x - albumHeader.x, 0);
  expect(roleBounds.y - userHeader.y - userHeader.height).toBeCloseTo(yearBounds.y - albumHeader.y - albumHeader.height, 0);
});

test("user search debounces deletions and clearing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
    version: 0,
  })));
  const users = ["Alice", "Alina", "Bob"].map((username, index) => ({
    id: `${index}`, username, role: "user", status: "active", createdAt: "2026-01-01", lastSeenAt: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  const rows = page.locator(".mobile-users__item");
  await page.getByRole("button", { name: "Search users" }).click();
  const input = page.getByRole("searchbox", { name: "Search users" });
  await expect(rows).toHaveCount(3);
  await page.clock.install();
  await input.fill("Alice");
  await page.clock.runFor(350);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Alice");

  await input.fill("Ali");
  await page.clock.runFor(250);
  await expect(rows).toHaveCount(1);
  await page.clock.runFor(100);
  await expect(rows).toHaveCount(2);

  await input.fill("Al");
  await page.clock.runFor(250);
  await expect(rows).toHaveCount(2);
  await page.clock.runFor(100);
  await expect(rows).toHaveCount(3);

  await input.fill("Alice");
  await page.clock.runFor(350);
  await expect(rows).toHaveCount(1);
  await input.fill("");
  await page.clock.runFor(250);
  await expect(rows).toHaveCount(1);
  await page.clock.runFor(100);
  await expect(rows).toHaveCount(3);
});

test("filtered users fade out before staggered results appear", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-auth", JSON.stringify({
      state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
      version: 0,
    }));
  });
  const users = ["Member One", "Member Two", "Other One", "Other Two"].map((username, index) => ({
    id: `${index}`, username, role: "user", status: "active", createdAt: "2026-01-01", lastSeenAt: null,
  }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  const rows = page.locator(".mobile-users__item");
  await expect(rows).toHaveCount(4);
  await expect(rows.locator(".mobile-users__row-content").last()).toHaveCSS("opacity", "1");

  const frames = page.evaluate(() => new Promise<Array<{ names: string[]; exiting: boolean; groupOpacity: number; opacity: number[] }>>((resolve) => {
    const samples: Array<{ names: string[]; exiting: boolean; groupOpacity: number; opacity: number[] }> = [];
    const start = performance.now();
    function sample() {
      const list = document.querySelector<HTMLElement>(".mobile-users__list");
      const group = list?.parentElement;
      const rows = Array.from(list?.querySelectorAll<HTMLElement>(".mobile-users__row-content") ?? []);
      if (group) samples.push({
        names: rows.map((row) => row.querySelector(".mobile-users__name")?.textContent ?? ""),
        exiting: group.inert,
        groupOpacity: Number(getComputedStyle(group).opacity),
        opacity: rows.map((row) => Number(getComputedStyle(row).opacity)),
      });
      if (performance.now() - start < 1100) requestAnimationFrame(sample);
      else resolve(samples);
    }
    requestAnimationFrame(sample);
  }));
  await page.getByRole("button", { name: "Search users" }).click();
  const input = page.getByRole("searchbox", { name: "Search users" });
  await input.fill("member");
  const samples = await frames;
  expect(samples.some((frame) => frame.exiting && frame.groupOpacity > 0 && frame.groupOpacity < 1 && frame.names.length === 4)).toBe(true);
  expect(samples.some((frame) => frame.names.length === 2 && frame.names.every((name) => name.startsWith("Member"))
    && frame.opacity[0] > 0 && frame.opacity[1] === 0)).toBe(true);
  expect(samples.filter((frame) => frame.exiting).every((frame) => frame.names.length === 4)).toBe(true);
  await expect(rows).toHaveCount(2);

  await input.fill("");
  await input.fill("other");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Other");
  await expect(page.locator(".mobile-users__content [inert]")).toHaveCount(0);

  await input.fill("no matching name");
  await expect(page.getByText("No matching users")).toBeVisible();
  await input.fill("member");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Member");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await input.fill("");
  await expect(rows).toHaveCount(4);
  await expect(page.locator(".mobile-users__content [inert]")).toHaveCount(0);
  await expect(rows.locator(".mobile-users__row-content").last()).toHaveCSS("opacity", "1");
  await page.evaluate(() => localStorage.setItem("shinigacim.animations-enabled", "false"));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await expect(rows).toHaveCount(4);
  await page.getByRole("button", { name: "Search users" }).click();
  await input.fill("member");
  await expect(rows).toHaveCount(2);
  await expect(page.locator(".mobile-users__content [inert]")).toHaveCount(0);
  await expect(rows.locator(".mobile-users__row-content").last()).toHaveCSS("opacity", "1");
});

test("user search treats complete role and status terms as exclusive filters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(new Date("2026-01-15T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "me", username: "me", role: "admin", status: "active" }, accessToken: "test", refreshToken: "test" },
    version: 0,
  })));
  const users = [
    { id: "1", username: "Boss", role: "superadmin", status: "active" },
    { id: "2", username: "Administrator", role: "admin", status: "active" },
    { id: "3", username: "SuperadminFan", role: "user", status: "active" },
    { id: "4", username: "PausedName", role: "user", status: "pending_approval" },
    { id: "5", username: "Pat", role: "user", status: "disabled" },
    { id: "6", username: "PendingName", role: "user", status: "active" },
    { id: "7", username: "Hidden", role: "user", status: "rejected" },
  ].map((user) => ({ ...user, createdAt: user.id === "1" ? "2026-01-02" : "2026-01-01", lastSeenAt: null }));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  const rows = page.locator(".mobile-users__item");
  await page.getByRole("button", { name: "Search users" }).click();
  const input = page.getByRole("searchbox", { name: "Search users" });
  await expect(rows).toHaveCount(6);
  for (const [term, expected] of [
    ["super admin", "Boss"],
    ["ADMIN", "Administrator"],
    ["paused", "Pat"],
    ["pending", "PausedName"],
    ["superadm", "SuperadminFan"],
  ] as const) {
    await input.fill(term);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(expected);
  }
  await input.fill("user");
  await expect(rows).toHaveCount(4);
  await input.fill("rejected");
  await expect(rows).toHaveCount(0);
  await input.fill("");
  await expect(rows).toHaveCount(6);
});

test("user rows keep placeholders through their staggered entrance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("shinigacim.animations-enabled", "true");
    localStorage.setItem("shinigacim-auth", JSON.stringify({ state: {
      user: { id: "admin", username: "admin", role: "admin", status: "active" },
      accessToken: "test", refreshToken: "test",
    }, version: 0 }));
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const users = Array.from({ length: 7 }, (_, index) => ({
    id: `${index}`, username: `Member ${index}`, role: index === 6 ? "admin" : "user", status: "active", createdAt: "2026-01-01",
  }));
  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    if (new URL(route.request().url()).pathname === "/api/user") {
      await pending;
      return route.fulfill({ json: users });
    }
    return route.fulfill({ json: [] });
  });
  await page.route("**/hubs/**", (route) => route.abort());
  await page.goto("/user");
  await expect(page.locator('.mobile-users__content [role="status"]')).toBeVisible();
  const entrance = page.evaluate(() => new Promise<boolean>((resolve) => {
    const deadline = performance.now() + 2000;
    function sample() {
      const row = document.querySelectorAll<HTMLElement>(".mobile-users__item")[6];
      const content = row?.querySelector<HTMLElement>(".mobile-users__row-content");
      const placeholder = row?.querySelector<HTMLElement>(".entrance-placeholder");
      if (content && placeholder && Number(getComputedStyle(content).opacity) < 0.1
        && Number(getComputedStyle(placeholder).opacity) > 0.9
        && !document.querySelector(".mobile-users__item:first-child .entrance-placeholder")
        && placeholder.getAttribute("aria-hidden") === "true"
        && getComputedStyle(placeholder).pointerEvents === "none") return resolve(true);
      if (performance.now() >= deadline) return resolve(false);
      requestAnimationFrame(sample);
    }
    sample();
  }));
  release();
  expect(await entrance).toBe(true);
  await expect(page.locator(".mobile-users__item .entrance-placeholder")).toHaveCount(0);
  await page.getByRole("button", { name: "Member 0", exact: true }).last().click();
  await expect(page.getByRole("dialog", { name: "Member 0" })).toBeVisible();
  await page.getByRole("dialog", { name: "Member 0" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Search users" }).click();
  await page.getByRole("searchbox", { name: "Search users" }).fill("Member 6");
  await expect(page.locator(".mobile-users__item")).toHaveCount(1);
  await expect(page.locator(".mobile-users__item")).toContainText("Member 6");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator(".mobile-users__item")).toHaveCount(7);
  await expect(page.locator(".mobile-users__item .entrance-placeholder")).toHaveCount(0);
  await expect(page.locator(".mobile-users__row-content").last()).toHaveCSS("opacity", "1");
});

test("inline user search and separate role, status, and date filters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.clock.setFixedTime(new Date("2026-06-15T12:00:00"));
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({ state: { user: { id: "admin", username: "admin", role: "admin", status: "active", createdAt: "2026-01-01" }, accessToken: "test", refreshToken: "test" }, version: 0 })));
  const users = [
    { id: "a", username: "Alice", createdAt: "2026-01-01", role: "admin", status: "active" },
    { id: "b", username: "Alina", createdAt: "2026-06-01", role: "user", status: "pending_approval" },
    { id: "c", username: "Bob", createdAt: "2026-08-01", role: "user", status: "disabled" },
    { id: "d", username: "Alison", createdAt: "2026-06-01", role: "user", status: "rejected" },
  ].map((user) => ({ ...user, lastSeenAt: null }));
  await page.route(/^https?:\/\/[^/]+\/api\//, route => route.fulfill({ json: new URL(route.request().url()).pathname === "/api/user" ? users : [] }));
  await page.route("**/hubs/**", route => route.abort());
  await page.goto("/users?source=bookmark#directory");
  await expect(page).toHaveURL(/\/user\?source=bookmark#directory$/);
  const rows = page.locator(".mobile-users__item");
  await expect(rows).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 420 });
  const scroller = page.locator(".mobile-users__content");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const [scrollerBox, navigationBox] = await Promise.all([scroller.boundingBox(), navigation.boundingBox()]);
  expect(scrollerBox!.y + scrollerBox!.height).toBeGreaterThan(navigationBox!.y + navigationBox!.height);
  await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const lastRow = await rows.last().boundingBox();
  expect(lastRow!.y + lastRow!.height).toBeLessThan(navigationBox!.y);
  await page.setViewportSize({ width: 390, height: 844 });
  await scroller.evaluate((element) => { element.scrollTop = 0; });
  await page.getByRole("button", { name: "Search users" }).click();
  const input = page.getByRole("searchbox", { name: "Search users" });
  const back = page.getByRole("button", { name: "Back", exact: true });
  const title = page.getByRole("heading", { name: "User", exact: true });
  const search = page.getByRole("search");
  const trigger = search.getByRole("button", { name: "Filters" });
  const [titleBox, searchBox, filterBox] = await Promise.all([title.boundingBox(), search.boundingBox(), trigger.boundingBox()]);
  await expect(back).toHaveCount(0);
  expect(titleBox!.y + titleBox!.height).toBeLessThan(searchBox!.y);
  expect(filterBox!.x + filterBox!.width).toBeLessThan(searchBox!.x + searchBox!.width);
  expect(filterBox!.y + filterBox!.height / 2).toBe(searchBox!.y + searchBox!.height / 2);
  const elevatedFill = "rgb(48, 48, 48)";
  await expect(search).toHaveCSS("background-color", elevatedFill);
  await expect(search).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.12\).*rgba\(0, 0, 0, 0\.24\)/);
  await expectFillBorder(search);
  await search.hover();
  await expect(search).not.toHaveCSS("border-top-color", await readFill(search));
  await page.mouse.move(0, 0);
  await expectFillBorder(search);
  await expect(page.getByRole("button", { name: "Add user" })).toHaveCount(0);
  expect(await page.locator(".mobile-users").evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return { height: style.height, pointerEvents: style.pointerEvents };
  })).toEqual({ height: "24px", pointerEvents: "none" });
  for (const [username, actionNames] of [["Alina", ["Approve Alina", "Reject Alina"]], ["Bob", ["Resume Bob", "Delete Bob"]]] as const) {
    const row = rows.filter({ hasText: username });
    await expect(row.getByRole("button")).toHaveCount(2);
    await row.getByRole("button", { name: username, exact: true }).last().click();
    const details = page.getByRole("dialog", { name: username });
    for (const name of actionNames) {
      await expect(details.getByRole("button", { name, exact: true })).toHaveCSS("height", "40px");
    }
    const destructiveAction = actionNames[1];
    await details.getByRole("button", { name: destructiveAction, exact: true }).click();
    const confirmation = details.getByRole("alertdialog", { name: destructiveAction + "?" });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirmation).not.toBeVisible();
    await details.getByRole("button", { name: "Close", exact: true }).click();
    await expect(details).not.toBeVisible();
  }
  await rows.first().getByRole("button", { name: "Alice", exact: true }).last().click();
  const profile = page.getByRole("dialog", { name: "Alice" });
  await expect(profile).toHaveCSS("background-color", elevatedFill);
  const profileClose = profile.getByRole("button", { name: "Close" });
  const closeBackground = await profileClose.evaluate((element) => getComputedStyle(element).backgroundColor);
  const closeColor = await profileClose.evaluate((element) => getComputedStyle(element).color);
  await profileClose.hover();
  await expect(profileClose).toHaveCSS("background-color", closeBackground);
  await expect(profileClose).toHaveCSS("color", closeColor);
  await page.mouse.down();
  await expect(profileClose).toHaveCSS("background-color", closeBackground);
  await expect(profileClose).toHaveCSS("color", closeColor);
  await page.mouse.up();
  await expect(profile).not.toBeVisible();
  await input.click();
  await expect(input).toBeFocused();
  await expect(search).toHaveCSS("background-color", elevatedFill);
  await expect(search).toHaveCSS("border-top-color", "rgb(245, 245, 245)");
  await expect(search).toHaveCSS("box-shadow", /inset/);
  await expect(search).toHaveCSS("box-shadow", /rgba\(0, 0, 0, 0\.24\).*rgba\(245, 245, 245, 0\.12\)/);
  await input.fill("Al");
  await expect(rows).toHaveCount(3);
  await input.fill("Ali");
  await expect(rows).toHaveCount(2);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Filters" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);
  const dialogTitle = (await dialog.getByRole("heading", { name: "User", exact: true }).boundingBox())!;
  expect(dialogTitle.y).toBe(titleBox!.y);
  expect(dialogTitle.x).toBeGreaterThan(titleBox!.x);
  const panels = dialog.locator(".mobile-user-search__content > details");
  await page.mouse.move(0, 0);
  for (const panel of await panels.all()) {
    await expect(panel).toHaveCSS("background-color", elevatedFill);
    await expectFillBorder(panel);
  }
  await panels.first().locator("summary").hover();
  await expect(panels.first()).not.toHaveCSS("border-top-color", await readFill(panels.first()));
  expect(await dialog.evaluate((element) => getComputedStyle(element, "::backdrop").backdropFilter)).toBe("blur(12px)");
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/user$/);
  await expect(trigger).toBeFocused();
  await expectFillBorder(search);
  await trigger.click();
  const userTile = dialog.getByRole("group", { name: "Role" }).locator("label").filter({ hasText: /^User$/ });
  await expect(userTile).toHaveCSS("background-color", "rgb(28, 28, 28)");
  await expect(userTile).not.toHaveCSS("border-top-color", await readFill(userTile));
  await expect(userTile).toHaveCSS("box-shadow", /0px 5px 12px 0px inset/);
  const insetShadow = await userTile.evaluate((tile) => getComputedStyle(tile).boxShadow);
  await userTile.click();
  await expect(rows).toHaveCount(2);
  await expect(userTile).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(userTile).toHaveCSS("color", "rgb(28, 28, 28)");
  await expect(userTile).not.toHaveCSS("box-shadow", insetShadow);
  await expect(userTile).not.toHaveCSS("border-top-color", "rgb(255, 255, 255)");
  await page.mouse.move(0, 0);
  await expectFillBorder(userTile);
  await dialog.getByText("Status", { exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: "Rejected" })).toHaveCount(0);
  const pendingDot = dialog.locator(".mobile-user-search__status-dot--pending");
  await expect(pendingDot).toHaveCSS("background-color", "rgb(255, 177, 36)");
  await dialog.getByText("Pending", { exact: true }).click();
  await expect(pendingDot).toHaveCSS("background-color", "rgb(246, 162, 26)");
  await dialog.getByText("Joined date", { exact: true }).click();
  const year = dialog.locator(".range-picker__selectors .select-field__trigger").first();
  await expect(year).toHaveCSS("background-color", elevatedFill);
  await expect(year).not.toHaveCSS("border-top-color", await readFill(year));
  await year.click();
  await page.mouse.move(0, 0);
  await expect(year).toHaveCSS("background-color", elevatedFill);
  await expect(dialog.locator(".select-field__popup")).toHaveCSS("background-color", elevatedFill);
  await expectFillBorder(year);
  await expectFillBorder(dialog.locator(".select-field__popup"));
  await dialog.getByRole("option", { name: "2026", exact: true }).click();
  await dialog.getByRole("button", { name: /June 1st, 2026/ }).click();
  await expect(rows).toHaveCount(2);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Alina");
  await trigger.click();
  await expect(dialog.getByRole("checkbox", { name: "User" })).toBeChecked();
  await dialog.getByRole("button", { name: "Clear all" }).click();
  await expect(rows).toHaveCount(1);
  await expect(dialog.getByRole("checkbox", { name: "User" })).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(rows).toHaveCount(1);
  await trigger.click();
  await expect(dialog.getByRole("checkbox", { name: "User" })).toBeChecked();
  await dialog.getByText("Status", { exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: "Pending" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(userTile).toHaveCSS("background-color", "rgb(34, 34, 34)");
  await expect(userTile).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(pendingDot).toHaveCSS("background-color", "rgb(255, 177, 36)");
  await dialog.getByRole("button", { name: "Clear all" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Pending" })).not.toBeChecked();
  await expect(pendingDot).toHaveCSS("background-color", "rgb(246, 162, 26)");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await navigation.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("dismisses filters from blank space while leaving the side gutters and calendar scrollable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: {
      user: { id: "admin", username: "admin", role: "admin", status: "active", createdAt: "2026-01-01" },
      accessToken: "test",
      refreshToken: "test",
    },
    version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/api\//, route => route.fulfill({ json: [] }));
  await page.route("**/hubs/**", route => route.abort());
  await page.goto("/user");

  const trigger = page.getByRole("button", { name: "Filters" });
  const dialog = page.getByRole("dialog", { name: "Filters" });
  const blank = dialog.locator(".mobile-user-search__dismiss-area");
  await trigger.click();
  await dialog.getByText("S-Admin", { exact: true }).click();
  const area = (await blank.boundingBox())!;
  const centerX = Math.round(area.x + area.width / 2);
  const centerY = Math.round(area.y + area.height / 2);
  await page.mouse.click(area.x - 4, centerY);
  await page.mouse.click(area.x + area.width + 4, centerY);
  await expect(dialog).toBeVisible();
  await page.mouse.click(centerX, centerY);
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog.getByRole("checkbox", { name: "S-Admin" })).not.toBeChecked();
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  async function gesture(x: number, y: number, distance: number) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    if (distance) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance / 2 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  await gesture(area.x - 4, centerY, -72);
  await gesture(centerX, centerY, 72);
  await expect(dialog).toBeVisible();
  await gesture(centerX, centerY, -72);
  await expect(dialog).toBeHidden();
  await trigger.click();
  await gesture(centerX, centerY, 0);
  await expect(dialog).toBeHidden();

  await page.setViewportSize({ width: 390, height: 440 });
  await trigger.click();
  await dialog.getByText("Joined date", { exact: true }).click();
  const scroll = dialog.locator(".mobile-user-search__content");
  const scrollBox = (await scroll.boundingBox())!;
  await gesture(centerX, Math.round(scrollBox.y + scrollBox.height - 24), -96);
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(dialog).toBeVisible();
});

test("aligns mobile presence badges and updates the online dot without reloading", async ({ page }) => {
  const now = new Date("2026-06-15T12:00:00Z");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem("shinigacim-auth", JSON.stringify({
    state: { user: { id: "viewer", username: "Viewer", role: "user", status: "active", createdAt: "2026-01-01" }, accessToken: "test", refreshToken: "test" },
    version: 0,
  })));
  await page.route(/^https?:\/\/[^/]+\/api\//, route => route.fulfill({
    json: new URL(route.request().url()).pathname === "/api/user"
      ? [
        { id: "alice", username: "Alice", role: "user", status: "active", createdAt: "2026-01-01", lastSeenAt: null },
        { id: "bob", username: "Bob", role: "user", status: "active", createdAt: "2026-01-01", lastSeenAt: "2026-06-15T11:38:00Z" },
        { id: "carol", username: "Carol", role: "user", status: "active", createdAt: "2026-01-01", lastSeenAt: "2026-06-15T08:00:00Z" },
      ]
      : {},
  }));
  await page.route("**/hubs/notifications/negotiate?*", route => route.fulfill({
    json: { negotiateVersion: 1, connectionId: "test", connectionToken: "test", availableTransports: [
      { transport: "WebSockets", transferFormats: ["Text"] },
    ] },
  }));
  const frame = (message: object) => JSON.stringify(message) + "\u001e";
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/hubs\/notifications(?:\?|$)/, route => {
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
  await page.goto("/user");
  const alice = page.getByRole("listitem").filter({ hasText: "Alice" });
  const dot = alice.getByRole("img", { name: "Online" });
  await expect(alice).toBeVisible();
  await expect(dot).toHaveCount(0);
  await expect.poll(() => Boolean(socket)).toBe(true);

  const sendPresence = (online: boolean, seconds: number) => socket!.send(frame({
    type: 1,
    target: "UserPresenceChanged",
    arguments: [{ userId: "alice", username: "Alice", online, lastSeenAt: new Date(now.getTime() + seconds * 1000).toISOString() }],
  }));
  sendPresence(true, 1);
  await expect(dot).toBeVisible();
  for (const badge of [dot, page.getByText("22m", { exact: true }), page.getByText("4h", { exact: true })]) {
    await expect(badge).toBeVisible();
    const [rightInset, bottomInset] = await badge.evaluate((element) => {
      const badgeBox = element.getBoundingClientRect();
      const avatarBox = element.closest("button")!.getBoundingClientRect();
      return [avatarBox.right - badgeBox.right, avatarBox.bottom - badgeBox.bottom];
    });
    expect(rightInset).toBeCloseTo(2);
    expect(bottomInset).toBeCloseTo(2);
  }
  await expect(page.getByText("22m", { exact: true })).toHaveCSS("font-size", "11px");
  sendPresence(false, 2);
  await expect(dot).toHaveCount(0);
  sendPresence(true, 3);
  await expect(dot).toBeVisible();
});
