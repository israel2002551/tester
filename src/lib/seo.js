// Search and share tags for pages rendered in the browser (Google runs the
// page's JavaScript before indexing it, so tags set here are what it reads).

export const SITE_URL = 'https://www.buysell-marketplace.com';

/** Collapses whitespace and cuts text to `max` characters on a word boundary. */
export function clipText(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

function upsert(selector, create, attribute, value, undo) {
  let element = document.head.querySelector(selector);
  if (element) {
    const previous = element.getAttribute(attribute);
    undo.push(() => (previous === null ? element.removeAttribute(attribute) : element.setAttribute(attribute, previous)));
  } else {
    element = create();
    document.head.appendChild(element);
    undo.push(() => element.remove());
  }
  element.setAttribute(attribute, value);
}

function metaTag(key, keyAttribute = 'name') {
  return () => {
    const element = document.createElement('meta');
    element.setAttribute(keyAttribute, key);
    return element;
  };
}

/**
 * Sets the title, description, canonical link, robots rule, Open Graph tags
 * and structured data for the current page. Returns a function that puts the
 * head back as it was, for when the page unmounts.
 */
export function setPageMeta({ title, description, canonical, image, robots, type = 'website', jsonLd } = {}) {
  const undo = [];
  if (title) {
    const previousTitle = document.title;
    document.title = title;
    undo.push(() => { document.title = previousTitle; });
  }
  const meta = (name, value, keyAttribute = 'name') => {
    if (value) upsert(`meta[${keyAttribute}="${name}"]`, metaTag(name, keyAttribute), 'content', value, undo);
  };
  meta('description', description);
  meta('robots', robots);
  meta('og:type', type, 'property');
  meta('og:title', title, 'property');
  meta('og:description', description, 'property');
  meta('og:url', canonical, 'property');
  meta('og:image', image, 'property');
  meta('twitter:card', image ? 'summary_large_image' : '');
  if (canonical) {
    upsert('link[rel="canonical"]', () => {
      const link = document.createElement('link');
      link.rel = 'canonical';
      return link;
    }, 'href', canonical, undo);
  }
  if (jsonLd) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.dataset.pageMeta = '';
    script.textContent = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
    document.head.appendChild(script);
    undo.push(() => script.remove());
  }
  return () => undo.reverse().forEach(step => step());
}
