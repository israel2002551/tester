import { authReady } from './auth.js';

// The festive seasons an admin can switch on from the Branding tab (app.js
// reads this list through window.BuysellFestive). Each has a banner message,
// a falling effect and the decorations hanging under the banner
// (src/components/FestiveDecorations.jsx, src/styles/festive.css).
export const FESTIVE_THEMES = [
  {
    key: 'christmas',
    label: 'Christmas',
    icon: '🎄',
    message: 'Merry Christmas from BUYSELL! 🎄 Festive deals all season long.',
    particles: 'snow',
    garland: 'lights',
  },
  {
    key: 'newyear',
    label: 'New Year',
    icon: '🎆',
    message: () => `Happy New Year ${newYear()}! 🎆 Start the year with great deals on BUYSELL.`,
    particles: 'confetti',
    garland: 'stars',
  },
  {
    key: 'valentine',
    label: "Valentine's Day",
    icon: '💝',
    message: "Happy Valentine's Day! 💝 Find the perfect gift for your loved ones.",
    particles: 'hearts',
    garland: 'hearts',
  },
  {
    key: 'easter',
    label: 'Easter',
    icon: '🐣',
    message: 'Happy Easter from BUYSELL! 🐣 Celebrate with something new.',
    particles: 'petals',
    garland: 'eggs',
  },
  {
    key: 'eid',
    label: 'Eid / Sallah',
    icon: '🌙',
    message: 'Eid Mubarak! Barka da Sallah 🌙 Celebrate with BUYSELL.',
    particles: 'stars',
    garland: 'lanterns',
  },
  {
    key: 'independence',
    label: 'Independence Day',
    // Not the flag emoji: Windows shows it as the letters "NG".
    icon: '💚',
    message: 'Happy Independence Day, Nigeria! 💚🤍💚 Proudly Nigerian deals on BUYSELL.',
    particles: 'confetti-ng',
    garland: 'bunting',
  },
  {
    key: 'blackfriday',
    label: 'Black Friday',
    icon: '🖤',
    message: 'Black Friday deals are live on BUYSELL! 🖤 Grab them before they go.',
    particles: 'sparkles',
    garland: 'none',
  },
];

const CACHE_KEY = 'bs_festive_theme_v1';
// Visitors re-check at most every 5 minutes; the admin's own browser updates
// at once (the 'buysell:festive-theme' event).
const CACHE_MS = 5 * 60 * 1000;

function newYear() {
  const now = new Date();
  return now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
}

export function festiveTheme(key) {
  return FESTIVE_THEMES.find(theme => theme.key === key) || null;
}

export function festiveMessage(theme, custom) {
  const text = String(custom || '').trim();
  if (text) return text;
  return typeof theme?.message === 'function' ? theme.message() : theme?.message || '';
}

function normalise(value, updatedAt) {
  const theme = festiveTheme(value?.theme) ? value.theme : 'off';
  return {
    theme,
    message: typeof value?.message === 'string' ? value.message.slice(0, 160) : '',
    effects: value?.effects !== false,
    updated_at: updatedAt || value?.updated_at || '',
  };
}

export function readCachedFestive() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return cached?.setting ? { setting: normalise(cached.setting), fresh: Date.now() - Number(cached.at || 0) < CACHE_MS } : null;
  } catch {
    return null;
  }
}

export function cacheFestive(setting) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), setting }));
  } catch {
    // Private windows: the theme just loads on each visit.
  }
}

/** The current festive setting from the database, or null if it can't be read. */
export async function fetchFestiveSetting() {
  try {
    // After sign-in has set up the shared client, so page start-up isn't slowed.
    const db = await authReady;
    if (!db) return null;
    const { data, error } = await db.from('site_settings').select('value,updated_at').eq('key', 'festive_theme').maybeSingle();
    if (error) return null;
    const setting = normalise(data?.value || {}, data?.updated_at);
    cacheFestive(setting);
    return setting;
  } catch {
    return null;
  }
}

export { normalise as normaliseFestiveSetting };
