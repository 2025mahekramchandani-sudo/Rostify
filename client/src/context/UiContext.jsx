import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { currentMonth, isMonth } from '../utils/format';

const UiContext = createContext(null);

const STORAGE_KEY = 'rostify.selectedMonth';
const THEME_KEY = 'rostify.theme';

function initialTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* storage may be unavailable */
  }
  const attr = typeof document !== 'undefined' ? document.documentElement.dataset.theme : null;
  return attr === 'dark' ? 'dark' : 'light';
}

function initialMonth() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isMonth(stored)) return stored;
  } catch {
    /* storage may be unavailable */
  }
  return currentMonth();
}

export function UiProvider({ children }) {
  const [month, setMonthState] = useState(initialMonth);
  const [theme, setThemeState] = useState(initialTheme);
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, month);
    } catch {
      /* ignore */
    }
  }, [month]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  const setMonth = useCallback((next) => {
    if (isMonth(next)) setMonthState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (message, tone = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((list) => [...list.slice(-3), { id, message: String(message), tone }]);
      const timer = setTimeout(() => dismiss(id), tone === 'error' ? 6500 : 4200);
      timers.current.set(id, timer);
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (message) => pushToast(message, 'success'),
      error: (message) => pushToast(message, 'error'),
      info: (message) => pushToast(message, 'info'),
      warning: (message) => pushToast(message, 'warning'),
    }),
    [pushToast]
  );

  const value = useMemo(
    () => ({ month, setMonth, theme, toggleTheme, toasts, toast, dismissToast: dismiss }),
    [month, setMonth, theme, toggleTheme, toasts, toast, dismiss]
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi() {
  const context = useContext(UiContext);
  if (!context) throw new Error('useUi must be used inside UiProvider');
  return context;
}
