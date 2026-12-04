import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleRetailerOffers} from './retailer-offers.mjs';

const request = part => new Request('https://inta.example/api/retailer-offers?part=' + part);

test('unconfigured providers and unmatched catalog entries never return invented offers', async () => {
  const fetcher = () => assert.fail('Unexpected retailer request');
  const unavailable = await handleRetailerOffers(request('samsung-990-pro-2tb'), {}, fetcher);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).status, 'unconfigured');
  const foreign = await handleRetailerOffers(request('samsung-990-pro-1tb'), {INTA_BEST_BUY_KEY: 'test'}, fetcher);
  assert.equal(foreign.status, 404);
});

test('Best Buy observations require matching retailer SKU and manufacturer variant', async () => {
  const env = {INTA_BEST_BUY_KEY: 'fixture-token'};
  const req = request('samsung-990-pro-2tb');
  const incorrect = await handleRetailerOffers(req, env, () =>
    Response.json({sku: 6523595, modelNumber: 'MZ-V9P2T0CW'}));
  assert.equal(incorrect.status, 503);
  let requests = 0;
  const fixture = (url, init) => {
    requests++;
    assert.equal(url.origin, 'https://api.bestbuy.com');
    assert.equal(url.pathname, '/v1/products/6523595.json');
    assert.equal(init.redirect, 'error');
    return Response.json({sku: 6523595, modelNumber:'MZ-V9P2T0B/AM', salePrice: 199.99,
      onlineAvailability: true, customerReviewAverage: 4.9, customerReviewCount: 812,
      url: 'https://untrusted.example/product'});
  };
  const replies = await Promise.all([1,2].map(() => handleRetailerOffers(req, env, fixture)));
  const {offer} = await replies[0].json();
  assert.equal(requests, 1);
  assert.equal(offer.priceCents, 19999);
  assert.equal(offer.lowestListedShippingCents, null);
  assert.equal(offer.productRating, 4.9);
  assert.equal(offer.url, 'https://www.bestbuy.com/product/samsung-990-pro-2tb/J3ZYG28J3S');
  assert.equal((await replies[1].json()).status, 'verified');
  assert.ok(!JSON.stringify(offer).includes('fixture-token'));
});
