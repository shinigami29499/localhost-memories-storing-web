import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Search } from "@/components/animate-ui/icons/search";
import { IconButton } from "@/components/ui";
import { MobileSearchBar } from "./MobileSearchBar";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  children?: (dismiss: () => void) => ReactNode;
};

export function MobileHeaderSearch({ label, value, onChange, inputRef, children }: Props) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const searchId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const localInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? localInput;
  const field = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => setHost(document.getElementById("mobile-header-search-action")), []);
  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      trigger.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [open, host, input]);

  const dismiss = (focusTrigger = true) => {
    onChange("");
    restoreFocus.current = focusTrigger;
    setOpen(false);
  };
  const collapseOnBlur = ({ relatedTarget, currentTarget }: FocusEvent<HTMLDivElement>) => {
    if (!open || (relatedTarget && (trigger.current === relatedTarget ||
      field.current?.contains(relatedTarget) || currentTarget.contains(relatedTarget)))) return;
    dismiss(false);
  };

  return <div className="mobile-header-search-scope" onBlur={collapseOnBlur} onKeyDown={(event) => {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    dismiss();
  }}>
    {host && createPortal(<div className="mobile-header-search" data-expanded={open || undefined}>
      <IconButton ref={trigger} className="mobile-flat-icon-button"
        aria-label={label} aria-controls={searchId} aria-expanded={open}
        aria-hidden={open || undefined} tabIndex={open ? -1 : undefined} onClick={() => setOpen(true)}>
        <Search size={20} />
      </IconButton>
      <div ref={field} id={searchId} inert={!open} className="mobile-search-layout mobile-header-search__field"
        onMouseDown={(event) => {
          if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
        }}>
        <MobileSearchBar value={value} onChange={onChange} inputRef={input}
          label={label} clearInside animatePlaceholder={false} onDismiss={() => dismiss()} />
      </div>
    </div>, host)}
    {children?.(() => dismiss(false))}
  </div>;
}
