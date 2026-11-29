const previewSelector = ".album-date-card__preview";
const captionSelector = ".album-date-card .album-date-card__text";
const queueTitleSelector = ".album-date-view__queue > .album-date-view__queue-title";
type Snapshot = { node: HTMLElement; bounds: DOMRect };

export type AlbumCarouselMotion = {
  featured?: Snapshot;
  compact?: Snapshot;
  captions: Snapshot[];
  hasQueue: boolean;
  fadeCaptions: boolean;
};

function previewIn(stage: HTMLElement, slot: "featured" | "compact") {
  return stage.querySelector<HTMLElement>(
    `.album-date-card--${slot}:not(.album-date-card--placeholder) ${previewSelector}:not([inert] *)`,
  );
}

function capture(element: HTMLElement): Snapshot {
  const node = element.cloneNode(true) as HTMLElement;
  const style = getComputedStyle(element);
  node.style.borderRadius = style.borderRadius;
  node.style.backgroundColor = style.backgroundColor;

  // Clones leave their original card and size container during the transition.
  const children = ".album-date-card__name, .album-date-card__owner, .album-date-card__cover-placeholder, .album-date-card__cover-icon";
  const originals = element.querySelectorAll(children);
  node.querySelectorAll<HTMLElement | SVGElement>(children).forEach((child, index) => {
    const { fontSize, fontWeight, lineHeight, letterSpacing, gap, padding, inlineSize, blockSize } = getComputedStyle(originals[index]);
    Object.assign(child.style, { fontSize, fontWeight, lineHeight, letterSpacing, gap, padding });
    if (child instanceof SVGElement) Object.assign(child.style, { inlineSize, blockSize });
  });
  return { node, bounds: element.getBoundingClientRect() };
}

export function captureAlbumCarousel(stage: HTMLElement, { hideQueue, fadeCaptions }: {
  hideQueue: boolean;
  fadeCaptions: boolean;
}): AlbumCarouselMotion {
  const featured = previewIn(stage, "featured");
  const compact = previewIn(stage, "compact");
  return {
    featured: featured ? capture(featured) : undefined,
    compact: compact ? capture(compact) : undefined,
    captions: fadeCaptions ? Array.from(stage.querySelectorAll<HTMLElement>(
      hideQueue ? `${captionSelector}, ${queueTitleSelector}` : captionSelector,
    ), capture) : [],
    hasQueue: Boolean(compact),
    fadeCaptions,
  };
}

export function animateAlbumCarousel(stage: HTMLElement, overlay: HTMLElement, previous: AlbumCarouselMotion) {
  const bounds = overlay.getBoundingClientRect();
  const position = (rect: DOMRect) => ({
    left: `${rect.left - bounds.left}px`,
    top: `${rect.top - bounds.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  const featured = previewIn(stage, "featured");
  const compact = previewIn(stage, "compact");
  const hasCover = Boolean(
    (previous.featured && !previous.featured.node.hasAttribute("data-empty"))
    || (featured && !featured.hasAttribute("data-empty")),
  );
  const details = stage.querySelector<HTMLElement>(".album-date-card--featured .album-date-card__contributors");
  if (details) {
    const rect = details.getBoundingClientRect();
    const left = rect.left - bounds.left;
    const right = rect.right - bounds.left;
    const top = rect.top - bounds.top;
    const bottom = rect.bottom - bounds.top;
    overlay.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${left}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${top}px, ${left}px ${top}px)`;
  }
  const animations: Animation[] = [];
  const animate = (element: HTMLElement, frames: Keyframe[], length: number, delay = 0, timing = "ease-in-out") => {
    animations.push(element.animate(frames, { duration: length, delay, easing: timing, fill: "both" }));
  };
  const fadeOut = (element: HTMLElement) => animate(element, [{ opacity: 1 }, { opacity: 0 }], 140);
  const fadeIn = (element: HTMLElement) => animate(element, [{ opacity: 0 }, { opacity: 1 }], 240, 120);

  const snapshots = [previous.featured, previous.compact, ...previous.captions];
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    if (!hasCover && (snapshot === previous.featured || snapshot === previous.compact)) continue;
    const { node, bounds: from } = snapshot;
    Object.assign(node.style, position(from), { position: "absolute", margin: "0", aspectRatio: "auto" });
    overlay.append(node);
    if (snapshot === previous.featured || snapshot === previous.compact) {
      animate(node, [{ opacity: 1 }, { opacity: 0 }], 360);
    } else fadeOut(node);
  }

  if (hasCover) {
    for (const preview of [featured, compact]) {
      if (preview) animate(preview, [{ opacity: 0 }, { opacity: 1 }], 360);
    }
  }
  if (previous.fadeCaptions) {
    stage.querySelectorAll<HTMLElement>(previous.hasQueue ? captionSelector : `${captionSelector}, ${queueTitleSelector}`).forEach(fadeIn);
  }

  let active = true;
  const cleanup = () => {
    if (!active) return;
    active = false;
    animations.forEach((animation) => animation.cancel());
    overlay.replaceChildren();
    overlay.style.removeProperty("clip-path");
  };
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(cleanup);
  return cleanup;
}
