import { atom } from "jotai";
import type { StreamState } from "@/lib/client";

export type CarbonThemeName = "g10" | "g100";

const THEME_STORAGE_KEY = "jobshop-carbon-theme";

function readInitialTheme(): CarbonThemeName {
  if (typeof window === "undefined") return "g100";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "g10" || stored === "g100") return stored;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "g10" : "g100";
}

const baseThemeAtom = atom<CarbonThemeName>(readInitialTheme());

export const carbonThemeAtom = atom(
  (get) => get(baseThemeAtom),
  (_get, set, next: CarbonThemeName) => {
    set(baseThemeAtom, next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  },
);

export const sideNavExpandedAtom = atom<boolean>(true);
export const inspectedTicketIdAtom = atom<string | null>(null);
export const draftRefsAtom = atom<string[]>([]);
export const createRoomOpenAtom = atom<boolean>(false);
export const liveConnectionAtom = atom<StreamState>("connecting");
export const liveErrorAtom = atom<string>("");
export const liveFallbackFetchAtom = atom<boolean>(false);
