// Appearance follows the device until a preference is chosen. Keep older palettes available.
import { useLayoutEffect, useState } from 'react';
const key = 'code-archive.theme.v1';
const choices = ['system', 'light', 'midnight', 'aurora', 'ember'] as const;
type Preference = typeof choices[number];
export const labels = { system: 'Use device setting', light: 'Light', midnight: 'Dark', aurora: 'Aurora', ember: 'Ember' };

function parsePreference(value: string | null): Preference {
  return choices.find(item => item === value) ?? 'system';
}

export function useAppearance() {
  const [preference, setPreference] = useState(() => {
    try { return parsePreference(localStorage.getItem(key)); }
    catch { return 'system'; }
  });
  const [media] = useState(() => matchMedia('(prefers-color-scheme: dark)'));
  const [dark, setDark] = useState(media.matches);
  const theme = preference === 'system' ? dark ? 'midnight' : 'light' : preference;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useLayoutEffect(() => {
    const sync = () => setDark(media.matches);
    const update = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setPreference(parsePreference(event.newValue));
    };
    media.addEventListener('change', sync);
    window.addEventListener('storage', update);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('storage', update);
    };
  }, [media]);

  function choose(value: Preference) {
    setPreference(value);
    try {
      if (value === 'system') localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* The current tab can change appearance even with storage disabled. */ }
  }
  return { theme, preference, choose };
}
