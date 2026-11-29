const fs = require('node:fs');
const path = require('node:path');
const appPath = path.join('www', 'app.js');
const corePath = path.join('www', 'business-core.js');
const cssPath = path.join('www', 'style.css');
for (const file of [appPath, corePath, cssPath]) if (!fs.existsSync(file)) throw new Error('Required generated app asset is missing: ' + file);
let app = fs.readFileSync(appPath, 'utf8');
let core = fs.readFileSync(corePath, 'utf8');
let css = fs.readFileSync(cssPath, 'utf8');
const coreExport = core.match(/^  return \{[^\n]*monthlySalesComparison[^\n]*\};$/m);
if (!coreExport) throw new Error('Business-core export anchor changed; refusing partial purchase-invoice patch.');
if (!core.includes('function purchaseInvoiceText(')) {
  const helper = [
    "  function purchaseInvoiceText(purchase, businessName = 'My Business') {",
    '    const item = purchase || {};',
    "    const money = value => '₹' + roundMoney(value || 0).toFixed(2);",
    '    const lines = Array.isArray(item.lines) ? item.lines : [];',
    '    const output = [',
    "      String(businessName || 'My Business'),",
    "      'Purchase Record · ' + (item.txnId || ('Purchase #' + (item.no ?? ''))),",
    "      'Date: ' + String(item.date || ''),",
    "      'Supplier: ' + String(item.party || ''),",
    "      'Supplier invoice: ' + String(item.ref || '-'),",
    "      ...lines.map(line => String(line.name || 'Item') + ': ' + Number(line.qty || 0) + ' ' + String(line.unit || '') + ' × ' + money(line.price) + ' | GST ' + Number(line.gst || 0) + '%'),",
    "      'Subtotal: ' + money(item.subtotal ?? item.sub),",
    "      'Discount: ' + money(item.discount),",
    "      'Taxable value: ' + money(item.taxable ?? (Number(item.subtotal ?? item.sub ?? 0) - Number(item.discount || 0))),",
    "      'Additional charges: ' + money(item.charges),",
    "      'GST on items: ' + money(item.itemTax ?? Math.max(0, Number(item.tax || 0) - Number(item.chargesTax || 0))),",
    "      'GST on charges @' + Number(item.chargesGstRate || 0) + '%: ' + money(item.chargesTax),",
    "      'Total GST: ' + money(item.tax),",
    "      'Total: ' + money(item.total),",
    "      'Paid: ' + money(item.paid),",
    "      'Balance due: ' + money(Number(item.total || 0) - Number(item.paid || 0))",
    '    ];',
    "    return output.join('\\n');",
    '  }'
  ].join('\n');
  core = core.replace(coreExport[0], helper + '\n' + coreExport[0].replace('monthlySalesComparison };', 'monthlySalesComparison, purchaseInvoiceText };'));
}
if (core.includes("detail: item.ref || 'Purchase', kind: 'purchase'")) core = core.replace("detail: item.ref || 'Purchase', kind: 'purchase'", "detail: item.ref || 'Purchase', ref: item.id, kind: 'purchase'");
else if (!core.includes("detail: item.ref || 'Purchase', ref: item.id, kind: 'purchase'")) throw new Error('Purchase ledger row anchor changed.');
function replaceFunction(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker), end = source.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error(label + ' function anchor not found.');
  return source.slice(0, start) + replacement + source.slice(end);
}
const renderPurchases = [
  'function renderPurchases(){',
  "  $('#purchaseHistory').innerHTML=db.purchases.slice().reverse().slice(0,10).map(b=>'<div class=\"row\"><div><b>Purchase #'+b.no+' · '+esc(b.party)+'</b><small>'+esc(b.date)+' · '+esc(b.txnId||'')+' · Supplier bill: '+esc(b.ref||'-')+'</small></div><div class=\"right\">'+fmt(b.total)+'<br><button class=\"link\" data-view-purchase=\"'+esc(b.id)+'\">View</button></div></div>').join('')||'No purchase entries.';",
  '}'
].join('\n');
app = replaceFunction(app, 'function renderPurchases(){', '\nfunction renderExpenses', renderPurchases, 'Purchase history');
const purchaseView = [
  'function purchaseShareText(b){return Core.purchaseInvoiceText(b,db.settings.name)}',
  "function sharePurchaseInvoice(id){const b=db.purchases.find(x=>x.id===id);if(!b)return;const txt=purchaseShareText(b);if(navigator.share)navigator.share({title:db.settings.name+' Purchase '+(b.no||''),text:txt}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(txt).then(()=>toast('Purchase details copied'))}",
  'function showPurchaseInvoice(b){',
  '  if(!b)return;',
  "  const supplier=db.parties.find(p=>String(p.name||'').toLowerCase()===String(b.party||'').toLowerCase());",
  '  const itemTax=Number(b.itemTax??Math.max(0,Number(b.tax||0)-Number(b.chargesTax||0))),chargesTax=Number(b.chargesTax||0);',
  "  const taxRows=b.taxMode==='gst'?'<div>GST on items: '+fmt(itemTax)+'</div><div>GST on charges @'+Number(b.chargesGstRate||0)+'%: '+fmt(chargesTax)+'</div><div>Total GST: '+fmt(b.tax)+'</div>':'GST: Not charged';",
  "  const itemRows=(b.lines||[]).map(l=>{const product=db.products.find(p=>p.id===l.productId);return '<tr><td>'+esc(l.name)+'<br><small>HSN '+esc(l.hsn||product?.hsn||'-')+'</small></td><td>'+Number(l.qty||0)+' '+esc(l.unit||'')+'</td><td>'+fmt(l.price)+'</td><td>'+(b.taxMode==='gst'?Number(l.gst||0)+'%':'—')+'</td><td class=\"num\">'+fmt(Number(l.qty||0)*Number(l.price||0))+'</td></tr>'}).join('');",
  "  const supplierDetails=esc(supplier?.phone||'-')+(supplier?.gstin?'<br>Supplier GSTIN: '+esc(supplier.gstin):'')+(supplier?.address?'<br>Supplier address: '+esc(supplier.address):'');",
  "  const html='<div class=\"invoice\"><h2>'+esc(db.settings.name)+'</h2><p class=\"center\">'+esc(db.settings.address)+'<br>'+esc(db.settings.phone)+(db.settings.gstin?' · GSTIN: '+esc(db.settings.gstin):'')+'</p><hr><h3 class=\"center\">PURCHASE RECORD</h3><p>Transaction ID: <b>'+esc(b.txnId||'')+'</b><br>Date: '+esc(b.date||'')+'<br>Supplier: <b>'+esc(b.party||'')+'</b><br>Supplier invoice no.: <b>'+esc(b.ref||'-')+'</b><br>Supplier mobile: '+supplierDetails+'</p><table><thead><tr><th>Item / HSN</th><th>Qty</th><th>Cost</th><th>GST</th><th class=\"num\">Amount</th></tr></thead><tbody>'+itemRows+'</tbody></table><div class=\"sum\">Subtotal: '+fmt(b.subtotal??b.sub)+'<br>Discount: '+fmt(b.discount)+'<br>Taxable value (items): '+fmt(b.taxable??(Number(b.subtotal??b.sub??0)-Number(b.discount||0)))+'<br>Additional charges'+(b.chargesNote?' ('+esc(b.chargesNote)+')':'')+': '+fmt(b.charges||0)+'<br>'+taxRows+'<br><b style=\"font-size:18px\">Total purchase cost: '+fmt(b.total)+'</b><br>Paid: '+fmt(b.paid)+'<br>Balance due: '+fmt(Number(b.total||0)-Number(b.paid||0))+'</div></div>';",
  "  $('#modalBody').innerHTML=html+'<div class=\"invoice-actions\"><button class=\"primary wide\" onclick=\"window.print()\">Print / Save as PDF</button><button class=\"secondary wide\" onclick=\"sharePurchaseInvoice(\\''+esc(b.id)+'\\')\">Share purchase details</button></div><small class=\"muted\">Internal purchase record only. Keep the supplier original tax invoice as the source document; this record is not a tax invoice issued by your business.</small>';",
  "  $('#modal').showModal();",
  '}',
  'function openLedgerPurchase(id){const b=db.purchases.find(x=>x.id===id);if(b)showPurchaseInvoice(b)}',
  ''
].join('\n');
if (!app.includes('function showPurchaseInvoice(b)')) {
  const at = app.indexOf('function renderHistory(){');
  if (at < 0) throw new Error('Purchase invoice insertion anchor not found.');
  app = app.slice(0, at) + purchaseView + app.slice(at);
}
const actionStart = app.indexOf("    const actions = x.kind === 'sale' ? ");
if (actionStart >= 0) {
  const actionEnd = app.indexOf(';', actionStart) + 1;
  if (actionEnd <= actionStart) throw new Error('Party-ledger action statement is incomplete.');
  const newActions = "    const actions = x.kind === 'sale' ? '<button class=\"link\" onclick=\"openLedgerSale(\\'' + esc(x.ref) + '\\')\">View Bill</button><button class=\"link\" onclick=\"whatsappInvoice(\\'' + esc(x.ref) + '\\')\">WhatsApp</button>' : x.kind === 'purchase' ? '<button class=\"link\" onclick=\"openLedgerPurchase(\\'' + esc(x.ref) + '\\')\">View Purchase</button>' : '<span class=\"muted\">Payment entry</span>';";
  app = app.slice(0, actionStart) + newActions + app.slice(actionEnd);
} else if (!app.includes('openLedgerPurchase(')) throw new Error('Party-ledger purchase action anchor changed.');
const clickAnchor = "let vs=e.target.closest('[data-view-sale]');if(vs){let b=db.sales.find(x=>x.id===vs.dataset.viewSale);if(b)showInvoice(b)}";
const clickReplacement = "let vp=e.target.closest('[data-view-purchase]');if(vp){let b=db.purchases.find(x=>x.id===vp.dataset.viewPurchase);if(b)showPurchaseInvoice(b)}let vs=e.target.closest('[data-view-sale]');if(vs){let b=db.sales.find(x=>x.id===vs.dataset.viewSale);if(b)showInvoice(b)}";
if (!app.includes(clickReplacement)) {
  if (app.includes(clickAnchor)) app = app.replace(clickAnchor, clickReplacement);
  else throw new Error('Purchase view click-handler anchor changed.');
}
const salesActions = "<button class=\"primary wide\" onclick=\"window.print()\">Print / Save as PDF</button><button class=\"secondary wide\" onclick=\"whatsappInvoice('\${b.id}')\">Open customer WhatsApp</button><button class=\"secondary wide\" onclick=\"shareInvoice('\${b.id}')\">Share bill details</button>";
if (!app.includes('class=\"invoice-actions\"')) {
  if (app.includes(salesActions)) app = app.replace(salesActions, '<div class=\"invoice-actions\">' + salesActions + '</div>');
  else throw new Error('Sales invoice action controls anchor changed.');
}
if (!css.includes('.invoice-actions')) css += '\n.invoice-actions{display:grid;grid-template-columns:1fr;gap:8px;margin-top:12px}\n@media print{.invoice-actions{display:none!important}}\n';
if (!core.includes('purchaseInvoiceText') || !core.includes("ref: item.id, kind: 'purchase'")) throw new Error('Purchase core helpers were not applied.');
if (!app.includes('function showPurchaseInvoice(b)') || !app.includes('data-view-purchase') || !app.includes('function sharePurchaseInvoice(id)')) throw new Error('Purchase invoice UI was not fully applied.');
fs.writeFileSync(corePath, core);
fs.writeFileSync(appPath, app);
fs.writeFileSync(cssPath, css);
console.log('Added purchase record view, print/PDF and share actions from purchase history and supplier ledgers.');
