import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  cacheFestive,
  festiveMessage,
  festiveTheme,
  fetchFestiveSetting,
  normaliseFestiveSetting,
  readCachedFestive,
} from '../lib/festiveThemes.js';
import { startFestiveParticles } from '../lib/festiveParticles.js';

// Spacing of the decorations hanging under the banner (one dip of the wire).
const SLOT = 56;

function bannerHost() {
  let host = document.getElementById('festive-banner-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'festive-banner-host';
    document.body.prepend(host);
  }
  return host;
}

/**
 * The festive season an admin switched on (Branding tab), shown to every
 * visitor on every page: a greeting banner with decorations hanging from it,
 * and a gentle falling effect (left out for visitors who ask their device
 * for reduced motion, or when the admin turns the effect off).
 */
export default function FestiveDecorations() {
  const cached = useMemo(() => readCachedFestive(), []);
  const [setting, setSetting] = useState(cached?.setting || null);
  const [slots, setSlots] = useState(() => Math.ceil(window.innerWidth / SLOT) + 1);
  const reducedMotion = useMemo(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches), []);

  useEffect(() => {
    let cancelled = false;
    let retry = null;
    const load = async (attempt) => {
      const fresh = await fetchFestiveSetting();
      if (cancelled) return;
      if (fresh) setSetting(fresh);
      else if (attempt === 0) retry = setTimeout(() => load(1), 3000);
    };
    // A setting checked in the last few minutes is used as is.
    if (!cached?.fresh) load(0);
    // The admin's own browser switches at once.
    const onChange = (event) => {
      const next = normaliseFestiveSetting(event.detail || {}, event.detail?.updated_at);
      cacheFestive(next);
      setSetting(next);
    };
    window.addEventListener('buysell:festive-theme', onChange);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      window.removeEventListener('buysell:festive-theme', onChange);
    };
  }, [cached]);

  const theme = setting ? festiveTheme(setting.theme) : null;

  useEffect(() => {
    if (!theme) return undefined;
    document.body.classList.add('festive-on', `festive-${theme.key}`);
    return () => document.body.classList.remove('festive-on', `festive-${theme.key}`);
  }, [theme]);

  useEffect(() => {
    if (!theme || reducedMotion || setting?.effects === false) return undefined;
    return startFestiveParticles(theme.particles);
  }, [theme, reducedMotion, setting?.effects]);

  useEffect(() => {
    const resize = () => setSlots(Math.ceil(window.innerWidth / SLOT) + 1);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  if (!theme) return null;
  return createPortal(
    <div className={`festive-banner festive-banner--${theme.key}`} role="region" aria-label={`${theme.label} greeting`}>
      <p className="festive-banner__text">
        <span className="festive-banner__message">{festiveMessage(theme, setting.message)}</span>
        <a className="festive-banner__cta" href="/?view=shop">
          Shop now <i className="fa-solid fa-arrow-right" aria-hidden="true" />
        </a>
      </p>
      {theme.garland !== 'none' ? (
        <div className={`festive-garland festive-garland--${theme.garland}`} aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => (
            <span key={index} style={{ left: `${index * SLOT + SLOT / 2}px`, animationDelay: `${(index % 5) * 0.37}s` }} />
          ))}
        </div>
      ) : null}
    </div>,
    bannerHost(),
  );
}
