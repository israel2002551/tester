import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import './styles/refresh.css';
import './styles/experience.css';
import './styles/festive.css';
import App from './App.jsx';
import FestiveDecorations from './components/FestiveDecorations.jsx';
import PwaInstallPrompt from './components/PwaInstallPrompt.jsx';
import { isProtectedMarketplaceRoute } from './lib/auth.js';
import { FESTIVE_THEMES, festiveMessage } from './lib/festiveThemes.js';
import { installProductMediaHandoff } from './lib/viewTransitions.js';

installProductMediaHandoff();

// Store links (/store/<id>) are served by api/store-page.js with the store's
// share tags; the marketplace opens a store from ?store=<id>.
const storePath = window.location.pathname.match(/^\/store\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i);
if (storePath) {
  const params = new URLSearchParams(window.location.search);
  params.set('store', storePath[1].toLowerCase());
  window.history.replaceState(window.history.state, '', `/?${params}${window.location.hash}`);
}

// api/product-page.js and api/store-page.js write a product's or store's
// title, share tags and Product data into the HTML for link previews and
// crawlers that don't run JavaScript. The app sets its own (ProductPage,
// setPageMeta), so start from the plain page.
const serverTitle = document.querySelector('title[data-server-meta]');
if (serverTitle) document.title = serverTitle.getAttribute('data-server-meta') || 'BUYSELL Nigeria';
document.querySelectorAll('head [data-server-meta]:not(title)').forEach(element => element.remove());

// The admin Branding tab (app.js) lists these seasons as buttons.
window.BuysellFestive = { FESTIVE_THEMES, festiveMessage };

// `index.html` starts hidden so a direct seller/dashboard/order route cannot
// paint private UI while the persisted Supabase session is being restored.
if (isProtectedMarketplaceRoute()) document.body.classList.add('auth-pending');
else document.body.classList.remove('auth-pending');

const siteIcon = document.querySelector('link[rel~="icon"]') || document.createElement('link');
siteIcon.setAttribute('rel', 'icon');
siteIcon.setAttribute('type', 'image/svg+xml');
siteIcon.setAttribute('href', '/brand/svg/buysell_icon_transparent.svg');
if (!siteIcon.parentNode) document.head.appendChild(siteIcon);

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    <FestiveDecorations />
    <PwaInstallPrompt />
  </React.StrictMode>,
);
