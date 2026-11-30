import type { ReactNode } from "react";
import "./mobile-filter-pills.css";

export function MobileFilterPill({ selected, onSelect, children }: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return <button type="button" className="mobile-filter-pill" aria-pressed={selected} onClick={onSelect}>
    <span>{children}</span>
  </button>;
}
