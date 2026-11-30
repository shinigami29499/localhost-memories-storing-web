import type { HomeLocation } from "../types";
import { TOMTOM_LANGUAGE, TOMTOM_ORIGIN, tomTomKey } from "./tomTomConfig";

export interface LocationSearchResult extends HomeLocation {
  id: string;
  placeName: string;
  classificationCodes?: string[];
}

const SEARCH_ERROR = "Could not search locations. Check your connection and try again.";
const INVALID_RESPONSE = "Location search returned an invalid response. Try again later.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseResult(value: unknown): LocationSearchResult {
  if (!isRecord(value) || typeof value.id !== "string" || !isRecord(value.position) || !isRecord(value.address))
    throw new Error(INVALID_RESPONSE);

  const { lon: longitude, lat: latitude } = value.position;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180)
    throw new Error(INVALID_RESPONSE);

  const poi = isRecord(value.poi) ? value.poi : undefined;
  const classificationCodes = Array.isArray(poi?.classifications)
    ? poi.classifications.flatMap((item: unknown) =>
        isRecord(item) && typeof item.code === "string" && item.code.trim() ? [item.code.trim()] : [])
    : [];
  const address = [
    poi?.name,
    value.address.freeformAddress,
  ].filter((part): part is string => typeof part === "string" && !!part.trim());
  const placeName = [...new Set(address)].join(", ");
  if (!placeName) throw new Error(INVALID_RESPONSE);

  return {
    id: value.id, latitude, longitude, placeName,
    ...(classificationCodes.length > 0 && { classificationCodes }),
  };
}

export async function searchLocations(query: string, signal?: AbortSignal): Promise<LocationSearchResult[]> {
  const text = query.trim();
  if (text.length < 3) throw new Error("Enter at least 3 characters to search.");

  if (!tomTomKey) throw new Error(SEARCH_ERROR);
  const url = new URL(`/search/2/search/${encodeURIComponent(text)}.json`, TOMTOM_ORIGIN);
  url.searchParams.set("key", tomTomKey);
  url.searchParams.set("typeahead", "true");
  url.searchParams.set("limit", "5");
  url.searchParams.set("countrySet", "VN");
  url.searchParams.set("language", TOMTOM_LANGUAGE);
  const timeout = AbortSignal.timeout(10000);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: "omit",
  });
  if (!response.ok) throw new Error(SEARCH_ERROR);
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.results))
    throw new Error(INVALID_RESPONSE);
  return data.results.slice(0, 5).map(parseResult);
}

