import { forwardRef, useState, type ImgHTMLAttributes } from "react";
import "./loading-image.css";

type LoadingImageProps = ImgHTMLAttributes<HTMLImageElement>;

const ImageWithLoadingState = forwardRef<HTMLImageElement, LoadingImageProps>(function ImageWithLoadingState(
  { className, onLoad, onError, ...props }, ref,
) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  return <img {...props} ref={ref} className={["loading-image", className].filter(Boolean).join(" ")}
    data-image-state={state}
    onLoad={(event) => {
      setState("loaded");
      onLoad?.(event);
    }}
    onError={(event) => {
      setState("error");
      onError?.(event);
    }} />;
});

export const LoadingImage = forwardRef<HTMLImageElement, LoadingImageProps>(function LoadingImage(props, ref) {
  return <ImageWithLoadingState key={props.src} {...props} ref={ref} />;
});
