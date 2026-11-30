import type { HomeLocation } from "../types";
import { TOMTOM_LANGUAGE, TOMTOM_ORIGIN, tomTomKey } from "./tomTomConfig";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validCoordinate(point: HomeLocation) {
  return Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}

async function request(path: string, signal?: AbortSignal): Promise<unknown> {
  if (!tomTomKey) throw new Error("Missing TomTom key");
  const url = new URL(path, TOMTOM_ORIGIN);
  url.searchParams.set("key", tomTomKey);
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, {
    credentials: "omit",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error("TomTom request failed");
  return response.json();
}

function joinAddressParts(parts: unknown[]) {
  const seen = new Set<string>();
  const label = [];
  for (const part of parts) {
    if (typeof part !== "string") continue;
    const text = part.trim();
    const key = text.normalize("NFC").toLocaleLowerCase(TOMTOM_LANGUAGE).replace(/\s+/g, " ");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    label.push(text);
  }
  return label.join(", ");
}

export async function reverseGeocode(point: HomeLocation, signal?: AbortSignal): Promise<{
  label: string;
  cityLabel: string | null;
  houseNumber: string | null;
} | null> {
  if (!validCoordinate(point)) throw new Error("Invalid coordinate");
  const data = await request(
    `/search/2/reverseGeocode/${point.latitude},${point.longitude}.json?language=${TOMTOM_LANGUAGE}`,
    signal,
  );
  if (!isRecord(data) || !Array.isArray(data.addresses)) throw new Error("Invalid reverse geocoding response");
  if (data.addresses.length === 0) return null;
  const first: unknown = data.addresses[0];
  if (!isRecord(first) || !isRecord(first.address) || typeof first.address.freeformAddress !== "string")
    throw new Error("Invalid reverse geocoding response");
  const { freeformAddress, streetNumber, municipality,
    countrySubdivisionName, countrySubdivision, country } = first.address;
  const label = joinAddressParts(freeformAddress.split(","));
  if (!label) return null;
  const cityLabel = joinAddressParts([
    municipality ?? countrySubdivisionName ?? countrySubdivision,
    country,
  ]);
  const houseNumber = (typeof streetNumber === "string" ? streetNumber.trim() : "")
    || label.match(/^(?:Số\s+)?(\d+[\p{L}]?(?:[/-]\d+[\p{L}]?)?)(?=,|\s|$)/iu)?.[1];
  return { label, cityLabel: cityLabel || null, houseNumber: houseNumber || null };
}

