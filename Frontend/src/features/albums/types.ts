export type AlbumScope = "mine" | "public" | "all";

export const ALBUM_NAME_MAX_LENGTH = 100;
export const ALBUM_CAPTION_MAX_LENGTH = 4000;

export interface Album {
  id: string;
  name: string;
  caption: string;
  /** Legacy API field. Album access no longer depends on this value. */
  isPublic: boolean;
  owner: { id: string; username: string; avatarSeed?: string | null };
  contributors?: { id: string; username: string; avatarSeed?: string | null }[];
  mediaCount: number;
  imageCount?: number;
  videoCount?: number;
  isFavorited: boolean;
  /** Custom preview when set, otherwise the first image in the album. */
  previewMediaId: string | null;
  previewIsFavorited: boolean;
  customPreviewMediaId: string | null;
  bannerMediaId?: string | null;
  customBannerMediaId?: string | null;
  containsMedia: boolean;
  createdAt: string;
  albumDate?: string | null;
  location?: { latitude: number; longitude: number } | null;
}

export interface AlbumLocationRequestEvent {
  eventId: string;
  albumId: string;
  albumName: string;
  ownerId: string;
  actorId: string;
  username: string;
  type: "location-request";
  created: false;
  createdAt: string;
}

export interface CreateAlbumInput {
  name: string;
  caption?: string;
  albumDate?: string;
}

export interface UpdateAlbumInput {
  name: string;
  previewMediaId: string | null;
  banner?: { mediaId: string | null };
  caption?: string;
  location?: { latitude: number; longitude: number };
}
