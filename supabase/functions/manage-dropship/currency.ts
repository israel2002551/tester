// Works out which currency a scraped supplier price is in. The scraper browses
// supplier sites as a US visitor, so prices usually come back in dollars, and a
// dollar figure must never be saved as a naira price.

const SYMBOLS: Array<[RegExp, string]> = [
  [/₦|\bNGN\b|naira/i, "NGN"],
  [/\bUSD\b|\$/i, "USD"],
  [/€|\bEUR\b/i, "EUR"],
  [/£|\bGBP\b/i, "GBP"],
  [/¥|\bCNY\b|\bRMB\b|yuan/i, "CNY"],
]

// Each hint is a currency code (from a meta tag or page data) or the text the
// price was read from, such as "US $12.99". The first hint that names a
// currency wins; "" means unknown.
export function currencyOf(...hints: Array<string | null | undefined>): string {
  for (const hint of hints) {
    const text = String(hint ?? "").trim()
    if (!text) continue
    if (/^[A-Za-z]{3}$/.test(text)) return text.toUpperCase()
    for (const [pattern, code] of SYMBOLS) {
      if (pattern.test(text)) return code
    }
  }
  return ""
}
