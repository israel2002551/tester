import { useEffect, useMemo, useRef, useState } from 'react';
import LoadingGrid from '../components/LoadingGrid.jsx';
import CartDrawer from '../components/CartDrawer.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import { createSupabaseClient } from '../lib/browserConfig.js';
import { money } from '../lib/format.js';
import { categoryLabel, cloudinaryImage, productColumns, productMedia, shippingFee } from '../lib/productData.js';
import { readJson, writeJson } from '../lib/storage.js';
import { setPageMeta } from '../lib/seo.js';
import { productPageMeta } from '../lib/productSeo.js';
import { cartLineKey, choiceSummary, cleanChoices, photoOptions, requiredChoices, sizeGuide } from '../lib/productChoices.js';
import { productLink, shareProductStatus } from '../lib/statusCard.js';

const productColumnFallbacks = [
  // `audience` tells kids' clothes apart, for the sizes offered.
  `${productColumns},audience`,
  productColumns,
  'id,seller_id,name,description,price,original_price,shipping_fee,shipping_cost,category,condition,location,images,videos,image_url,video_url,has_video,stock_quantity,status,created_at,avg_rating,review_count,negotiable',
  'id,seller_id,name,description,price,original_price,category,condition,location,images,image_url,stock_quantity,status,created_at,avg_rating,review_count',
  'id,seller_id,name,description,price,category,condition,location,image_url,status,created_at',
];

const profileColumnFallbacks = [
  'id,name,role,accounts,store_name,store_description,logo_url,store_address,seller_verified,kyc_status',
  'id,name,role,store_name,store_description,logo_url,store_address,seller_verified',
  'id,name,role,store_name',
];

function cartCount() {
  return readJson('bs_cart', []).reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
}

function isConfigError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  return message.includes('invalid api key') || message.includes('supabase config unavailable') || message.includes('jwt');
}

async function fetchSellerProfile(db, sellerId) {
  if (!sellerId) return null;
  for (const columns of profileColumnFallbacks) {
    const { data, error } = await db.from('profiles').select(columns).eq('id', sellerId).maybeSingle();
    if (!error) return data || null;
  }
  return null;
}

async function fetchProductById(db, productId) {
  let lastError = null;
  for (const columns of productColumnFallbacks) {
    const { data, error } = await db.from('products').select(columns).eq('id', productId).maybeSingle();
    if (error) {
      lastError = error;
      continue;
    }
    if (!data) return null;
    if (!data.profiles && data.seller_id) {
      data.profiles = await fetchSellerProfile(db, data.seller_id);
    }
    return data;
  }
  throw lastError || new Error('Product lookup failed');
}

async function fetchRelatedProducts(db, currentProduct) {
  if (!currentProduct?.id) return [];
  const columnSets = [
    'id,name,price,original_price,category,location,images,videos,image_url,video_url,has_video,stock_quantity,status,created_at',
    'id,name,price,category,location,images,image_url,stock_quantity,status,created_at',
    'id,name,price,category,image_url,status,created_at',
  ];
  const category = String(currentProduct.category || '').trim();

  for (const columns of columnSets) {
    let query = db
      .from('products')
      .select(columns)
      .eq('status', 'active')
      .neq('id', currentProduct.id)
      .order('created_at', { ascending: false })
      .limit(12);
    if (category) query = query.eq('category', category);
    const { data, error } = await query;
    if (!error && (data?.length || !category)) return data || [];
    if (!error && category) {
      const { data: fallbackData, error: fallbackError } = await db
        .from('products')
        .select(columns)
        .eq('status', 'active')
        .neq('id', currentProduct.id)
        .order('created_at', { ascending: false })
        .limit(12);
      if (!fallbackError) return fallbackData || [];
    }
  }
  return [];
}

