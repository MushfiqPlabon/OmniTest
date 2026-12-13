import { createMemo, createSignal, onSettled, untrack } from "solid-js";

type ColorSchemePref = "light dark" | "light" | "dark";

const STORAGE_KEY = "color-scheme";
const NEXT_SCHEME: Record<ColorSchemePref, ColorSchemePref> = {
  "light dark": "light",
  light: "dark",
  dark: "light dark",
};

const parseScheme = (raw: string | null): ColorSchemePref =>
  raw === "light" || raw === "dark" ? raw : "light dark";

function readStoredScheme(): ColorSchemePref {
  try {
    return parseScheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "light dark";
  }
}

function writeMetaScheme(pref: ColorSchemePref): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = pref;
}

const initialSystemDark =
  typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)").matches : false;

const [schemePref, setSchemePref] = createSignal<ColorSchemePref>(readStoredScheme());
const [systemIsDark, setSystemIsDark] = createSignal<boolean>(initialSystemDark);

export const resolvedScheme = createMemo<"light" | "dark">(() => {
  const current = schemePref();
  if (current === "light" || current === "dark") return current;
  return systemIsDark() ? "dark" : "light";
});

function setColorScheme(next: ColorSchemePref): void {
  setSchemePref(next);
  writeMetaScheme(next);
  try {
    if (next === "light dark") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage failures.
  }
}

export function cycleColorScheme(): void {
  setColorScheme(NEXT_SCHEME[untrack(schemePref)]);
}

export function initThemeSync(): void {
  onSettled(() => {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    if (mql.matches !== untrack(systemIsDark)) setSystemIsDark(mql.matches);
    const onMediaChange = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      const synced = parseScheme(e.newValue);
      setSchemePref(synced);
      writeMetaScheme(synced);
    };
    mql.addEventListener("change", onMediaChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mql.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
    };
  });
}

export { schemePref };
