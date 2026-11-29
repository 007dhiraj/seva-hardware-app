const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../www/business-core.js');
const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');

test('purchase share text includes supplier reference, item, discount, GST, paid and balance', () => {
  const purchase = {
    no: 3, txnId: 'FB/26-27/PUR/0003', date: '2026-11-25', party: 'Supplier A',
    ref: 'SUP-INV-88',
    lines: [{ name: 'Steel sheet', qty: 2, unit: 'pcs', price: 50, gst: 18 }],
    subtotal: 100, discount: 5, taxable: 95, charges: 4, chargesGstRate: 5,
    chargesTax: 0.2, itemTax: 17.1, tax: 17.3, total: 116.5, paid: 50
  };
  const before = JSON.stringify(purchase);
  const text = Core.purchaseInvoiceText(purchase, 'Free Bill');
  for (const value of [
    'Free Bill', 'FB/26-27/PUR/0003', 'Supplier A', 'SUP-INV-88',
    'Steel sheet: 2 pcs × ₹50.00 | GST 18%', 'Subtotal: ₹100.00',
    'Discount: ₹5.00', 'Taxable value: ₹95.00', 'Additional charges: ₹4.00',
    'GST on items: ₹17.10', 'GST on charges @5%: ₹0.20',
    'Total GST: ₹17.30', 'Total: ₹116.50', 'Paid: ₹50.00', 'Balance due: ₹66.50'
  ]) assert.ok(text.includes(value), 'Missing purchase statement value: ' + value);
  assert.equal(JSON.stringify(purchase), before, 'purchase source record must not be mutated');
});

test('supplier ledger rows retain purchase IDs for opening the original purchase record', () => {
  const rows = Core.partyLedgerRows({ name: 'Supplier A' }, {
    purchases: [{ id: 'purchase-123', date: '2026-11-25', party: 'Supplier A', total: 100, paid: 20, ref: 'SUP-INV-88' }]
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'purchase');
  assert.equal(rows[0].ref, 'purchase-123');
  assert.equal(rows[0].balance, -80);
});

test('purchase history and supplier ledger expose view, print/PDF and share actions', () => {
  assert.match(app, /function showPurchaseInvoice\(b\)/);
  assert.match(app, /function sharePurchaseInvoice\(id\)/);
  assert.match(app, /function openLedgerPurchase\(id\)/);
  assert.match(app, /data-view-purchase=/);
  assert.match(app, /showPurchaseInvoice\(b\)/);
  assert.match(app, /Print \/ Save as PDF/);
  assert.match(app, /Share purchase details/);
  assert.match(app, /View Purchase/);
  assert.match(app, /Internal purchase record only/);
});