function visibleGalleryDots(total, activeIndex, maxDots = 7) {
  if (total <= maxDots) return Array.from({ length: total }, (_, index) => index);
  const start = Math.max(0, Math.min(activeIndex - Math.floor(maxDots / 2), total - maxDots));
  return Array.from({ length: maxDots }, (_, offset) => start + offset);
}

export default function ProductPage() {
  const [product, setProduct] = useState(null);
  const [status, setStatus] = useState('loading');
  const [activeMedia, setActiveMedia] = useState(0);
  const [count, setCount] = useState(cartCount());
  const [toast, setToast] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [relatedProducts, setRelatedProducts] = useState([]);
  // What the buyer chooses before ordering (src/lib/productChoices.js).
  const [size, setSize] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [option, setOption] = useState(0);
  const [note, setNote] = useState('');
  const [choiceError, setChoiceError] = useState('');
  const productId = new URLSearchParams(window.location.search).get('id') || new URLSearchParams(window.location.search).get('product');

  const sliderRef = useRef(null);
  const thumbsRef = useRef(null);
  const relatedRailRef = useRef(null);
  const purchaseRef = useRef(null);
  const sliderFrameRef = useRef(0);
  const [showStickyBar, setShowStickyBar] = useState(false);

  useEffect(() => {
    const target = purchaseRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [status]);

  useEffect(() => {
    document.body.classList.add('product-page');
    return () => document.body.classList.remove('product-page');
  }, []);

  useEffect(() => () => {
    if (sliderFrameRef.current) window.cancelAnimationFrame(sliderFrameRef.current);
  }, []);

  useEffect(() => {
    setActiveMedia(0);
    setQuantity(1);
    setSize('');
    setCustomSize('');
    setOption(0);
    setNote('');
    setChoiceError('');
    sliderRef.current?.scrollTo({ left: 0, behavior: 'auto' });
  }, [productId]);

  useEffect(() => {
    let cancelled = false;
    async function loadRelatedProducts() {
      if (!product?.id) {
        setRelatedProducts([]);
        return;
      }
      try {
        const db = await createSupabaseClient();
        const listings = await fetchRelatedProducts(db, product);
        if (!cancelled) setRelatedProducts(listings);
      } catch (error) {
        console.warn('Related products could not be loaded:', error);
        if (!cancelled) setRelatedProducts([]);
      }
    }
    loadRelatedProducts();
    return () => { cancelled = true; };
  }, [product]);

  useEffect(() => {
    let cancelled = false;
    async function loadProduct() {
      if (!productId) {
        setStatus('missing');
        return;
      }
      try {
        const db = await createSupabaseClient();
        const data = await fetchProductById(db, productId);
        // WhatsApp imports are deliberately created as pending. Do not expose a
        // direct product URL until the normal BUYSELL review flow has changed
        // it to active, even if a permissive legacy read policy exists.
        if (!data || data.status !== 'active') {
          setStatus('missing');
          return;
        }
        if (!cancelled) {
          setProduct(data);
          setStatus('ready');
        }
      } catch (error) {
        console.warn('Product page load failed:', error);
        if (!cancelled) setStatus(isConfigError(error) ? 'config-error' : 'error');
      }
    }
    loadProduct();
    return () => { cancelled = true; };
  }, [productId]);

  const media = useMemo(() => productMedia(product || {}), [product]);
  const seller = product?.profiles || {};
  const sellerName = seller.store_name || seller.name || 'BUYSELL Seller';
  const sellerLegalName = seller.store_name || seller.name || '';
  const stock = Number(product?.stock_quantity ?? 1);
  const inStock = stock !== 0;
  const discount = product?.original_price > product?.price ? Math.round((1 - product.price / product.original_price) * 100) : 0;
  const reviewCount = Number(product?.review_count || 0);
  const rating = Number(product?.avg_rating || 0);
  const maxQuantity = Number.isFinite(stock) && stock > 0 ? Math.min(stock, 99) : 1;
  const galleryDots = useMemo(() => visibleGalleryDots(media.length, activeMedia), [media.length, activeMedia]);
  const guide = useMemo(() => sizeGuide(product || {}), [product]);
  const photos = useMemo(() => photoOptions(product || {}), [product]);
  const chosenSize = size === '__other' ? customSize.trim() : size;

  // Title, description, canonical link and Product data for Google, which
  // reads them after running the page. Missing listings are kept out of search.
  useEffect(() => {
    if (status === 'ready' && product) return setPageMeta(productPageMeta(product, { sellerName: sellerLegalName, inStock }));
    if (status === 'missing') return setPageMeta({ title: 'Product not available | BUYSELL Nigeria', robots: 'noindex' });
    return undefined;
  }, [status, product, sellerLegalName, inStock]);

  // A listing with one stated size ("Size 38") has nothing to choose.
  useEffect(() => {
    if (guide?.options.length === 1) setSize(current => current || guide.options[0]);
  }, [guide]);

  const handleSliderScroll = () => {
    if (!sliderRef.current || sliderFrameRef.current) return;
    sliderFrameRef.current = window.requestAnimationFrame(() => {
      const slider = sliderRef.current;
      sliderFrameRef.current = 0;
      if (!slider) return;
      const index = Math.round(slider.scrollLeft / (slider.offsetWidth || 1));
      if (index >= 0 && index < media.length) setActiveMedia(previous => previous === index ? previous : index);
    });
  };

  const scrollToSlide = (index) => {
    const target = Math.max(0, Math.min(index, media.length - 1));
    setActiveMedia(target);
    if (sliderRef.current) {
      const width = sliderRef.current.offsetWidth;
      sliderRef.current.scrollTo({ left: target * width, behavior: 'smooth' });
    }
    if (thumbsRef.current) {
      const thumbBtn = thumbsRef.current.children[target];
      if (thumbBtn?.scrollIntoView) {
        thumbBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  };

  // Picking a photo also shows it in the gallery.
  function choosePhoto(index) {
    setOption(index + 1);
    setChoiceError('');
    const mediaIndex = media.findIndex(item => item.type === 'image' && item.url === photos[index]);
    if (mediaIndex >= 0) scrollToSlide(mediaIndex);
  }

  // A size and a photo, where the listing needs them, before anything is ordered.
  function choicesReady() {
    const missing = [];
    if (photos.length && !option) missing.push('the one you want');
    if (guide && !chosenSize) missing.push(`your ${guide.label.charAt(0).toLowerCase()}${guide.label.slice(1)}`);
    if (!missing.length) {
      setChoiceError('');
      return true;
    }
    setChoiceError(`Choose ${missing.join(' and ')} before ordering.`);
    (document.querySelector('.product-choices') || purchaseRef.current)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  function addToCart(quantity = 1) {
    if (!product?.id) return false;
    if (!choicesReady()) return false;
    const cart = readJson('bs_cart', []);
    const choices = cleanChoices({ size: chosenSize, option, option_image: option ? photos[option - 1] : '', note });
    const image = choices.option_image || media.find(item => item.type === 'image')?.url || product.image_url || '';
    const item = {
      id: product.id,
      name: product.name,
      price: Number(product.price || 0),
      original_price: product.original_price,
      shipping_fee: shippingFee(product),
      shipping_cost: shippingFee(product),
      image_url: image,
      seller_id: product.seller_id,
      profiles: seller,
      choices,
      required_choices: requiredChoices(product),
    };
    item.line_key = cartLineKey(item);
    const existing = cart.find(entry => (entry.line_key || cartLineKey(entry)) === item.line_key);
    if (existing) existing.qty = (Number(existing.qty) || 1) + quantity;
    else cart.push({ ...item, qty: quantity });
    writeJson('bs_cart', cart);
    window.dispatchEvent(new Event('bs:cart-change'));
    setCount(cartCount());
    const summary = choiceSummary(choices);
    setToast(summary ? `Added to cart: ${summary}` : 'Added to cart');
    window.clearTimeout(addToCart.timer);
    addToCart.timer = window.setTimeout(() => setToast(''), 2600);
    return true;
  }

  function buyNow() {
    if (addToCart(quantity)) setIsCartOpen(true);
  }

  async function shareProduct() {
    const text = `Check out "${product.name}" for ${money(product.price)} on BUYSELL Nigeria.`;
    const imageUrl = media.find(item => item.type === 'image')?.url || product.image_url || '';
    const url = productLink(product);
    const shareData = { title: product.name, text, url };
    let imageFile = null;
    if (navigator.share && imageUrl && typeof File !== 'undefined') {
      try {
        const response = await fetch(imageUrl);
        if (response.ok) {
          const imageBlob = await response.blob();
          imageFile = new File([imageBlob], 'buysell-product.jpg', { type: imageBlob.type || 'image/jpeg' });
        }
      } catch (error) {
        console.warn('Product share image could not be attached:', error);
      }
    }
    try {
      if (imageFile && (!navigator.canShare || navigator.canShare({ files: [imageFile] }))) {
        await navigator.share({ ...shareData, files: [imageFile] });
        return;
      }
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard?.writeText(`${url}\n${text}`);
      setToast('Product link copied');
    } catch (error) {
      if (error?.name !== 'AbortError') setToast('Could not open sharing');
    }
  }

  const handleBack = () => {
    let canReturnToMarketplace = false;
    try {
      const previousUrl = new URL(document.referrer);
      canReturnToMarketplace = previousUrl.origin === window.location.origin
        && !/[?&](entry|mode)=/.test(previousUrl.search);
    } catch (_) {
      canReturnToMarketplace = false;
    }
    const isInAppProductRoute = Boolean(window.history.state?.buysellRoute);
    if (window.history.length > 1 && (isInAppProductRoute || canReturnToMarketplace)) {
      window.history.back();
    } else {
      if (typeof window.bsNavigate === 'function') {
        window.bsNavigate('/?view=shop');
      } else {
        window.location.href = '/?view=shop';
      }
    }
  };

  const scrollRelatedProducts = direction => {
    const rail = relatedRailRef.current;
    if (!rail) return;
    rail.scrollBy({ left: direction * Math.max(248, rail.clientWidth * 0.72), behavior: 'smooth' });
  };

  if (status === 'loading') {
    return (
      <>
        <ProductHeader count={count} onOpenCart={() => setIsCartOpen(true)} onBack={handleBack} />
        <main className="product-page-shell"><LoadingGrid count={2} className="product-page-loading" height={520} /></main>
      </>
    );
  }

  if (status !== 'ready') {
    const isConfigIssue = status === 'config-error';
    const message = status === 'missing' ? 'Product not found.' : isConfigIssue ? 'Marketplace config needs attention.' : 'Could not load product.';
    const detail = isConfigIssue
      ? 'The public Supabase key on this deployment is invalid, so products cannot be loaded yet.'
      : 'This listing may have been removed or is temporarily unavailable.';
    return (
      <>
        <ProductHeader count={count} onOpenCart={() => setIsCartOpen(true)} onBack={handleBack} />
        <main className="product-page-shell">
          <section className="product-page-error">
            <i className="fa-solid fa-box-open" />
            <h1>{message}</h1>
            <p>{detail}</p>
            <div className="product-page-error-actions">
              <button className="btn btn-primary" onClick={handleBack} type="button">
                <i className="fa-solid fa-arrow-left" /> Back to Previous
              </button>
              <a className="btn btn-outline" href="/?view=shop">Marketplace</a>
              <a className="btn btn-outline" href="/products">Browse Products</a>
            </div>
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <ProductHeader count={count} onOpenCart={() => setIsCartOpen(true)} onBack={handleBack} />
      <main className="product-page-shell">
        <nav className="product-breadcrumb" aria-label="Breadcrumb">
          <a href="/?view=shop">Marketplace</a>
          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
          <a href="/products">{categoryLabel(product.category, 'Products')}</a>
          <i className="fa-solid fa-chevron-right" aria-hidden="true" />
          <span>{product.name || 'Product'}</span>
        </nav>
        <section className="product-detail-hero">
          <div className="product-detail-gallery">
            <div className="product-gallery-container">
              <div className="product-gallery-badges" aria-label="Listing highlights">
                {discount > 0 ? <span className="product-gallery-sale">Save {discount}%</span> : null}
                <span><i className="fa-solid fa-circle-check" /> Verified listing</span>
              </div>
              <div 
                className="product-gallery-slider" 
                ref={sliderRef}
                onScroll={handleSliderScroll}
              >
                {media.map((item, index) => (
                  <div className="product-gallery-slide" key={`${item.type}-${item.url}-${index}`}>
                    {item.type === 'video' ? (
                      <div className="product-video-wrapper">
                        <video src={item.url} controls playsInline preload="metadata" />
                      </div>
                    ) : (
                      <img 
                        src={cloudinaryImage(item.url, 1280) || item.url}
                        alt={`${product.name || 'Product'} - media ${index + 1}`} 
                        loading={index === 0 ? 'eager' : 'lazy'}
                        decoding="async" 
                        fetchPriority={index === 0 ? 'high' : 'auto'} 
                      />
                    )}
                  </div>
                ))}
              </div>

              {media.length > 1 ? (
                <>
                  <div className="product-gallery-counter">
                    {media[activeMedia]?.type === 'video' ? <i className="fa-solid fa-circle-play" /> : <i className="fa-regular fa-image" />}
                    <span>{activeMedia + 1} / {media.length}</span>
                  </div>
                  <button 
                    type="button" 
                    className="product-gallery-arrow prev" 
                    onClick={() => scrollToSlide(activeMedia - 1)}
                    disabled={activeMedia === 0}
                    aria-label="Previous media"
                  >
                    <i className="fa-solid fa-chevron-left" />
                  </button>
                  <button 
                    type="button" 
                    className="product-gallery-arrow next" 
                    onClick={() => scrollToSlide(activeMedia + 1)}
                    disabled={activeMedia === media.length - 1}
                    aria-label="Next media"
                  >
                    <i className="fa-solid fa-chevron-right" />
                  </button>
                  <div className="product-gallery-dots" aria-label="Product media navigation">
                    {galleryDots.map(i => (
                      <button 
                        key={i} 
                        type="button" 
                        className={`product-gallery-dot ${i === activeMedia ? 'active' : ''}`}
                        onClick={() => scrollToSlide(i)}
                        aria-label={`Go to slide ${i + 1}`}
                        aria-current={i === activeMedia ? 'true' : undefined}
                      />
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            {media.length > 1 ? (
              <div className="product-page-thumbs" ref={thumbsRef} aria-label="Product media thumbnails">
                {media.map((item, index) => (
                  <button 
                    className={`product-page-thumb ${index === activeMedia ? 'active' : ''}`} 
                    onClick={() => scrollToSlide(index)} 
                    type="button" 
                    key={`${item.type}-${item.url}`}
                    aria-label={`Thumbnail ${index + 1}`}
                    aria-current={index === activeMedia ? 'true' : undefined}
                  >
                    {item.type === 'video' ? (
                      <>
                        <video src={item.url} preload="metadata" />
                        <i className="fa-solid fa-circle-play" />
                      </>
                    ) : (
                      <img src={cloudinaryImage(item.url, 160, { square: true })} alt="" loading="lazy" decoding="async" draggable="false" />
                    )}
                  </button>
                ))}
              </div>
            ) : null}
            {media.length > 1 ? <p className="product-gallery-swipe-hint"><i className="fa-solid fa-hand-pointer" /> Swipe the image to view all {media.length} photos and videos.</p> : null}
          </div>

          <article className="product-detail-panel">
            <header className="product-detail-heading">
              <div className="product-detail-overline">
                <span className="product-detail-kicker">{categoryLabel(product.category, 'BUYSELL Product')}</span>
                <span className="product-detail-share-group">
                  <button className="product-detail-share product-detail-status" onClick={() => shareProductStatus(product)} type="button" title="Post to WhatsApp Status" aria-label="Post to WhatsApp Status">
                    <i className="fa-brands fa-whatsapp" />
                  </button>
                  <button className="product-detail-share" onClick={shareProduct} type="button" title="Share product" aria-label="Share product">
                    <i className="fa-solid fa-share-nodes" />
                  </button>
                </span>
              </div>
              <h1>{product.name || 'Product'}</h1>
            </header>
            <div className="product-detail-rating">
              <span aria-label={reviewCount ? `${rating.toFixed(1)} out of 5 stars` : 'New listing'}>{Array.from({ length: 5 }, (_, index) => <i className={`${reviewCount && index < Math.round(rating) ? 'fa-solid' : 'fa-regular'} fa-star`} key={index} />)}</span>
              {reviewCount ? <><strong>{rating.toFixed(1)}</strong><em>{reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</em></> : <em>New listing - No reviews yet</em>}
            </div>
            <div className="product-detail-price">
              <div>
                <small>Price</small>
                <strong>{money(product.price)}</strong>
              </div>
              {product.original_price > product.price ? <div className="product-detail-saving"><s>{money(product.original_price)}</s><span>Save {discount}%</span></div> : null}
            </div>
            <div className="product-detail-availability">
              <div className={inStock ? 'is-stocked' : 'is-sold-out'}>
                <i className={`fa-solid ${inStock ? 'fa-circle-check' : 'fa-circle-xmark'}`} />
                <span><strong>{inStock ? 'In stock and ready to order' : 'Currently unavailable'}</strong><small>{inStock ? 'Secure this item while it is available.' : 'Check back for the next restock.'}</small></span>
              </div>
              <div>
                <i className="fa-solid fa-truck-fast" />
                <span><strong>Delivery from {money(shippingFee(product))}</strong><small>Pickup coordination and order tracking included.</small></span>
              </div>
            </div>
            <p className="product-detail-desc">{product.description || 'A BUYSELL marketplace product with seller support, checkout, and delivery tracking.'}</p>
            <div className="product-detail-meta" aria-label="Product details">
              <span><i className="fa-solid fa-tag" /> {categoryLabel(product.condition, 'New')}</span>
              <span><i className="fa-solid fa-location-dot" /> {product.location || 'Nigeria'}</span>
              <span><i className="fa-solid fa-shield-heart" /> Buyer support</span>
            </div>
            {photos.length || guide ? (
              <section className="product-choices" aria-label="Your choice">
                {photos.length ? (
                  <fieldset className="product-choice">
                    <legend>Choose the one you want <em>Required</em></legend>
                    <p>These photos can show different colours or designs. Tap the one you want.</p>
                    <div className="product-choice-photos" role="radiogroup" aria-label="Choose a photo">
                      {photos.map((url, index) => (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={option === index + 1}
                          aria-label={`Option ${index + 1}`}
                          className={option === index + 1 ? 'active' : ''}
                          onClick={() => choosePhoto(index)}
                          key={url}
                        >
                          <img src={cloudinaryImage(url, 160, { square: true }) || url} alt="" loading="lazy" />
                          <span>{index + 1}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                {guide ? (
                  <fieldset className="product-choice">
                    <legend>{guide.label} <em>Required</em></legend>
                    <div className="product-choice-sizes" role="radiogroup" aria-label={guide.label}>
                      {[...guide.options, '__other'].map(value => (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={size === value}
                          className={size === value ? 'active' : ''}
                          onClick={() => { setSize(value); setChoiceError(''); }}
                          key={value}
                        >
                          {value === '__other' ? 'Other' : value}
                        </button>
                      ))}
                    </div>
                    {size === '__other' ? (
                      <input
                        className="form-input product-choice-other"
                        value={customSize}
                        maxLength={30}
                        placeholder="Type your size"
                        aria-label="Your size"
                        onChange={event => { setCustomSize(event.target.value); setChoiceError(''); }}
                        autoFocus
                      />
                    ) : null}
                    {!guide.fromListing ? <p>The seller confirms your size is in stock before delivery.</p> : null}
                  </fieldset>
                ) : null}
              </section>
            ) : null}
            <label className="product-choice-note">
              <span>Anything the seller should know? <em>Optional</em></span>
              <input className="form-input" value={note} maxLength={200} placeholder="Colour, design or fit" onChange={event => setNote(event.target.value)} />
            </label>
            {choiceError ? <p className="product-choice-error" role="alert"><i className="fa-solid fa-circle-exclamation" /> {choiceError}</p> : null}
            <section className="product-purchase-block" aria-label="Purchase options" ref={purchaseRef}>
              <div className="product-quantity-control">
                <span>Quantity</span>
                <div>
                  <button type="button" onClick={() => setQuantity(current => Math.max(1, current - 1))} disabled={!inStock || quantity <= 1} aria-label="Decrease quantity"><i className="fa-solid fa-minus" /></button>
                  <strong aria-live="polite">{quantity}</strong>
                  <button type="button" onClick={() => setQuantity(current => Math.min(maxQuantity, current + 1))} disabled={!inStock || quantity >= maxQuantity} aria-label="Increase quantity"><i className="fa-solid fa-plus" /></button>
                </div>
              </div>
              <div className="product-detail-actions">
                <button className="btn btn-primary" onClick={() => addToCart(quantity)} disabled={!inStock}><i className="fa-solid fa-cart-plus" /> Add to Cart</button>
                <button className="btn btn-gold" onClick={buyNow} disabled={!inStock}><i className="fa-solid fa-bolt" /> Buy Now</button>
              </div>
            </section>
            {product.negotiable ? <div className="product-negotiable-note"><i className="fa-solid fa-comments" /> Price is negotiable. Message the seller before checkout.</div> : null}
            <section className="product-page-seller-card">
              <div className="product-page-seller-avatar" aria-hidden="true">{sellerName[0]?.toUpperCase() || 'S'}</div>
              <div className="product-page-seller-copy">
                <span className="product-page-seller-label"><i className="fa-solid fa-store" /> Sold by</span>
                <h2>{sellerName}</h2>
                <p><i className={`fa-solid ${seller.seller_verified ? 'fa-circle-check' : 'fa-shield-halved'}`} /> {seller.seller_verified ? 'Verified BUYSELL seller' : 'Seller on BUYSELL Nigeria'}</p>
              </div>
              <a className="btn btn-outline btn-sm" href={`/?view=shop&store=${encodeURIComponent(product.seller_id || '')}`}>Visit store <i className="fa-solid fa-arrow-right" /></a>
            </section>
          </article>
        </section>
        {relatedProducts.length ? (
          <section className="product-related-section" aria-labelledby="product-related-title">
            <div className="product-related-heading">
              <div>
                <span><i className="fa-solid fa-compass" /> Keep browsing</span>
                <h2 id="product-related-title">More {product.category ? `in ${categoryLabel(product.category)}` : 'products for you'}</h2>
                <p>Swipe across to discover another listing without leaving the product experience.</p>
              </div>
              <div className="product-related-controls" aria-label="More products controls">
                <button type="button" onClick={() => scrollRelatedProducts(-1)} aria-label="Previous products"><i className="fa-solid fa-arrow-left" /></button>
                <button type="button" onClick={() => scrollRelatedProducts(1)} aria-label="Next products"><i className="fa-solid fa-arrow-right" /></button>
              </div>
            </div>
            <div className="product-related-rail" ref={relatedRailRef} aria-label="More products. Swipe horizontally to browse.">
              {relatedProducts.map(item => <RelatedProductCard product={item} key={item.id} />)}
            </div>
          </section>
        ) : null}
        <section className="product-detail-trust">
          <TrustItem icon="fa-lock" title="Verified Checkout" text="BUYSELL transfer receipt review" />
          <TrustItem icon="fa-truck-fast" title="BUYSELL Delivery" text="Pickup and tracking support" />
          <TrustItem icon="fa-message" title="Seller Chat" text="Ask questions before buying" />
          <TrustItem icon="fa-shield-halved" title="Marketplace Review" text="Admin support for order issues" />
        </section>
      </main>
      {inStock ? (
        <div className={`product-sticky-buy ${showStickyBar && !isCartOpen ? 'is-visible' : ''}`} aria-hidden={!showStickyBar || isCartOpen}>
          <div className="product-sticky-buy__copy">
            <span>{product.name || 'Product'}</span>
            <strong>{money(product.price)}</strong>
          </div>
          <button className="btn btn-outline" type="button" onClick={() => addToCart(quantity)} aria-label="Add to cart" tabIndex={showStickyBar ? 0 : -1}><i className="fa-solid fa-cart-plus" /></button>
          <button className="btn btn-gold" type="button" onClick={buyNow} tabIndex={showStickyBar ? 0 : -1}><i className="fa-solid fa-bolt" /> Buy Now</button>
        </div>
      ) : null}
      <CartDrawer isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} onCartChange={cnt => setCount(cnt)} />
      {toast ? <div className={`product-page-toast show ${showStickyBar ? 'above-sticky-buy' : ''}`}>{toast}</div> : null}
    </>
  );
}

function ProductHeader({ count, onOpenCart, onBack }) {
  return (
    <header className="commerce-page-header product-page-header">
      <div className="commerce-page-header__brand">
        <button className="btn btn-outline btn-sm" onClick={onBack} type="button" title="Back">
          <i className="fa-solid fa-arrow-left" /> Back
        </button>
        <a className="category-brand category-brand--asset" href="/?view=shop"><BrandLogo variant="transparent" /></a>
      </div>
      <nav className="commerce-page-header__links" aria-label="Storefront navigation">
        <a href="/?view=shop">Marketplace</a>
        <a href="/products">Collections</a>
        <a href="/category/dropship">1688 Sourcing</a>
      </nav>
      <button className="product-cart-pill" onClick={onOpenCart} type="button" title="View Cart" aria-label={`Open cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
        <i className="fa-solid fa-cart-shopping" /><span>{count}</span>
      </button>
    </header>
  );
}

function TrustItem({ icon, title, text }) {
  return (
    <div>
      <i className={`fa-solid ${icon}`} />
      <span><strong>{title}</strong><span>{text}</span></span>
    </div>
  );
}

function RelatedProductCard({ product }) {
  const media = productMedia(product);
  const image = media.find(item => item.type === 'image')?.url || media[0]?.url || product.image_url || '';
  const href = `/product.html?id=${encodeURIComponent(product.id)}`;
  return (
    <a className="product-related-card" href={href} aria-label={`View ${product.name || 'product'}`}>
      <div className="product-related-media">
        {image ? <img src={cloudinaryImage(image, 480, { square: true }) || image} alt={product.name || 'Product'} loading="lazy" /> : <i className="fa-solid fa-box" aria-hidden="true" />}
        {product.original_price > product.price ? <span>Save {Math.round((1 - product.price / product.original_price) * 100)}%</span> : null}
      </div>
      <div className="product-related-copy">
        <small>{categoryLabel(product.category, 'Marketplace')}</small>
        <h3>{product.name || 'Product'}</h3>
        <strong>{money(product.price)}</strong>
        <p><i className="fa-solid fa-location-dot" /> {product.location || 'Nigeria'}</p>
      </div>
    </a>
  );
}
