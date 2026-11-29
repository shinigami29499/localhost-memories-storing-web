const luminanceByChannel = Array.from({ length: 256 }, (_, value) => {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
});

function foregroundFor(elements: Iterable<Element>, imageBounds: DOMRect, { data, width, height }: ImageData) {
  let balance = 0;
  const xScale = width / imageBounds.width;
  const yScale = height / imageBounds.height;
  for (const element of elements) {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const xStart = Math.max(0, Math.floor((left - imageBounds.left) * xScale));
    const xEnd = Math.min(width, Math.ceil((right - imageBounds.left) * xScale));
    const yStart = Math.max(0, Math.floor((top - imageBounds.top) * yScale));
    const yEnd = Math.min(height, Math.ceil((bottom - imageBounds.top) * yScale));
    for (let y = yStart; y < yEnd; y++) {
      for (let x = xStart; x < xEnd; x++) {
        const pixel = (y * width + x) * 4;
        const luminance = .2126 * luminanceByChannel[data[pixel]]
          + .7152 * luminanceByChannel[data[pixel + 1]] + .0722 * luminanceByChannel[data[pixel + 2]];
        // Black and white have equal contrast at this background luminance.
        balance += luminance > .179 ? 1 : -1;
      }
    }
  }
  return balance >= 0 ? "dark" : "light";
}

type CoverRegion = { target: HTMLElement; text: () => Iterable<Element> };

export function observeAlbumCoverContrast(
  image: HTMLImageElement,
  background: HTMLElement,
  regions: CoverRegion[],
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let canRead = Boolean(context);

  const updateContrast = () => {
    if (!image.complete || !image.naturalWidth || image.hidden) return;
    const bounds = image.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    let pixels: ImageData | undefined;
    if (context && canRead) {
      const ratio = Math.min(1, 192 / Math.max(bounds.width, bounds.height));
      canvas.width = Math.max(1, Math.round(bounds.width * ratio));
      canvas.height = Math.max(1, Math.round(bounds.height * ratio));
      const scale = Math.max(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
      const width = image.naturalWidth * scale * canvas.width / bounds.width;
      const height = image.naturalHeight * scale * canvas.height / bounds.height;
      context.fillStyle = getComputedStyle(background).backgroundColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      try {
        pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      } catch {
        canRead = false;
      }
    }

    for (const { target, text } of regions) {
      target.dataset.albumCoverTone = pixels ? foregroundFor(text(), bounds, pixels) : "unreadable";
    }
  };

  const resize = new ResizeObserver(updateContrast);
  const changes = new MutationObserver(updateContrast);
  resize.observe(background);
  changes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mobile-theme"] });
  for (const { target, text } of regions) {
    for (const element of text()) resize.observe(element);
    changes.observe(target, { subtree: true, childList: true, characterData: true });
  }
  image.addEventListener("load", updateContrast);
  updateContrast();

  return () => {
    image.removeEventListener("load", updateContrast);
    resize.disconnect();
    changes.disconnect();
    for (const { target } of regions) delete target.dataset.albumCoverTone;
  };
}

export function retryAlbumCoverWithoutCors(image: HTMLImageElement) {
  if (image.crossOrigin && new URL(image.src).origin !== location.origin) {
    image.removeAttribute("crossorigin");
    return true;
  }
  return false;
}
