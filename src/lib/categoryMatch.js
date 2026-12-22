// Which products a category page lists. Shared by CategoryPage (in the
// browser) and the city pages' server function (api/city-page.js), so a
// page's server copy and the page the app draws list the same products.

export function normalizeCategory(value = '') {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function matchesCategory(product, category) {
  const target = normalizeCategory(category);
  if (target === 'all' || target === 'trending') return true;
  // Men and Women list products made for them, and unisex ones on both.
  if (target === 'men' || target === 'women') {
    const audience = normalizeCategory(product.audience);
    return audience === target || audience === 'unisex';
  }
  const value = normalizeCategory(product.category);
  const matchingTerms = {
    phones: ['phone', 'mobile', 'tablet', 'gadget', 'accessor'],
    electronics: ['electronics', 'electronic', 'laptop', 'computer', 'audio', 'television', 'tv', 'tech'],
    fashion: ['fashion', 'clothing', 'apparel', 'shoe', 'bag', 'watch'],
    home: ['home', 'furniture', 'kitchen', 'appliance', 'decor'],
    beauty: ['beauty', 'skincare', 'cosmetic', 'fragrance', 'perfume', 'personal care'],
    sports: ['sport', 'fitness', 'gym', 'activewear', 'outdoor'],
    // Not "arts" or "art" as a word part: "auto parts" and "party" contain them.
    arts: ['craft', 'handmade', 'artwork', 'painting'],
    dropship: ['dropship', '1688', 'sourcing'],
  };
  if (matchingTerms[target]) {
    return value === target || matchingTerms[target].some(term => value === term || value.includes(term));
  }
  // Seller-defined categories should stay separate rather than being mixed into
  // an unrelated built-in category.
  return value === target;
}
