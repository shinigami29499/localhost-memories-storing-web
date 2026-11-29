// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoadingImage } from "../../../../../src/components/ui/LoadingImage";

describe("LoadingImage", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("tracks each image independently and resets when its source changes", () => {
    const onLoad = vi.fn();
    const render = (src: string) => act(() => root.render(<>
      <LoadingImage src={src} alt="First" onLoad={onLoad} />
      <LoadingImage src="/second" alt="Second" />
    </>));
    render("/first");
    let images = container.querySelectorAll("img");
    expect(images[0].dataset.imageState).toBe("loading");
    expect(images[1].dataset.imageState).toBe("loading");
    act(() => images[0].dispatchEvent(new Event("load")));
    expect(images[0].dataset.imageState).toBe("loaded");
    expect(images[1].dataset.imageState).toBe("loading");
    expect(onLoad).toHaveBeenCalledOnce();
    render("/third");
    images = container.querySelectorAll("img");
    expect(images[0].dataset.imageState).toBe("loading");
    expect(images[1].dataset.imageState).toBe("loading");
  });

  it("clears the placeholder and forwards failures", () => {
    const onError = vi.fn();
    act(() => root.render(<LoadingImage src="/missing" alt="Missing" onError={onError} />));
    const image = container.querySelector("img")!;
    act(() => image.dispatchEvent(new Event("error")));
    expect(image.dataset.imageState).toBe("error");
    expect(onError).toHaveBeenCalledOnce();
  });
});
