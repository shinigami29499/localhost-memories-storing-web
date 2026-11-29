// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { LocaleProvider } from "../../../../../src/context/LocaleContext";
import { useAuthStore } from "../../../../../src/store/authStore";
import { useUploadNotificationStore } from "../../../../../src/features/notifications/uploadNotificationStore";
import { MobileNotificationBell } from "../../../../../apps/mobile/src/MobileNotificationBell";

vi.mock("../../../../../src/components/animate-ui/icons/icon", () => ({ AnimateIcon: ({ children }: { children: ReactNode }) => children }));
vi.mock("../../../../../src/components/animate-ui/icons/bell", () => ({ Bell: () => null }));
vi.mock("../../../../../src/components/ui/LanguageToggleButton", () => ({ LanguageToggleButton: () => null }));

it("announces unread items for the signed-in account and opens the inbox route", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const previousAuth = useAuthStore.getState();
  const previousItems = useUploadNotificationStore.getState().items;
  useAuthStore.setState({ user: { id: "viewer", username: "viewer", role: "user", status: "active", createdAt: "" } });
  useUploadNotificationStore.setState({ items: ["viewer", "other"].map((userId) => ({
    id: `upload:${userId}:batch`, userId, notificationType: "UploadCompleted",
    createdAt: "2026-10-28T00:00:00Z", readAt: null,
  })) });
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  try {
    await act(async () => root.render(
      <LocaleProvider><MemoryRouter><Routes>
        <Route path="/" element={<MobileNotificationBell />} />
        <Route path="/notifications" element={<h1>Inbox route</h1>} />
      </Routes></MemoryRouter></LocaleProvider>,
    ));
    const trigger = element.querySelector("button")!;
    expect(trigger.getAttribute("aria-label")).toBe("Notifications, unread items");
    await act(async () => useUploadNotificationStore.getState().markRead("viewer"));
    expect(trigger.getAttribute("aria-label")).toBe("Notifications");
    await act(async () => trigger.click());
    expect(element.querySelector("h1")?.textContent).toBe("Inbox route");
  } finally {
    await act(async () => root.unmount());
    element.remove();
    useAuthStore.setState(previousAuth);
    useUploadNotificationStore.setState({ items: previousItems });
    vi.unstubAllGlobals();
  }
});
