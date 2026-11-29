// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MobilePlacePage } from "../../../../../apps/mobile/src/places/MobilePlacePage";

const controls = vi.hoisted(() => ({ select: vi.fn(), changeView: vi.fn(), nextPage: vi.fn(), search: vi.fn(), setRating: vi.fn() }));
vi.mock("../../../../../src/pages/place/usePlacePageController", () => ({
  emptyValues: {},
  usePlacePageController: () => ({
    t: (value: string) => value, isMobile: true, view: "saved", saved: true,
    requestView: controls.changeView, selectPlace: controls.select,
    activeRating: 0, setActiveRating: controls.setRating, placeSearch: "", setPlaceSearch: controls.search,
    historySearch: "", query: {}, mapPlacesQuery: {},
    savedPlaces: { hasNextPage: true, fetchNextPage: controls.nextPage, data: { pages: [{ total: 1 }] } },
    places: [{ id: "one", name: "Place", address: "Address", markerColor: "red", markerIcon: "X", owner: { username: "Owner" }, rating: 3, mediaIds: [] }],
    filteredPlaces: [{ id: "one", name: "Place", address: "Address", markerColor: "red", markerIcon: "X", owner: { username: "Owner" }, rating: 3, mediaIds: [] }],
  }),
}));
vi.mock("../../../../../src/hooks/PushTransition", () => ({ PushTransition: () => null }));
vi.mock("../../../../../apps/mobile/src/layout/MobileSearchLayout", () => ({
  useMobileSearch: () => ({ value: "coffee" }),
}));
vi.mock("../../../../../src/components/ui/PageHighlightBar", () => ({ PageHighlightBar: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../../../../../apps/mobile/src/layout/MobilePageActionBar", () => ({ PageActionBar: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../../../../../src/components/animate-ui/icons/icon", () => ({ AnimateIcon: ({ children }: { children: ReactNode }) => children }));
vi.mock("../../../../../src/components/animate-ui/icons/star", () => ({ Star: () => <svg /> }));
vi.mock("../../../../../src/components/animate-ui/icons/search", () => ({ Search: () => <svg /> }));
vi.mock("../../../../../src/features/place/components/StarRating", () => ({ StarRating: () => <span>Rating</span> }));

afterEach(() => vi.unstubAllGlobals());

it("keeps the saved-place content hidden while forwarding the shared search", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.values(controls).forEach((mock) => mock.mockReset());
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<MobilePlacePage />));
  expect(container.textContent).not.toContain("PlaceAddress");
  expect(container.textContent).not.toContain("4+ stars");
  expect(container.textContent).not.toContain("Load more places");
  expect(controls.search).toHaveBeenCalledWith("coffee");
  await act(async () => root.unmount());
  container.remove();
});
