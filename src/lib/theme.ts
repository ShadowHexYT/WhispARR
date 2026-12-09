import { useEffect } from "react";
import type { Data } from "./api";

export function useApplyTheme(data: Data | undefined) {
  const theme = data?.settings.theme ?? "ink";
  const appearance = data?.settings.appearance ?? "dark";
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const mode = appearance === "system" ? (mq.matches ? "light" : "dark") : appearance;
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.mode = mode;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, appearance]);
}
