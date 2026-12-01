import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const THEME_KEY = 'theme';
const DARK_THEME = 'dark';
const LIGHT_THEME = 'light';

/**
 * Floating dark/light theme switcher — accessible on both mobile and desktop (fixes B10).
 */
export default function SwitchTheme() {
  const [theme, setTheme] = useState<'dark' | 'light' | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      // ignore storage errors
    }
    const systemPrefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialTheme: 'dark' | 'light' =
      saved === DARK_THEME || saved === LIGHT_THEME
        ? saved
        : systemPrefersDark
        ? DARK_THEME
        : LIGHT_THEME;

    document.documentElement.classList.toggle(DARK_THEME, initialTheme === DARK_THEME);
    setTheme(initialTheme);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === DARK_THEME ? LIGHT_THEME : DARK_THEME;
    setTheme(nextTheme);
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // ignore storage errors
    }
    document.documentElement.classList.toggle(DARK_THEME, nextTheme === DARK_THEME);
  };

  if (theme === null) return null;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="fixed z-50 top-5 right-3 sm:right-5 p-2 rounded-full bg-muted-foreground/40 backdrop-blur-md border border-border/60 hover:bg-muted-foreground/60 text-headings transition-colors cursor-pointer"
      aria-label={`Switch to ${theme === DARK_THEME ? 'light' : 'dark'} theme`}
      title={`Switch to ${theme === DARK_THEME ? 'light' : 'dark'} theme`}
    >
      {theme === DARK_THEME ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
    </button>
  );
}
