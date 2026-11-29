import { createContext, useContext, type RefObject } from "react";

type MobileSearchContextValue = {
  value: string;
  setValue: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  calendarRef: RefObject<HTMLButtonElement | null>;
  calendarAction: RefObject<(() => void) | null>;
  filterRef: RefObject<HTMLButtonElement | null>;
  filterAction: RefObject<(() => void) | null>;
};

export const MobileSearchContext = createContext<MobileSearchContextValue | null>(null);

export function useMobileSearch() {
  const context = useContext(MobileSearchContext);
  if (!context) throw new Error("Mobile search requires MobileSearchLayout");
  return context;
}
