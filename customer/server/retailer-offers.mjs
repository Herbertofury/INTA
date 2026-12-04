import {RETAILER_PRODUCTS} from '../retailer-products.mjs';

const fields = [
  'sku', 'modelNumber', 'salePrice', 'onlineAvailability', 'onlineAvailabilityUpdateDate',
  'customerReviewAverage', 'customerReviewCount', 'shippingCost', 'url',
];
const cache = new Map();
const pending = new Map();
const ttl = 120_000;
const reply = (payload, status = 200) => Response.json(payload, {
  status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
});
const cents = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
  ? Math.round(value * 100) : null;

function productLink(value, fallback) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://www.bestbuy.com') return url.href;
  } catch {}
  return fallback;
}

async function load(part, sku, token, fetcher) {
  const url = new URL('https://api.bestbuy.com/v1/products/' + sku + '.json');
  url.searchParams.set('apiKey', token);
  url.searchParams.set('show', fields.join(','));
  const response = await fetcher(url, {signal: AbortSignal.timeout(6000), redirect: 'error'});
  if (!response.ok) throw Error('Best Buy products endpoint unavailable.');
  const product = await response.json();
  if (String(product.sku) !== sku || product.modelNumber !== part.model) {
    throw Error('Best Buy returned a different model.');
  }
  return {
    provider: 'Best Buy', model: part.model, providerSku: sku, currency: 'USD',
    url: productLink(product.url, part.bestBuyUrl),
    priceCents: cents(product.salePrice),
    onlineAvailability: typeof product.onlineAvailability === 'boolean' ? product.onlineAvailability : null,
    availabilityUpdatedAt: typeof product.onlineAvailabilityUpdateDate === 'string'
      ? product.onlineAvailabilityUpdateDate : null,
    lowestListedShippingCents: cents(product.shippingCost),
    productRating: typeof product.customerReviewAverage === 'number' &&
      product.customerReviewAverage >= 0 && product.customerReviewAverage <= 5
      ? product.customerReviewAverage : null,
    productReviewCount: Number.isSafeInteger(product.customerReviewCount) && product.customerReviewCount >= 0
      ? product.customerReviewCount : null,
    observedAt: new Date().toISOString(),
  };
}

export async function handleRetailerOffers(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/retailer-offers') return null;
  if (request.method !== 'GET') return reply({status: 'method-not-allowed'}, 405);
  const id = url.searchParams.get('part');
  const part = Object.hasOwn(RETAILER_PRODUCTS, id) ? RETAILER_PRODUCTS[id] : null;
  const sku = part?.bestBuySku;
  if (!sku) return reply({status: 'unknown-product'}, 404);
  if (!env.INTA_BEST_BUY_KEY) return reply({status: 'unconfigured'}, 503);
  const prior = cache.get(sku);
  if (prior && prior.expires > Date.now()) return reply({status: 'verified', offer: prior.offer});
  if (!pending.has(sku)) {
    pending.set(sku, load(part, sku, env.INTA_BEST_BUY_KEY, fetcher).then(offer => {
      cache.set(sku, {offer, expires: Date.now() + ttl});
      return offer;
    }).finally(() => pending.delete(sku)));
  }
  try { return reply({status: 'verified', offer: await pending.get(sku)}); }
  catch { return reply({status: 'unavailable'}, 503); }
}
