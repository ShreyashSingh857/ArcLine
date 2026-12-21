import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Run against a disposable generated commerce deployment. This consumes stock.
const base = process.env.COMMERCE_URL || 'http://localhost:4000';
async function call(route, { method = 'GET', body, key, status = 200 } = {}) {
  const response = await fetch(base + route, { method, headers: {
    ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'Idempotency-Key': key } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  assert.equal(response.status, status, `${method} ${route}: ${JSON.stringify(data)}`);
  return data;
}
assert.equal((await call('/api/health')).status, 'ok');
assert.match(await (await fetch(base)).text(), /<html/i);
const products = await call('/api/products');
assert.ok(products.length >= 1);
const product = products.find(p => p.stock > 0);
assert.ok(product, 'A seeded product must have stock');
const order = { items: [{ productId: product.id, quantity: 1 }],
  customer: { name: 'Local test', email: 'test@example.invalid', address: 'Local test address' } };
const key = randomUUID();
const created = await call('/api/orders', { method: 'POST', body: order, key, status: 201 });
assert.equal(created.totalCents, product.priceCents);
assert.equal((await call('/api/orders', { method: 'POST', body: order, key, status: 201 })).id, created.id);
assert.equal((await call('/api/orders/' + created.id)).id, created.id);
assert.equal((await call('/api/products')).find(p => p.id === product.id).stock, product.stock - 1);
await call('/api/orders', { method: 'POST', body: { ...order, items: [] }, status: 400 });
await call('/api/orders', { method: 'POST', body: { ...order, items: [{ productId: '00000000-0000-4000-8000-000000000000', quantity: 1 }] }, status: 409 });
await call('/api/orders', { method: 'POST', body: { ...order, customer: { ...order.customer, name: 'Changed' } }, key, status: 409 });
console.log('Commerce smoke passed: storefront, catalog, checkout, idempotency, stock and error handling.');
