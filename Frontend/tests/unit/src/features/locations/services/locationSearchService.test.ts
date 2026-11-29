import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchLocations } from "../../../../../../src/features/locations/services/locationSearchService";

vi.mock(import("../../../../../../src/features/locations/services/tomTomConfig"), async (importOriginal) => ({
  ...await importOriginal(),
  tomTomKey: "fixture-key",
}));

const feature = {
  id: "hanoi",
  position: { lon: 105.854041, lat: 21.0283334 },
  address: { freeformAddress: "Hanoi, Vietnam" },
};

describe("searchLocations", () => {
  const fetch = vi.fn();
  const respond = (features: unknown[]) => fetch.mockResolvedValue({
    ok: true, json: async () => ({ results: features }),
  });

  beforeEach(() => {
    vi.stubGlobal("fetch", fetch);
    respond([feature]);
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it("searches TomTom without application credentials and preserves coordinate order", async () => {
    expect(await searchLocations("  Hanoi & cafes  ")).toEqual([{
      id: "hanoi",
      latitude: 21.0283334,
      longitude: 105.854041,
      placeName: "Hanoi, Vietnam",
    }]);
    const [url, options] = fetch.mock.calls[0];
    expect(url.origin).toBe("https://api.tomtom.com");
    expect(url.pathname).toBe("/search/2/search/Hanoi%20%26%20cafes.json");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "fixture-key", typeahead: "true", limit: "5", countrySet: "VN", language: "vi-VN",
    });
    expect(options.credentials).toBe("omit");
    expect(options.headers).toBeUndefined();
  });

  it("includes street and house number to distinguish places with the same name", async () => {
    respond([{ ...feature, poi: { name: "Cafe" }, address: { freeformAddress: "12 Main Street, Hanoi" } }]);
    expect(await searchLocations("Cafe")).toEqual([expect.objectContaining({
      placeName: "Cafe, 12 Main Street, Hanoi",
    })]);
  });

  it("accepts empty results and limits result count to five", async () => {
    respond([]);
    expect(await searchLocations("Nowhere")).toEqual([]);
    respond(Array.from({ length: 8 }, () => feature));
    expect(await searchLocations("Hanoi")).toHaveLength(5);
  });

  it.each(["", " ", "ab"])("rejects short query %s without an HTTP request", async (query) => {
    await expect(searchLocations(query)).rejects.toThrow("Enter at least 3 characters");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { ...feature, position: null },
    { ...feature, position: { lon: 181, lat: 21 } },
    { ...feature, position: { lon: 105, lat: -91 } },
    { ...feature, position: { lon: "105", lat: 21 } },
    { ...feature, position: { lon: 105, lat: NaN } },
    { ...feature, address: {} },
  ])("rejects malformed provider features instead of selecting an invalid point", async (invalid) => {
    respond([invalid]);
    await expect(searchLocations("Hanoi")).rejects.toThrow("invalid response");
  });

  it("rejects malformed response collections", async () => {
    fetch.mockResolvedValue({ ok: true, json: async () => ({ results: {} }) });
    await expect(searchLocations("Hanoi")).rejects.toThrow("invalid response");
  });

  it("surfaces HTTP and network failures instead of returning empty results", async () => {
    fetch.mockResolvedValue({ ok: false, status: 429 });
    await expect(searchLocations("Hanoi")).rejects.toThrow("Could not search locations");
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(searchLocations("Hanoi")).rejects.toThrow("Failed to fetch");
  });

  it("forwards cancellation to the HTTP request", async () => {
    const controller = new AbortController();
    await searchLocations("Hanoi", controller.signal);
    const signal: AbortSignal = fetch.mock.calls[0][1].signal;
    controller.abort();
    expect(signal.aborted).toBe(true);
  });
});
