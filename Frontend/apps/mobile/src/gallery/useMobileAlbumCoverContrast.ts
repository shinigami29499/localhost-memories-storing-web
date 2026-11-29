import { useLayoutEffect, type RefObject } from "react";
import { observeAlbumCoverContrast, retryAlbumCoverWithoutCors } from "@/features/albums/components/albumCoverContrast";

export function useMobileAlbumCoverContrast(coverRef: RefObject<HTMLElement | null>, coverUrl?: string) {
  useLayoutEffect(() => {
    const cover = coverRef.current;
    const image = cover?.querySelector("img");
    if (!coverUrl || !cover || !image) return;

    const labels = cover.closest(".app-shell__main")?.querySelector<HTMLElement>(".mobile-shell-header__labels");
    const regions = [{ target: cover, text: () => cover.querySelectorAll(".mobile-album-detail__cover-text > *") }];
    if (labels) {
      regions.push({ target: labels, text: () => labels.querySelectorAll(
        ".mobile-page-title, .mobile-shell-header__username, .mobile-shell-header__role",
      ) });
    }

    const onLoad = () => { image.hidden = false; };
    const onError = () => {
      image.hidden = true;
      retryAlbumCoverWithoutCors(image);
    };
    image.addEventListener("load", onLoad);
    image.addEventListener("error", onError);
    if (image.complete) {
      if (image.naturalWidth) onLoad();
      else onError();
    }
    const stopObserving = observeAlbumCoverContrast(image, cover, regions);

    return () => {
      image.removeEventListener("load", onLoad);
      image.removeEventListener("error", onError);
      stopObserving();
    };
  }, [coverRef, coverUrl]);
}
