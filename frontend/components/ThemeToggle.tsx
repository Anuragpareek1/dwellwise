"use client";

import { useEffect, useState } from "react";

import { IconMoon, IconSun } from "./Icons";

export function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("dw-theme", next);
    } catch {
      // private mode: the choice lasts for this page only
    }
    setTheme(next);
  }

  const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="flex h-8 w-full items-center gap-2 whitespace-nowrap rounded-md px-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
    >
      {theme === "dark" ? <IconSun className="h-4 w-4" /> : <IconMoon className="h-4 w-4" />}
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </button>
  );
}
