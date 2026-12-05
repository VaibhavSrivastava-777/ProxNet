"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: Theme;
  resolved: "light" | "dark";
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolved: "light",
  setTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");
  // Wait for the saved theme before applying anything, so the default "system"
  // value never overwrites the theme the inline script already set.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stored: Theme | null = null;
    try {
      stored = localStorage.getItem("proxnet-theme") as Theme | null;
    } catch {
      // Storage can be blocked. Fall back to the system theme.
    }
    if (stored) setThemeState(stored);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    function resolve() {
      if (theme === "system") {
        const sys = window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
        setResolved(sys);
        document.documentElement.setAttribute("data-theme", sys);
      } else {
        setResolved(theme);
        document.documentElement.setAttribute("data-theme", theme);
      }
    }
    resolve();

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => {
      if (theme === "system") resolve();
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme, ready]);

  function setTheme(t: Theme) {
    setThemeState(t);
    localStorage.setItem("proxnet-theme", t);
  }

  return (
    <ThemeContext.Provider value={{ theme, resolved, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}
