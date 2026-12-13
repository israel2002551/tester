import { categoryLabel, productSearchImages } from './productData.js';
import { SITE_URL, clipText } from './seo.js';

const naira = value => `₦${Math.round(Number(value) || 0).toLocaleString('en-NG')}`;

function itemCondition(condition) {
  const text = String(condition || '').toLowerCase();
  if (!text || text === 'new' || text === 'brand_new' || text === 'brand-new') return 'https://schema.org/NewCondition';
  if (text.includes('refurb')) return 'https://schema.org/RefurbishedCondition';
  if (text.includes('used')) return 'https://schema.org/UsedCondition';
  return undefined;
}

export function productUrl(id) {
  return `${SITE_URL}/product?id=${encodeURIComponent(id)}`;
}

/** Arguments for setPageMeta on a product page: title, description, canonical, image and Product data. */
export function productPageMeta(product, { sellerName = '', inStock = true } = {}) {
  const name = clipText(product.name || 'Product', 110);
  const price = Number(product.price) || 0;
  const canonical = productUrl(product.id);
  const images = productSearchImages(product);
  const about = clipText(product.description, 300);
  const description = clipText(
    `${name} for ${naira(price)} on BUYSELL Nigeria. ${about || 'Pay BUYSELL, not a stranger: every payment is checked before your order moves.'}`,
    158,
  );

  const offer = {
    '@type': 'Offer',
    url: canonical,
    priceCurrency: 'NGN',
    price: price.toFixed(2),
    availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: itemCondition(product.condition),
  };
  if (sellerName) offer.seller = { '@type': 'Organization', name: sellerName };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    sku: String(product.id),
    url: canonical,
    category: categoryLabel(product.category, undefined),
    description: clipText(product.description || name, 1000),
    offers: offer,
  };
  if (images.length) jsonLd.image = images;
  const reviews = Number(product.review_count) || 0;
  const rating = Number(product.avg_rating) || 0;
  if (reviews > 0 && rating > 0) {
    jsonLd.aggregateRating = { '@type': 'AggregateRating', ratingValue: rating.toFixed(1), reviewCount: reviews, bestRating: '5', worstRating: '1' };
  }

  return {
    title: `${name} - ${naira(price)} | BUYSELL Nigeria`,
    description,
    canonical,
    image: images[0],
    type: 'product',
    jsonLd,
  };
}
