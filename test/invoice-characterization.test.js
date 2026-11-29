var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function orderFromLedger(items, coupon) {
  var totals = pricing.computeTotals(items, coupon);
  var db = { nextOrderId: 1001, orders: [] };
  var order = {
    id: 1001,
    date: '2026-01-01',
    customer: 'Test customer',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
  db.orders.push(order);
  return { db: db, order: order, totals: totals };
}

test('invoice uses the order pricing HSN slab and reconciles with the ledger', function () {
  var item = { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 };
  var example = orderFromLedger([item], '');
  var invoiceFigures = invoice.computeInvoiceFigures(example.order);

  assert.equal(example.totals.tax, 5);
  assert.equal(example.totals.total, 105);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
  assert.equal(invoiceFigures.tax, 5);
  assert.equal(invoiceFigures.cgst, 2.5);
  assert.equal(invoiceFigures.sgst, 2.5);
  assert.equal(invoiceFigures.total, 105);
  assert.equal(reports.getGstReconciliation(example.db).rows[0].matched, true);
});

test('invoice coupon discount and GST match the capped, post-discount ledger calculation', function () {
  var item = { id: 2, name: 'Rice', sku: 'RICE', hsn: '1006', price: 2000, qty: 1 };
  var example = orderFromLedger([item], 'SAVE10');
  var invoiceFigures = invoice.computeInvoiceFigures(example.order);

  assert.equal(example.totals.discount, 150);
  assert.equal(example.totals.tax, 92.5);
  assert.equal(example.totals.total, 1942.5);
  assert.equal(invoiceFigures.discount, 150);
  assert.equal(invoiceFigures.tax, 92.5);
  assert.equal(invoiceFigures.cgst, 46.25);
  assert.equal(invoiceFigures.sgst, 46.25);
  assert.equal(invoiceFigures.total, 1942.5);
});

test('invoice line GST reflects its apportioned coupon discount', function () {
  var item = { id: 3, name: 'Packaged tea', sku: 'TEA', hsn: '0902', price: 100, qty: 1 };
  var example = orderFromLedger([item], 'WELCOME');
  var invoiceFigures = invoice.computeInvoiceFigures(example.order);

  assert.deepEqual(invoiceFigures.rows[0], {
    name: 'Packaged tea', sku: 'TEA', hsn: '0902', qty: 1, price: 100,
    gstPercent: 18, line: 100, lineTax: 17.1
  });
  assert.equal(example.totals.discount, 5);
  assert.equal(example.totals.tax, 17.1);
  assert.equal(invoiceFigures.total, 112.1);
});

test('invoice recalculates from order lines instead of stored ledger figures', function () {
  var item = { id: 4, name: 'Oil', sku: 'OIL', hsn: '1512', price: 200, qty: 2 };
  var example = orderFromLedger([item], '');
  example.order.subtotal = 1;
  example.order.discount = 99;
  example.order.tax = 0;
  example.order.total = 2;

  var invoiceFigures = invoice.computeInvoiceFigures(example.order);
  var row = reports.getGstReconciliation(example.db).rows[0];

  assert.equal(invoiceFigures.subtotal, 400);
  assert.equal(invoiceFigures.tax, 20);
  assert.equal(invoiceFigures.total, 420);
  assert.equal(row.ledgerTotal, 2);
  assert.equal(row.invoiceTotal, 420);
  assert.equal(row.delta, 418);
});
