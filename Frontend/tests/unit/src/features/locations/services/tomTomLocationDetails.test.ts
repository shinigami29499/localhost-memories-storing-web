import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reverseGeocode } from "../../../../../../src/features/locations/services/tomTomLocationDetails";

vi.mock("../../../../../../src/features/locations/services/tomTomConfig", () => ({
  TOMTOM_ORIGIN: "https://api.tomtom.com", TOMTOM_LANGUAGE: "vi-VN", tomTomKey: "fixture-key",
}));

const origin = { latitude: 21, longitude: 105 };
const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("TomTom location details", () => {
  it("requests and maps an address, including empty results", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      addresses: [{ address: { freeformAddress: "8 Le Lai, Hoan Kiem, Hanoi, HOAN KIEM, Hanoi", streetNumber: "8" } }],
    }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ addresses: [] }) });
    expect(await reverseGeocode(origin)).toEqual({
      label: "8 Le Lai, Hoan Kiem, Hanoi", cityLabel: null, houseNumber: "8",
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.pathname).toBe("/search/2/reverseGeocode/21,105.json");
    expect(url.searchParams.get("language")).toBe("vi-VN");
    expect(url.searchParams.get("key")).toBe("fixture-key");
    expect(options.credentials).toBe("omit");
    expect(await reverseGeocode(origin)).toBeNull();
  });

  it("uses city and country instead of district-level address fields", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      addresses: [{ address: {
        freeformAddress: "8 Xuan Dieu, Quang An, Tay Ho, Hanoi, Vietnam",
        municipalitySubdivision: "Tay Ho", municipality: "Hanoi", country: "Vietnam",
      } }],
    }) });

    await expect(reverseGeocode(origin)).resolves.toMatchObject({ cityLabel: "Hanoi, Vietnam" });
  });

  it("rejects malformed, HTTP, and network failures without treating them as empty", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ addresses: [{}] }) })
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new TypeError("offline"));
    await expect(reverseGeocode(origin)).rejects.toThrow("Invalid reverse");
    await expect(reverseGeocode(origin)).rejects.toThrow("TomTom request failed");
    await expect(reverseGeocode(origin)).rejects.toThrow("offline");
  });

  it("forwards cancellation and rejects invalid coordinates before fetching", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ addresses: [] }) });
    const controller = new AbortController();
    await reverseGeocode(origin, controller.signal);
    controller.abort();
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    await expect(reverseGeocode({ latitude: NaN, longitude: 0 })).rejects.toThrow("Invalid coordinate");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
