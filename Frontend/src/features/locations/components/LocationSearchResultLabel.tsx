import { BedDouble, Coffee, Fuel, Hospital, Landmark, MapPin, ShoppingBag, TrainFront, Trees, Utensils } from "lucide-react";
import type { LocationSearchResult } from "../services/locationSearchService";
import "./locationSearchResultLabel.css";

const categories = [
  { codes: ["CAFE_PUB", "COFFEE_SHOP"], icon: Coffee, color: "food" },
  { codes: ["RESTAURANT"], icon: Utensils, color: "food" },
  { codes: ["HOTEL_MOTEL", "HOTEL"], icon: BedDouble, color: "service" },
  { codes: ["SHOP", "SHOPPING_CENTER"], icon: ShoppingBag, color: "service" },
  { codes: ["PETROL_STATION"], icon: Fuel, color: "service" },
  { codes: ["RAILWAY_STATION", "RAILROAD_STATION"], icon: TrainFront, color: "service" },
  { codes: ["HOSPITAL"], icon: Hospital, color: "health" },
  { codes: ["PARK_RECREATION_AREA", "PARK_AND_RECREATION_AREA", "NATIONAL_PARK"], icon: Trees, color: "outdoors" },
  { codes: ["MUSEUM", "HISTORIC_SITE", "IMPORTANT_TOURIST_ATTRACTION", "TOURIST_ATTRACTION"], icon: Landmark, color: "culture" },
];

export function LocationSearchResultLabel({ placeName, classificationCodes }: LocationSearchResult) {
  const category = categories.find(({ codes }) => classificationCodes?.some((code) => codes.includes(code)));
  const Icon = category?.icon ?? MapPin;
  return (
    <span className="location-result-label">
      <span className="location-result-label__icon" data-color={category?.color} aria-hidden="true">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="location-result-label__text">{placeName}</span>
    </span>
  );
}
