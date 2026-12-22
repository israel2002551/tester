import { SITE_URL } from './seo.js';

// Marketplace screens for one signed-in person: dashboards, orders, cart, checkout.
const PRIVATE_MARKETPLACE_KEYS = ['dashboard', 'order', 'cart', 'checkout'];

/**
 * The canonical address and robots rule for a route from routeFor. Many
 * addresses open the same page (/?view=shop, /products.html, /marketing,
 * links with tracking parameters), and without a canonical link Google files
 * them as "Duplicate without user-selected canonical". Private screens get
 * noindex. Product pages (ProductPage) and sellers' WhatsApp management links
 * (WhatsAppManagePage, already noindex) set their own, so this returns null
 * for them.
 */
export function routeSeo(route, pathname = '/', search = '') {
  const params = new URLSearchParams(search);
  const path = String(pathname || '/')
    .replace(/\/index\.html$/, '')
    .replace(/\.html$/, '')
    .replace(/^\/category-/, '/category/')
    .replace(/\/+$/, '') || '/';
  const at = address => ({ canonical: `${SITE_URL}${address}` });

  switch (route?.type) {
    case 'product':
    case 'whatsapp-manage':
      return null;
    case 'legal':
      return at(`/${route.page}`);
    case 'about':
      return at('/about');
    case 'marketing':
      return at('/');
    case 'category':
      if (path === '/products') {
        return route.category === 'all' ? at('/products') : at(`/products?category=${encodeURIComponent(route.category)}`);
      }
      return at(path);
    case 'marketplace': {
      if (PRIVATE_MARKETPLACE_KEYS.some(key => params.has(key))) return { robots: 'noindex, follow' };
      const product = params.get('product');
      if (product) return at(`/product?id=${encodeURIComponent(product)}`);
      const store = params.get('store');
      // /store/<id> is the store's own link (api/store-page.js gives it share tags).
      if (store) return at(`/store/${encodeURIComponent(store)}`);
      return at('/products');
    }
    default:
      return null;
  }
}
