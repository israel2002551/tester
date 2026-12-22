// "Post to WhatsApp Status": a ready-made 1080 x 1920 picture of a product or
// a store, drawn in the browser, that a seller or buyer shares to WhatsApp
// (and picks "My status") with the link as its caption.
//
// openStatusShare() shows the picture in a small sheet with Share, Download
// and Copy caption buttons. The Share button is a fresh tap, which the
// browser's share sheet needs: building the picture can take longer than the
// first tap stays valid. Used by the product page (ProductPage.jsx) and the
// marketplace script (app.js, through window.BuysellStatusCard).
import { cardImage } from './categoryData.js';
import { productSearchImages } from './productData.js';

const WIDTH = 1080;
const HEIGHT = 1920;
const FOREST = '#1b4332';
const GREEN = '#2e7d32';
const GOLD = '#f4b400';
const FONT = '"DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const LOGO_URL = '/brand/png/buysell_mono_white.png';
const ICON_URL = '/brand/png/buysell_icon_green.png';
const SITE = 'https://www.buysell-marketplace.com';

export const naira = value => `₦${Math.round(Number(value) || 0).toLocaleString('en-NG')}`;

function siteOrigin() {
  const host = typeof window === 'undefined' ? '' : window.location.hostname;
  return !host || /(^|\.)buysell-marketplace\.com$/.test(host) ? SITE : window.location.origin;
}

export const productLink = product => `${siteOrigin()}/product?id=${encodeURIComponent(product.id)}`;
export const storeLink = sellerId => `${siteOrigin()}/store/${encodeURIComponent(sellerId)}`;

/** A picture as an ImageBitmap, or null if it can't be loaded (or drawn without CORS). */
async function loadPicture(url) {
  if (!url) return null;
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) return null;
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
}

async function fontsReady() {
  try {
    await Promise.all([document.fonts.load(`800 80px ${FONT}`), document.fonts.load(`500 40px ${FONT}`)]);
  } catch {
    // The system font is fine.
  }
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws `picture` to fill the box (cropping, like object-fit: cover), with rounded corners. */
function drawCover(ctx, picture, x, y, w, h, r) {
  ctx.save();
  roundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  if (picture) {
    const scale = Math.max(w / picture.width, h / picture.height);
    const dw = picture.width * scale;
    const dh = picture.height * scale;
    ctx.drawImage(picture, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

/** Up to `maxLines` lines of `text` that fit `width`, the last cut with "…" if it runs over. */
function wrapLines(ctx, text, width, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  let index = 0;
  for (; index < words.length; index += 1) {
    const next = line ? `${line} ${words[index]}` : words[index];
    if (!line || ctx.measureText(next).width <= width) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[index];
    if (lines.length === maxLines) break;
  }
  if (index >= words.length && line) lines.push(line);
  const cut = index < words.length;
  return lines.map((text, i) => {
    const last = i === lines.length - 1;
    if (!(last && cut) && ctx.measureText(text).width <= width) return text;
    let short = text;
    while (short && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1).trimEnd();
    return `${short}…`;
  });
}

function background(ctx) {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, FOREST);
  gradient.addColorStop(1, GREEN);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Two soft circles, so the background isn't flat.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath(); ctx.arc(WIDTH - 80, 260, 320, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(60, HEIGHT - 360, 260, 0, Math.PI * 2); ctx.fill();
}

function drawLogo(ctx, logo) {
  if (logo) {
    const w = 330;
    const h = w * (logo.height / logo.width);
    ctx.drawImage(logo, (WIDTH - w) / 2, 70, w, h);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 72px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('BUYSELL', WIDTH / 2, 160);
  }
}

/** A gold pill with `text`, centred at `y` (its top). Returns its height. */
function pricePill(ctx, text, y) {
  ctx.font = `800 92px ${FONT}`;
  const w = Math.min(WIDTH - 120, ctx.measureText(text).width + 110);
  const h = 140;
  ctx.fillStyle = GOLD;
  roundedRect(ctx, (WIDTH - w) / 2, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = FOREST;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, WIDTH / 2, y + h / 2 + 4);
  ctx.textBaseline = 'alphabetic';
  return h;
}

/** The white bar at the bottom: what to do next and where. */
function footer(ctx, lead) {
  const y = HEIGHT - 250;
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 60, y, WIDTH - 120, 180, 36);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = FOREST;
  ctx.font = `800 50px ${FONT}`;
  ctx.fillText(lead, WIDTH / 2, y + 78);
  ctx.fillStyle = '#4b5b52';
  ctx.font = `500 38px ${FONT}`;
  ctx.fillText('buysell-marketplace.com', WIDTH / 2, y + 136);
}

function trustLine(ctx, y) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = `500 36px ${FONT}`;
  ctx.fillText('Pay BUYSELL, not a stranger.', WIDTH / 2, y);
  ctx.fillText('Every payment is checked before your order moves.', WIDTH / 2, y + 50);
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not make the picture.'))), 'image/jpeg', 0.9);
  });
}

function newCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

/** The status picture for a product, as a JPEG Blob. */
export async function productStatusImage(product) {
  const photoUrl = productSearchImages(product, { limit: 1 })[0] || '';
  const [logo, photo] = await Promise.all([loadPicture(LOGO_URL), loadPicture(photoUrl), fontsReady()]);
  const fallbackIcon = photo ? null : await loadPicture(ICON_URL);
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  background(ctx);
  drawLogo(ctx, logo);

  const box = { x: 90, y: 240, w: 900, h: 900 };
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  roundedRect(ctx, box.x, box.y, box.w, box.h, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  drawCover(ctx, photo, box.x, box.y, box.w, box.h, 44);
  if (!photo && fallbackIcon) ctx.drawImage(fallbackIcon, WIDTH / 2 - 160, box.y + box.h / 2 - 160, 320, 320);

  // Name (two lines at most), price, then the trust line, above the footer.
  let y = box.y + box.h + 95;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = `800 62px ${FONT}`;
  const lines = wrapLines(ctx, product.name || 'On BUYSELL', WIDTH - 140, 2);
  lines.forEach(line => { ctx.fillText(line, WIDTH / 2, y); y += 76; });
  y += pricePill(ctx, naira(product.price), y - 36) + 34;
  trustLine(ctx, y);
  footer(ctx, 'Tap the link to order');
  return canvasBlob(canvas);
}

/** The status picture for a store: its name, logo and four of its products. */
export async function storeStatusImage({ name, logoUrl = '', productCount = 0, products = [] }) {
  const picks = products.filter(row => row && (row.image_url || (Array.isArray(row.images) && row.images.length))).slice(0, 4);
  const [logo, storeLogo, photos] = await Promise.all([
    loadPicture(LOGO_URL),
    loadPicture(logoUrl),
    Promise.all(picks.map(row => loadPicture(cardImage(row, 480)))),
    fontsReady(),
  ]);
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  background(ctx);
  drawLogo(ctx, logo);

  let y = 290;
  if (storeLogo) {
    const size = 170;
    ctx.save();
    ctx.beginPath();
    ctx.arc(WIDTH / 2, y + size / 2, size / 2 + 8, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
    drawCover(ctx, storeLogo, WIDTH / 2 - size / 2, y, size, size, size / 2);
    y += size + 90;
  } else {
    y += 60;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = `800 68px ${FONT}`;
  wrapLines(ctx, name || 'BUYSELL store', WIDTH - 140, 2).forEach(line => { ctx.fillText(line, WIDTH / 2, y); y += 80; });
  if (productCount > 0) {
    ctx.fillStyle = GOLD;
    ctx.font = `700 44px ${FONT}`;
    ctx.fillText(`${productCount.toLocaleString('en-NG')} ${productCount === 1 ? 'product' : 'products'} on BUYSELL`, WIDTH / 2, y + 6);
    y += 70;
  }

  // Four product tiles, two by two, each with its price.
  const gap = 24;
  const tile = 400;
  const left = (WIDTH - tile * 2 - gap) / 2;
  const top = y + 10;
  picks.forEach((row, index) => {
    const x = left + (index % 2) * (tile + gap);
    const ty = top + Math.floor(index / 2) * (tile + gap);
    drawCover(ctx, photos[index], x, ty, tile, tile, 32);
    ctx.font = `800 40px ${FONT}`;
    const label = naira(row.price);
    const w = ctx.measureText(label).width + 44;
    ctx.fillStyle = GOLD;
    roundedRect(ctx, x + 20, ty + tile - 82, w, 62, 31);
    ctx.fill();
    ctx.fillStyle = FOREST;
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 42, ty + tile - 37);
    ctx.textAlign = 'center';
  });
  if (!picks.length) trustLine(ctx, top + 120);
  footer(ctx, 'Tap the link to shop');
  return canvasBlob(canvas);
}

export function productCaption(product) {
  return `${product.name} - ${naira(product.price)}\nOrder safely on BUYSELL: ${productLink(product)}`;
}

export function storeCaption(name, sellerId) {
  return `Shop ${name || 'my store'} on BUYSELL Nigeria: ${storeLink(sellerId)}`;
}

// ---------------------------------------------------------------------------
// The sheet: picture preview, Share, Download, Copy caption.

const STYLE_ID = 'bs-status-share-style';
const CSS = `
.bs-status{position:fixed;inset:0;z-index:2147483000;background:rgba(10,20,15,.72);display:flex;align-items:center;justify-content:center;padding:16px;font-family:${FONT}}
.bs-status__panel{background:#fff;border-radius:18px;max-width:380px;width:100%;max-height:calc(100vh - 32px);overflow:auto;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.bs-status__head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.bs-status__title{font-weight:800;font-size:17px;color:${FOREST};margin:0}
.bs-status__close{border:0;background:#eef2ef;color:${FOREST};width:34px;height:34px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer}
.bs-status__frame{aspect-ratio:9/16;max-height:52vh;margin:0 auto;border-radius:12px;background:#e7efe9;display:flex;align-items:center;justify-content:center;overflow:hidden}
.bs-status__frame img{width:100%;height:100%;object-fit:contain;display:block}
.bs-status__note{font-size:13px;color:#4b5b52;margin:10px 0 12px;line-height:1.45}
.bs-status__actions{display:grid;gap:8px}
.bs-status__btn{border:0;border-radius:12px;padding:12px 14px;font:700 15px ${FONT};cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px}
.bs-status__btn--wa{background:#25d366;color:#fff}
.bs-status__btn--plain{background:#eef2ef;color:${FOREST}}
.bs-status__btn[disabled]{opacity:.55;cursor:wait}
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function canShareFile(file) {
  try {
    return Boolean(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the status sheet. `makeImage` returns the picture's Blob; `caption`
 * is the text (with the link) that goes with it. Resolves when the sheet closes.
 */
export function openStatusShare({ title = 'Post to WhatsApp Status', makeImage, caption, fileName = 'buysell-status.jpg' }) {
  ensureStyle();
  const root = document.createElement('div');
  root.className = 'bs-status';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', title);
  root.innerHTML = `
    <div class="bs-status__panel">
      <div class="bs-status__head"><p class="bs-status__title"></p><button type="button" class="bs-status__close" aria-label="Close">×</button></div>
      <div class="bs-status__frame"><span class="bs-status__wait">Making your picture…</span></div>
      <p class="bs-status__note"></p>
      <div class="bs-status__actions">
        <button type="button" class="bs-status__btn bs-status__btn--wa" data-act="share" disabled><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Share to WhatsApp</button>
        <button type="button" class="bs-status__btn bs-status__btn--plain" data-act="download" disabled><i class="fa-solid fa-download" aria-hidden="true"></i> Download picture</button>
        <button type="button" class="bs-status__btn bs-status__btn--plain" data-act="copy"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy caption and link</button>
      </div>
    </div>`;
  root.querySelector('.bs-status__title').textContent = title;
  const note = root.querySelector('.bs-status__note');
  const frame = root.querySelector('.bs-status__frame');
  const shareBtn = root.querySelector('[data-act="share"]');
  const downloadBtn = root.querySelector('[data-act="download"]');
  const copyBtn = root.querySelector('[data-act="copy"]');
  document.body.appendChild(root);

  let objectUrl = '';
  let file = null;
  let resolveClosed;
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  const close = () => {
    root.remove();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    document.removeEventListener('keydown', onKey);
    resolveClosed();
  };
  const onKey = event => { if (event.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  root.addEventListener('click', event => { if (event.target === root) close(); });
  root.querySelector('.bs-status__close').addEventListener('click', close);

  copyBtn.addEventListener('click', async () => {
    copyBtn.textContent = (await copyText(caption)) ? 'Caption copied' : 'Could not copy';
  });

  downloadBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  shareBtn.addEventListener('click', async () => {
    if (!file) return;
    // WhatsApp keeps the text as the picture's caption; the link goes in the
    // text because some apps drop a separate url when a file is shared.
    await copyText(caption);
    try {
      await navigator.share({ files: [file], text: caption, title });
    } catch (error) {
      if (error?.name !== 'AbortError') note.textContent = 'Sharing did not open. Download the picture, then post it from WhatsApp. The caption is copied.';
    }
  });

  Promise.resolve()
    .then(makeImage)
    .then(blob => {
      file = new File([blob], fileName, { type: 'image/jpeg' });
      objectUrl = URL.createObjectURL(blob);
      frame.innerHTML = '';
      const img = document.createElement('img');
      img.src = objectUrl;
      img.alt = 'Your status picture';
      frame.appendChild(img);
      downloadBtn.disabled = false;
      if (canShareFile(file)) {
        shareBtn.disabled = false;
        note.textContent = 'Tap Share, pick WhatsApp, then "My status". The caption with your link is also copied, so you can paste it if WhatsApp leaves it out.';
      } else {
        shareBtn.remove();
        note.textContent = 'Download the picture, then post it to your WhatsApp Status from your phone, with the caption and link (Copy caption).';
      }
    })
    .catch(error => {
      console.warn('Status picture failed:', error);
      frame.innerHTML = '';
      frame.textContent = 'Could not make the picture.';
      shareBtn.remove();
      downloadBtn.remove();
      note.textContent = 'You can still copy the caption and link and post them on your status.';
    });

  return closed;
}

export function shareProductStatus(product) {
  return openStatusShare({
    title: 'Post to WhatsApp Status',
    makeImage: () => productStatusImage(product),
    caption: productCaption(product),
    fileName: 'buysell-product-status.jpg',
  });
}

export function shareStoreStatus({ sellerId, name, logoUrl, productCount, products }) {
  return openStatusShare({
    title: 'Post your store to WhatsApp Status',
    makeImage: () => storeStatusImage({ name, logoUrl, productCount, products }),
    caption: storeCaption(name, sellerId),
    fileName: 'buysell-store-status.jpg',
  });
}
