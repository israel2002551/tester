export const productColumns = 'id,seller_id,name,description,price,original_price,shipping_fee,shipping_cost,category,condition,location,images,videos,image_url,video_url,has_video,stock_quantity,status,created_at,avg_rating,review_count,negotiable,profiles(id,name,role,accounts,store_name,store_description,logo_url,store_address,seller_verified,kyc_status)';

export function productMedia(product = {}) {
  const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  const videos = Array.isArray(product.videos) ? product.videos.filter(Boolean) : [];
  const media = [
    ...(product.video_url ? [product.video_url, ...videos.filter(url => url !== product.video_url)] : videos).map(url => ({ type: 'video', url })),
    ...(product.image_url ? [product.image_url, ...images.filter(url => url !== product.image_url)] : images).map(url => ({ type: 'image', url })),
  ];
  return media.length ? media : [{ type: 'image', url: 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=900&h=900&fit=crop&q=82' }];
}

export function shippingFee(product = {}) {
  return Math.max(0, Number(product.shipping_fee ?? product.shipping_cost ?? product.shipping ?? 0) || 0);
}

// Cloudinary bills each resized copy it makes, so every picture comes in only
// three sizes: 160 px and 480 px squares, and 1280 px full pictures. app.js
// (productThumbnail) and bogo-promo use the same video-still sizes.
function standardWidth(requested, square) {
  if (!square) return 1280;
  return Number(requested) <= 200 ? 160 : 480;
}

// Cloudinary rejects image transforms (f_auto, g_auto) on /video/upload/, so videos get a first-frame JPG poster.
export function cloudinaryImage(url, requestedWidth, { square = false } = {}) {
  const source = String(url || '');
  if (!source.includes('res.cloudinary.com/') || !source.includes('/upload/')) return source;
  const width = standardWidth(requestedWidth, square);
  if (source.includes('/video/upload/')) {
    const crop = square ? `c_fill,w_${width},h_${width}` : `c_limit,w_${width}`;
    return source
      .replace('/video/upload/', `/video/upload/so_auto,q_auto,${crop}/`)
      .replace(/\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i, '.jpg');
  }
  const crop = square ? `c_fill,g_auto,w_${width},h_${width}` : `c_limit,w_${width}`;
  return source.replace('/upload/', `/upload/f_auto,q_auto:good,dpr_auto,${crop}/`);
}

/**
 * Up to `limit` pictures of a product for search engines: its photos, else
 * still frames of its Cloudinary videos, never the stock placeholder. Only
 * copies the site already makes, so crawlers add no Cloudinary resizes:
 * photos as the product page shows them (1280 px) or, with `original`, as
 * uploaded (the marketplace grid's copy); video stills as the 480 px card still.
 */
export function productSearchImages(product = {}, { limit = 3, original = false } = {}) {
  const media = productMedia(product).filter(item => !item.url.includes('images.unsplash.com'));
  const photos = media.filter(item => item.type === 'image');
  return (photos.length ? photos : media.filter(item => item.type === 'video'))
    .map(item => {
      if (item.type === 'video') return cloudinaryImage(item.url, 480, { square: true });
      return original ? item.url : cloudinaryImage(item.url, 1280);
    })
    .filter(url => /^https:\/\//.test(url) && !/\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i.test(url))
    .slice(0, limit);
}

export function categoryLabel(category, fallback) {
  const text = String(category || '').trim();
  if (!text) return fallback;
  if (text.toLowerCase() === 'new' || text.toLowerCase() === 'brand_new') return 'Brand New';
  return text.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}
