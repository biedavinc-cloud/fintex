import { createContext, useCallback, useContext, useEffect, useState } from "react";

// Day / night theme for the whole site and platform. The visitor's choice is kept (localStorage + cookie); until
// they choose, the public site opens in day mode and the trading platform / back-office in night mode.
const STORAGE_KEY = "fintex-theme";
const ThemeContext = createContext({ theme: "dark", chosen: false, toggle: () => {}, setTheme: () => {}, setAreaDefault: () => {} });

function readChoice() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    /* storage blocked */
  }
  const match = /(?:^|;\s*)fx_theme=(dark|light)/.exec(document.cookie);
  return match ? match[1] : null;
}

function apply(theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

export function ThemeProvider({ children }) {
  const [choice, setChoice] = useState(null);
  const [areaDefault, setAreaDefault] = useState(null);
  const [theme, setThemeState] = useState("dark");

  useEffect(() => {
    setChoice(readChoice());
    setThemeState(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  useEffect(() => {
    const next = choice ?? areaDefault;
    if (!next) return;
    setThemeState(next);
    apply(next);
  }, [choice, areaDefault]);

  const setTheme = useCallback((next) => {
    setChoice(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* the session still switches */
    }
    document.cookie = `fx_theme=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const toggle = useCallback(() => setTheme(theme === "dark" ? "light" : "dark"), [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, chosen: Boolean(choice), toggle, setTheme, setAreaDefault }}>{children}</ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);

// Called by the layouts: "light" for the public site, "dark" for the platform (used only without a choice).
export function useAreaTheme(area) {
  const { setAreaDefault } = useTheme();
  useEffect(() => {
    setAreaDefault(area);
  }, [area, setAreaDefault]);
}

// Inline script run before the first paint (no flash): the choice, else the default of the page's area.
export const THEME_BOOT_SCRIPT = `(function(){try{var c=null;try{c=localStorage.getItem("${STORAGE_KEY}")}catch(e){}if(c!=="dark"&&c!=="light"){var m=/(?:^|;\\s*)fx_theme=(dark|light)/.exec(document.cookie);c=m?m[1]:null}if(!c){c=/^\\/(accounts|markets|platforms)?\\/?$/.test(location.pathname)?"light":"dark"}var d=document.documentElement;if(c==="dark")d.classList.add("dark");else d.classList.remove("dark");d.style.colorScheme=c}catch(e){}})();`;
