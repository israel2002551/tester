// Prices never belong in a listing's name or description: the price field
// carries BUYSELL's price (the seller's price plus commission), so a figure
// left in a caption shows buyers the markup or contradicts the price. Both
// WhatsApp bots post through whatsapp-listing-action, so it cleans here.

// Quantities that look like amounts but are specifications: 33,000mAh, 1,000W.
const UNIT_AHEAD = String.raw`(?!\s*(?:mah|w\b|watts?|kwh|wh\b|gb|tb|mb|hz|ml\b|l\b|liters?|litres?|cm|mm|kg|g\b|pcs|pieces|units|v\b|mg))`;

export function stripPriceFromText(text: string): string {
  if (!text) return "";
  return text
    // "🏷️ ₦20,000" and "🏷️20,000": the tag goes with the amount.
    .replace(/\u{1F3F7}\u{FE0F}?\s*(?:₦|#|N)?\s*\d[\d,]*(?:\.\d+)?\s*[kKmM]?/gu, "")
    // AI phrasing: "now available for just ₦18000", "at an unbeatable price of ₦16000".
    .replace(/\s*,?\s*(?:for|at)\s+(?:just|only)\s*(?:₦|#|NGN|N)?\s*\d[\d,]*(?:\.\d+)?\s*[kKmM]?\b/gi, "")
    .replace(/\s*,?\s*(?:all\s+)?(?:for|at)\s+an?\s+(?:affordable|unbeatable|amazing|great|incredible|competitive)\s+price\s+of\s*(?:₦|#|NGN|N)?\s*\d[\d,]*(?:\.\d+)?\s*[kKmM]?\b/gi, "")
    .replace(/(?:\bprice\b|\basking\b|\bcost\b|\bgoing for\b|\bselling for\b|\blast price\b|\bfor\b|\bat\b|\bonly\b|\beach\b)\s*[:=#-]?\s*(?:₦|NGN|Naira|N)?\s*(?:\d{1,3}(?:[ ,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(?:k|m|thousand|million))?/gi, "")
    // Seller-only figures: "Sales 7000", "Resell #___7500", "Retail price 15k".
    .replace(/\b(?:sales|resell(?:\s+to)?|resale|retail(?:\s+price)?|promo\s+price|discount\s+price)\b\s*[:;=-]?\s*(?:₦|#|NGN|N)?\s*_*\s*#?\s*\d[\d,]*(?:\.\d+)?\s*[kKmM]?/gi, "")
    .replace(/(?:₦|\bngn\b|\bnaira\b|\bN(?=\s*\d))\s*(?:\d{1,3}(?:[ ,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(?:k|m|thousand|million))?/gi, "")
    // "#9500": # is written for the naira sign.
    .replace(/#\s*_*\s*#?\s*\d{3,}(?:,\d{3})*(?:\.\d+)?\s*[kKmM]?/g, "")
    .replace(new RegExp(String.raw`\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b${UNIT_AHEAD}`, "gi"), "")
    // Remove "Price: 350k", "Cost: ₦50,000", "Going for 1.5m", "last price 25k", etc.
    .replace(/(?:\bprice\b|\basking\b|\bcost\b|\bgoing for\b|\bselling for\b|\blast price\b)\s*[:=-]?\s*(?:₦|NGN)?\s*[\d,]+(?:\.\d+)?\s*[kKmM]?/gi, "")
    // Remove remaining price phrases like "last price", "asking price"
    .replace(/\b(?:last|asking)\s+price\b/gi, "")
    // Remove Naira symbols and following numbers e.g. ₦50,000, ₦ 350k
    .replace(/₦\s*[\d,]+(?:\.\d+)?\s*[kKmM]?/gi, "")
    // Remove NGN numbers e.g. NGN 50,000
    .replace(/\bngn\s*[\d,]+(?:\.\d+)?\s*[kKmM]?/gi, "")
    // Remove standalone shorthand e.g. 350k, 45k, 1.5m, 2.5M
    .replace(/(^|\s)\d+(?:[.,]\d+)?\s*[kKmM]\b/gi, "$1")
    // Remove standalone amounts with 4-9 digits if preceded by sale words
    .replace(/(?:\bfor\b|\bat\b|\b#)\s*[\d,]{4,10}\b/gi, "")
    .replace(/^\s*resell(?:\s+to)?\s*$/gim, "")
    // Clean up repetitive or orphaned punctuation
    .replace(/[ \t]+/g, " ")
    .replace(/\s*([.,;:!?-])\s*([.,;:!?-])+/g, "$1")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/^\s*[,:;-]\s*/gm, "")
    .replace(/\s*[,:;-]\s*$/gm, "")
    // Words left with nothing after them: "*ITEM PRICE:*", "Price", "Each".
    .replace(/^\s*\*?\s*(?:item\s+)?(?:price|prices)\s*\*?\s*[:;]?\s*\*?\s*$/gim, "")
    .replace(/^\s*(?:each|only)\s*$/gim, "")
    .replace(/\u{1F3F7}\u{FE0F}?\s*$/gmu, "")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}

// The listing's own source price wherever it is written out: 16000, 16,000,
// 16k, 1.5m. Captions often carry it bare ("16000 boxed"), which a general
// rule cannot tell from a quantity, but the exact figure is known here.
export function withoutSourcePrice(text: string, sourcePrice: number | null | undefined): string {
  const price = Number(sourcePrice);
  if (!text || !Number.isInteger(price) || price < 500) return text || "";
  const forms = [String(price), price.toLocaleString("en-US")];
  if (price % 100 === 0 && price >= 1_000) forms.push(`${price / 1_000}k`);
  if (price % 100_000 === 0 && price >= 1_000_000) forms.push(`${price / 1_000_000}m`);
  let clean = text;
  for (const form of forms) {
    const escaped = form.replace(/[.,]/g, "\\$&");
    // Not inside a longer number or decimal ("116000", "16,000,000"), and
    // not a quantity that happens to match ("2000mAh").
    clean = clean.replace(new RegExp(String.raw`(^|[^\d,])${escaped}(?!\d|,\d|\.\d)${UNIT_AHEAD}(?:\s*only\b)?`, "gi"), "$1");
  }
  return clean;
}

// Name and description text for a listing whose source price is known.
export function cleanListingText(text: string, sourcePrice: number | null | undefined): string {
  return stripPriceFromText(withoutSourcePrice(stripPriceFromText(text), sourcePrice));
}
