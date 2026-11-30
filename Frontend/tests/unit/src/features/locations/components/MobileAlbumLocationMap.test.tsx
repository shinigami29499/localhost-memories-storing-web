// @vitest-environment jsdom
import { act, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { MobileAlbumLocationMap } from "../../../../../../apps/mobile/src/gallery/MobileAlbumLocationMap";
import { reverseGeocode } from "../../../../../../src/features/locations/services/tomTomLocationDetails";

vi.mock("@/features/locations/components/TomTomMap", () => ({
  default: ({ children, onLoad, ref }: { children: ReactNode; onLoad: (event: { target: { jumpTo: () => void } }) => void; ref: { current: { jumpTo: () => void } | null } }) => {
    useEffect(() => {
      ref.current = { jumpTo: vi.fn() };
      onLoad({ target: ref.current });
    }, []);
    return <div>{children}</div>;
  },
  Marker: ({ children }: { children: ReactNode }) => <div data-marker>{children}</div>,
  useMap: () => ({ current: null }),
  requestMapPosition: vi.fn(),
}));
vi.mock("@/features/locations/services/tomTomConfig", () => ({ tomTomKey: "fixture" }));
vi.mock("@/features/locations/services/tomTomLocationDetails", () => ({
  reverseGeocode: vi.fn(),
}));
vi.mock("@/context/LocaleContext", () => ({ useLocale: () => ({ t: (text: string) => text }) }));
vi.mock("@/store/animationStore", () => ({ useAnimationStore: (selector: any) => selector({ enabled: false }) }));
vi.mock("../../../../../../apps/mobile/src/places/MobileLocationSearch", () => ({ MobileLocationSearch: () => null }));

afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("shows the saved marker when reverse geocoding returns no address", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(reverseGeocode).mockResolvedValue(null);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<QueryClientProvider client={client}>
    <MobileAlbumLocationMap location={{ latitude: 21.1, longitude: 105.1 }} owner={{ id: "owner", username: "Jo" }} editing readOnly />
  </QueryClientProvider>));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  expect(document.body.textContent).toContain("No address found for this location.");
  expect(document.body.querySelector("[data-marker]")).not.toBeNull();
  await act(async () => root.unmount());
  client.clear();
});

it("offers address retry in the viewer after reverse geocoding fails", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(reverseGeocode).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({
    label: "Hanoi", cityLabel: null, houseNumber: null,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<QueryClientProvider client={client}>
    <MobileAlbumLocationMap location={{ latitude: 21.1, longitude: 105.1 }} owner={{ id: "owner", username: "Jo" }} editing readOnly />
  </QueryClientProvider>));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  expect(document.body.textContent).toContain("Could not find address");
  const button = (text: string) => [...document.body.querySelectorAll("button")].find((item) => item.textContent === text)!;
  await act(async () => button("Try again").click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  expect(document.body.textContent).toContain("Hanoi");
  await act(async () => root.unmount());
  client.clear();
});
