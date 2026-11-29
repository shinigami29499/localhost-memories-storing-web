import { useEffect, useRef, useState, type ReactNode } from "react";
import { UI_TIMING } from "../../config/uiTiming";
import "./ui-resource-progress.css";

export function UiResourceProgress({ label, heading, loaded = 0, total = 1, stepped, complete }: {
  label: string;
  heading?: ReactNode;
  loaded?: number;
  total?: number;
  stepped?: boolean;
  complete?: boolean;
}) {
  const [percent, setPercent] = useState(0);
  const target = Math.min(99, Math.floor(loaded * 100 / total));
  const targetRef = useRef(target);
  useEffect(() => { targetRef.current = target; }, [target]);
  useEffect(() => {
    if (!stepped || complete) return;
    const stepMs = UI_TIMING.LOADING_MIN_VISIBLE / 100;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const ceiling = Math.min(targetRef.current, Math.floor((performance.now() - start) / stepMs));
      setPercent((value) => value < ceiling ? value + 1 : value);
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [stepped, complete]);

  return (
    <div className="ui-resource-progress">
      {heading !== null && <span className="ui-resource-progress__title" aria-hidden="true">{heading ?? label}</span>}
      <progress aria-label={label} value={stepped ? (complete ? 100 : percent) : loaded} max={stepped ? 100 : total} />
    </div>
  );
}
