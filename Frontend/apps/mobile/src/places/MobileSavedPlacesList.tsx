import type { CSSProperties } from "react";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { StarRating } from "@/features/place/components/StarRating";
import type { SavedPlacesListProps } from "@/pages/place/usePlacePageController";
import { mediaPreviewUrl } from "@/utils/media";

interface MobileSavedPlacesListProps extends SavedPlacesListProps {
  viewMoreLabel: string;
}

export function MobileSavedPlacesList({ places, selectedId, editing, editingId, viewMoreLabel, onSelect }: MobileSavedPlacesListProps) {
  return <ul className="place__list mobile-saved-places">
    {places.map((place) => <li key={place.id}>
      <button type="button" className="place__card mobile-saved-places__card"
        aria-pressed={selectedId === place.id} disabled={editing && editingId !== place.id}
        onClick={() => onSelect(place)}>
        <span className="mobile-saved-places__cover" style={{ "--marker-color": place.markerColor } as CSSProperties}>
          <span className="mobile-saved-places__placeholder" aria-hidden="true">{place.markerIcon}</span>
          {place.mediaIds?.[0] && <LoadingImage src={mediaPreviewUrl(place.mediaIds[0], false, 480)} alt="" loading="lazy"
            decoding="async" onError={(event) => { event.currentTarget.hidden = true; }} />}
          <span className="mobile-saved-places__view-more">{viewMoreLabel}</span>
        </span>
        <span className="place__card-body mobile-saved-places__body">
          <strong className="place__card-name">{place.name}</strong>
          {place.address && <small>{place.address}</small>}
          <StarRating value={place.rating} size="sm" />
          <small className="place__card-owner">{place.owner.username}</small>
        </span>
      </button>
    </li>)}
  </ul>;
}
